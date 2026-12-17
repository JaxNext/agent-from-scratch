import path from "node:path";
import { confirm } from "./utils.js";
export enum TOOL_RISK {
    SAFE = 'safe',
    CONFIRM = 'confirm',
    DENY = 'deny'
}

export const WORKSPACE_DIR = process.cwd()

function isInWorkspace(target) {
    const resolved = path.resolve(WORKSPACE_DIR, target)
    const relative = path.relative(WORKSPACE_DIR, resolved)
    const isAbsolute = path.isAbsolute(relative)
    const isParent = relative.startsWith('..')
    return relative === '' || (!isParent && !isAbsolute)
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
            reason: `Operating in ${target} is out of the workspace ${WORKSPACE_DIR}`
        }
    }

    if (risk === TOOL_RISK.CONFIRM || !risk) {
        const description = `tool ${name} with parameters ${JSON.stringify(args)}`
        const confirmation = await confirm(`Sure to run ${description}`)

        if (!confirmation) {
            return {
                allowed: false,
                reason: `User refuse to run ${description}`
            }
        }
    }
    return decision
}