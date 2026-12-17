import { confirm } from "./utils.js";
export enum TOOL_RISK {
    SAFE = 'safe',
    CONFIRM = 'confirm',
    DENY = 'deny'
}

const WORKSPACE_DIR = process.cwd()

export async function checkPermissions({ name, risk, args }) {
    const decision = {
        allowed: true,
        reason: ''
    }
    switch (risk) {
        case TOOL_RISK.SAFE:
            break
        case TOOL_RISK.DENY:
            decision.allowed = false
            decision.reason =  `The Tool ${name} is not allowed to run`
        default:
        case TOOL_RISK.CONFIRM:
            const description = `tool ${name} with parameters ${JSON.stringify(args)}`
            const confirmation = await confirm(`Sure to run ${description}`)

            decision.allowed = confirmation
            decision.reason = !confirmation ? `User refuse to run ${description}` : ''
            break;
    }
    return decision
}