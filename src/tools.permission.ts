import path from "node:path";
import { confirm, choose } from "./utils.js";
export enum TOOL_RISK {
    SAFE = 'safe',
    CONFIRM = 'confirm',
    DENY = 'deny'
}

enum REMEMBER_LEVEL {
    ALWAYS_CURRENT = 'alwaysCurrent',
    ALWAYS_GLOBAL = 'alwaysGlobal',
}

export const WORKSPACE_DIR = process.cwd()

const rememberMap = {
    [REMEMBER_LEVEL.ALWAYS_CURRENT]: [],
    [REMEMBER_LEVEL.ALWAYS_GLOBAL]: [],
}

function isInWorkspace(target) {
    const resolved = path.resolve(WORKSPACE_DIR, target)
    const relative = path.relative(WORKSPACE_DIR, resolved)
    const isAbsolute = path.isAbsolute(relative)
    const isParent = relative.startsWith('..')
    return relative === '' || (!isParent && !isAbsolute)
}

const SHELL_RULES: { pattern: RegExp; label: string; severity: TOOL_RISK }[] = [
    { pattern: /\b(curl|wget)\b[^|]*\|\s*(ba|z|)sh\b/, label: 'downloads and executes a remote script', severity: TOOL_RISK.DENY },
    { pattern: /\b(curl|wget|nc|ncat|ssh|scp|rsync|telnet)\b/, label: 'uses the network', severity: TOOL_RISK.CONFIRM },
    { pattern: /\b(sudo|doas)\b|\bsu\s+-?c?\b/, label: 'requests elevated privileges', severity: TOOL_RISK.DENY },
    { pattern: /\b(mkfs|fdisk|shutdown|reboot|killall|pkill)\b/, label: 'performs a destructive system operation', severity: TOOL_RISK.DENY },
    { pattern: /\b(eval|exec)\b|\b(ba|z)?sh\s+-c\b/, label: 'evaluates dynamically constructed code', severity: TOOL_RISK.DENY },
    { pattern: /\b(\.env|id_rsa|\.ssh\/|\.aws\/|\.npmrc|\.netrc)\b/, label: 'may read credentials', severity: TOOL_RISK.DENY },
    { pattern: /\b(crontab|launchctl|systemctl)\b|>>\s*~?\/?\.(zshrc|bashrc|profile)/, label: 'modifies persistence', severity: TOOL_RISK.DENY },
];

function rank(severity) {
    const rankMap = {
        [TOOL_RISK.DENY]: 3,
        [TOOL_RISK.CONFIRM]: 2,
        [TOOL_RISK.SAFE]: 1,
    }
    return rankMap[severity]
}

function scanCommand(command: string) {
    const normalized = command.toLowerCase().replace(/\s+/g, ' ');
    return SHELL_RULES
        .filter(rule => rule.pattern.test(normalized))
        .sort((a, b) => rank(b.severity) - rank(a.severity))[0] || {};
}

export async function checkPermissions({ name, risk, args }) {
    const decision = {
        allowed: true,
        reason: ''
    }

    if (risk === TOOL_RISK.DENY) { 
        return {
            allowed: false,
            reason: `The Tool ${name} is not allowed to run`
        }
    }
    // todo: check workspace
    const target = args.path || ''

    if (target && !isInWorkspace(target)) {
        return {
            allowed: false,
            reason: `Operating in ${target} is out of the workspace ${WORKSPACE_DIR}, which is not allowed.`
        }
    }

    if (risk === TOOL_RISK.CONFIRM || !risk) {
        let callRequest = `call tool ${name} with parameters ${JSON.stringify(args)}`

        let hasDangerousCommand = false
        if (typeof args.command === 'string') {
            const { label, severity } = scanCommand(args.command)
            if (severity === TOOL_RISK.DENY) {
                return {
                    allowed: false,
                    reason: `Dangerous tool call involves ${label}, the command is ${args.command}`
                }
            } else if (severity === TOOL_RISK.CONFIRM) {
                callRequest += ` (Involves ${label})`
                hasDangerousCommand = true
            }
        }

        const isRememberToAllowed =  rememberMap[REMEMBER_LEVEL.ALWAYS_CURRENT].includes(name) || rememberMap[REMEMBER_LEVEL.ALWAYS_GLOBAL].includes(name)
        if (!isRememberToAllowed || hasDangerousCommand) {
            const confirmation = await choose({
                question: `Sure to ${callRequest}?`,
                options: [
                    {
                        label: 'Once',
                        value: 'once'
                    },
                    {
                        label: 'Always in current session',
                        value: REMEMBER_LEVEL.ALWAYS_CURRENT
                    },
                    {
                        label: 'Always globally',
                        value: REMEMBER_LEVEL.ALWAYS_GLOBAL
                    },
                    {
                        label: 'Deny',
                        value: ''
                    },
                ]
            })

            if (!confirmation) {
                return {
                    allowed: false,
                    reason: `User refuse to ${callRequest}`
                }
            }

            if ([REMEMBER_LEVEL.ALWAYS_CURRENT, REMEMBER_LEVEL.ALWAYS_GLOBAL].includes(confirmation)) {
                rememberMap[confirmation].push(name)
            }
        }
    }
    return decision
}