import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { choose, estimateTokens } from "./utils.js";
import { SESSIONS_DIR, HISTORY_FILE_NAME } from "./config.js";
import { styleText } from "node:util";
import { sendMessage } from "./index.js";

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

async function readHistory(sessionId: string = currentSessionId) {
    const sessionFilePath = getSessionFilePath(sessionId)
    return JSON.parse(await fs.readFile(sessionFilePath, 'utf-8'))
}

export async function saveNewMsgs({ sessionId = currentSessionId, newMsgs }) {
    const sessionFilePath = getSessionFilePath(sessionId)
    const history = await readHistory(sessionId)
    await fs.writeFile(sessionFilePath, JSON.stringify([...history, ...newMsgs], null, 4))
}


export async function compactHistory() {
  console.log(`\nSystem> ${styleText('yellow', 'Start compacting...')}\n`)
  const history = await readHistory()
  const lastUserIndex = history.findLastIndex(x => x.role === 'user')

  if (lastUserIndex <= 0) return
  
  const oldHistory = history.slice(0, lastUserIndex) // todo: the last user msg could be a huge one

  const oldHistoryStr = oldHistory.filter(x => {
    const isUserMsg = x.role === 'user'
    const isSystemMsg = x.role === 'system'
    const isAssistantMsg = x.choices?.[0]?.message?.role === 'assistant'
    return isAssistantMsg || isUserMsg || isSystemMsg
  }).map(x => {
    const entry = x.role ? x : x.choices?.[0]?.message
    return `${entry.role}: ${entry.content ?? ''}`
  }).join('\n\n')
  if (!oldHistoryStr) return

  const response = await sendMessage({
    msgList: [
      {
        role: 'system',
        content: `Summarize the conversation into a compact brief. Keep facts, decisions, file paths and unfinished tasks. Drop chit-chat.`
      },
      {
        role: 'user',
        content: oldHistoryStr
      }
    ],
    loadTools: false
  })

  const summary = response.choices[0].message.content ?? ''
  await replaceCompactMsg({
    index: lastUserIndex,
    summary
  })
  console.log(`\nSystem> ${styleText('yellow', 'Compact complete.')}\n`)
}

export async function replaceCompactMsg({ sessionId = currentSessionId, summary, index }) {
    const sessionFilePath = getSessionFilePath(sessionId)
    const history = await readHistory(sessionId)
    const compactMsg = {
        role: 'system',
        content: `Summary of earlier conversation: \n\n${summary}`
    }

    await fs.writeFile(sessionFilePath, JSON.stringify([compactMsg, ...(history.slice(index))], null, 4))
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
        return x
    })
    return clearedMessages
}

export async function getCurrentUsage(sessionId = currentSessionId) {
    const history = await readHistory(sessionId)
    const lastUsageIndex = history.findLastIndex(x => x.usage)
    let promptTokens = 0
    let completionTokens = 0
    const { usage } = history[lastUsageIndex] || { prompt_tokens: 0, completion_tokens: 0 }
    promptTokens = usage.prompt_tokens
    completionTokens = usage.completion_tokens

    const tail = history.slice(lastUsageIndex + 1)

    const tailTokens = estimateTokens(JSON.stringify(tail))

    return prompt_tokens + completion_tokens + tailTokens
}
