import OpenAI from "openai";
import { styleText } from "node:util";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getSchema, callTool } from "./tools.js";
import { getReadline, closeReadline } from "./utils.js";
import { askUserToChooseASession, getMessages, saveNewMsgs, getCurrentUsage, compactHistory } from "./context.js";
import { getCurrentModel } from "./model.js";

const openai = new OpenAI({
  baseURL: 'https://api.deepseek.com',
  apiKey: process.env.DEEPSEEK_API_KEY
})

let currentModelInfo = null

const tools = getSchema()

export async function sendMessage({ msgList, loadTools = true } = {}) {
  let messages = msgList
  if (!messages){
    messages = await getMessages()
  }
  
  return openai.chat.completions.create({
    model: currentModelInfo.id,
    messages,
    stream: false,
    tools: loadTools ? tools : undefined
  })
}

async function runToolCalls(msg: ChatCompletionMessageParam): Promise<ChatCompletionMessageParam[]> {
  const tool_calls = (msg as { tool_calls?: { id: string; function: { name: string; arguments: string } }[] }).tool_calls ?? []
  return await Promise.all(tool_calls.map(async x => {
    const { name, arguments: args } = x.function
    console.log(`\nAgent> ${styleText('gray', `Calling tool: ${name} with params ${JSON.stringify(args)}`)}\n`);
    
    const content = await callTool(name, args)
    console.log(`\nAgent> ${styleText('gray', `Tool ${name} result: ${content}`)}\n`);
    
    return {
      role: 'tool' as const,
      tool_call_id: x.id,
      content,
    }
  }))
}

function printContent(msg) {
  const { content = '', reasoning_content = ''} = msg
  if (reasoning_content) {
    console.log(`\nAgent> ${styleText('gray', `Reasoning: ${reasoning_content}`)}\n`)
  }
  if (content) {
    console.log(`\nAgent> ${styleText('green', content)}\n`)
  }
}

async function runAgent() {
  const MAX_LOOP = 10
  let loopCount = 0

  while (true) {
    if (loopCount >= MAX_LOOP) {
      console.log(`\n\n${styleText('red', `Agent ran too many rounds and couldn't figure it out.`)}\n\n`);
      return
    }
    const currentUsage = await getCurrentUsage()
    
    const { context_window, max_output_tokens } = currentModelInfo
    const MAX_HISTORY_TOKENS = context_window - max_output_tokens
    if (currentUsage >= MAX_HISTORY_TOKENS) {
      const compactRes = await compactHistory()
      if (!compactRes || (await getCurrentUsage()) >= MAX_HISTORY_TOKENS) {
        console.log(`System> ${styleText('red', 'History still too large after compaction.')}`);
        
      }
    }
    const response = await sendMessage()
    const { message: currentMsg, finish_reason = '' } = response.choices[0]
    await saveNewMsgs({
      newMsgs: [response]
    })
    printContent(currentMsg)

    if (finish_reason === 'stop') return
    
    if (currentMsg.tool_calls?.length) {
      const toolCallResMsgs = await runToolCalls(currentMsg)
      
      await saveNewMsgs({
        newMsgs: toolCallResMsgs
      })
    }
    loopCount ++
  }
}

async function main(): Promise<void> {
  currentModelInfo = await getCurrentModel(openai)
  
  await askUserToChooseASession()

  const rl = getReadline()

  try {
    while (true) {
      
      const userInput = await rl.question('User> ')
      if (['exit', 'quit'].includes(userInput.trim().toLowerCase())) {
        return
      }
      
      await saveNewMsgs({
        newMsgs: [{
          role: 'user',
          content: userInput
        }]
      })

      await runAgent()
    }
  } finally {
    closeReadline()
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => {
    process.stdin.pause()
    process.exit()
  })
