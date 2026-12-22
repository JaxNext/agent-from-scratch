import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getSchema, callTool } from "./tools.js";
import { getReadline, closeReadline } from "./utils.js";
import { askUserToChooseASession, getMessages, saveNewMsgs } from "./persistence.js";

const openai = new OpenAI({
  baseURL: 'https://api.deepseek.com',
  apiKey: process.env.DEEPSEEK_API_KEY
})

const tools = getSchema()

async function sendMessage() {
  let messages = await getMessages()
  return openai.chat.completions.create({
    model: 'deepseek-flash',
    messages,
    stream: false,
    tools
  })
}

async function runToolCalls(msg: ChatCompletionMessageParam): Promise<ChatCompletionMessageParam[]> {
  const tool_calls = (msg as { tool_calls?: { id: string; function: { name: string; arguments: string } }[] }).tool_calls ?? []
  return await Promise.all(tool_calls.map(async x => {
    const { name, arguments: args } = x.function
    return {
      role: 'tool' as const,
      tool_call_id: x.id,
      content: await callTool(name, args)
    }
  }))
}

async function runAgent() {
  const MAX_LOOP = 10
  let loopCount = 0

  while (true) {
    const response = await sendMessage()
    const currentMsg = response.choices[0].message
    await saveNewMsgs({
      newMsgs: [response]
    })

    if (loopCount >= MAX_LOOP || !currentMsg.tool_calls?.length) {
      return currentMsg.content
    }

    const toolCallResMsgs = await runToolCalls(currentMsg)
    
    await saveNewMsgs({
      newMsgs: toolCallResMsgs
    })

    loopCount ++
  }

  // for await (const chunk of stream) {
  //   console.log(chunk?.choices?.[0]?.delta?.content);
  // }
}

async function main(): Promise<void> {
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

      const response = await runAgent()
      console.log(`\nAgent> ${response}\n`)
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
