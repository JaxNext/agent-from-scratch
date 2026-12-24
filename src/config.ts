import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'

export const AGENT_STATE_DIR = path.join(os.homedir(), 'handmade-agent')
export const CONFIG_PATH = path.join(AGENT_STATE_DIR, 'configs')
export const MODEL_CONFIG_PATH = path.join(CONFIG_PATH, 'model/config.json')
export const SESSIONS_DIR = path.join(AGENT_STATE_DIR, 'sessions')
export const HISTORY_FILE_NAME = 'history.json'

export async function getModelConfig() {
    try {
        const res = JSON.parse(await fs.readFile(MODEL_CONFIG_PATH, 'utf-8'))
        return {
            ...res,
            modelsMap: new Map(Object.entries(res.modelsMap || {}))
        }
    } catch (error) {
        if (error?.code === 'ENOENT') return {}
        throw error
    }
}

export async function setModelConfig(config) {
    await fs.mkdir(path.dirname(MODEL_CONFIG_PATH), { recursive: true })
    await fs.writeFile(
        MODEL_CONFIG_PATH,
        JSON.stringify({
            ...config,
            modelsMap: Object.fromEntries(config.modelsMap)
        }, null, 4),
        'utf-8'
    )
}
