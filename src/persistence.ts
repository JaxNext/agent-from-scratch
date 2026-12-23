import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { choose } from "./utils.js";

const AGENT_STATE_DIR = path.join(os.homedir(), 'handmade-agent') 
const SESSIONS_DIR = path.join(AGENT_STATE_DIR, 'sessions')
const HISTORY_FILE_NAME = 'history.json'
let currentSessionId = ''

export async function createSession() {
    const sessionId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
    const sessionDir = path.join(SESSIONS_DIR, sessionId)
    await fs.mkdir(sessionDir, { recursive: true })
    await fs.writeFile(
        path.join(sessionDir, HISTORY_FILE_NAME),
        JSON.stringify([]),
        'utf-8'
    )
    setCurrentSessionId(sessionId)
    console.log(`New session created: ${sessionId}`);
    return sessionId
}

export async function getSessionList() {
    await fs.mkdir(SESSIONS_DIR, { recursive: true })
    const allSubs = await fs.readdir(SESSIONS_DIR, { withFileTypes: true })
    const dirs = allSubs.filter(x => x.isDirectory())
    return dirs.map(x => x.name)
}

export async function askUserToChooseASession() {
    const sessions = await getSessionList()
    if (!sessions.length) {
        await createSession()
        return
    }

    const options = [{ label: 'New session', value: 'new' }, ...sessions.map(s => ({ label: s, value: s }))]

    for (;;) {
        const response = await choose({ question: 'Which session do you want to load?', options })
        if (!response) return                    // EOF or invalid → bail, don't spin
        if (response === 'new') return createSession()
        if (sessions.includes(response)) return setCurrentSessionId(response)
        console.log(`Invalid choice: ${response}`)
    }
}

function setCurrentSessionId(sessionId: string) {
    currentSessionId = sessionId
}

function getSessionFilePath(sessionId: string) {
    return path.join(SESSIONS_DIR, sessionId, HISTORY_FILE_NAME)
}

async function readHistory(sessionId: string) {
    const sessionFilePath = getSessionFilePath(sessionId)
    return JSON.parse(await fs.readFile(sessionFilePath, 'utf-8'))
}

export async function saveNewMsgs({ sessionId = currentSessionId, newMsgs }) {
    const sessionFilePath = getSessionFilePath(sessionId)
    const history = await readHistory(sessionId)
    await fs.writeFile(sessionFilePath, JSON.stringify([...history, ...newMsgs], null, 4))
}

export async function getMessages(sessionId: string = currentSessionId) {
    const history = await readHistory(sessionId)
    
    const messages = history.map(x => {
        if (typeof x.role === 'string') {
            return x
        }
        if (x.choices?.[0]?.message?.role) {
            return x.choices[0].message
        }
        return null
    }).filter(Boolean)


    const lastUserIndex = messages.findLastIndex(x => x.role === 'user')

    const KEEP_RECENT_TOOL_RESULT = 4

    const clearedMessages = messages.map((x, i) => {
        if (i < lastUserIndex - KEEP_RECENT_TOOL_RESULT && x.role === 'tool') {
            return {
                ...x,
                content: `earlier tool result cleared`
            }
        }
    })
    return clearedMessages
}

