# 从零写一个智能体

> 教程 <https://namiai.tech/agent/> 的跟练代码

## Roadmap

- 用 node.js 调用 DeepSeek API 完成一次问答

```javascript
const openai = new OpenAI(...)
openai.chat.completions.create({ model, messages, stream })
```
- 封装对话方法 sendMessage(messages)
- 实现三个方法
    - 读指定路径的文件内容 `await fs.promises.readFile(path, 'utf8')`
    - 编辑指定文件的内容 `await fs.promises.writeFile(path, content)`
    - 运行命令行指令（运行前用户确认）

    ```javascript
    const rl = createInterface({
        input: stdin,
        output: stdout
    })
    const userResponse = await rl.question(`Are you sure to run [${command}]? (y/N) `)
    const confirmation = /^y(es)?$/i.test(userResponse)
    if (!confirmation) return
    const { stdout, stderr } = await execAsync(command, {
        timeout: 30_000,
        maxBuffer: 10 * 1024 * 1024,
    })
    ```
- 将三个方法包装成工具，传入 create 方法的参数中
- 把工具封装成单独模块，达到新增工具时改动最小的目的（Todo：还有没有更好的实现方式？）
- 实现工具调用逻辑：智能体里面有一个 while 循环。每次循环给 LLM 发一次消息，根据 LLM 返回（response.choices[0].message.tool_calls）判断是否需要调用工具，如果需要就执行工具，然后把执行结果包装进 messages 让 LLM 生成下一轮回复；如果不执行工具，就退出循环。
- 给工具执行结果增加超限截断，防止撑爆上下文
- 给智能体 while 循环设置最大循环次数，防止死循环
- 实现连续对话：在单轮智能体执行（含多次工具调用循环）之外再包一层 while 循环，仅当用户输入 exit/quit 时关闭对话；否则，当 LLM 返回回复后，再开一个 readline.question 等待用户输入下一个问题。
- 把 readline 提升到进程顶层，避免出现用户输入一个字符，终端重复显示多次的问题。关闭对话时关闭 readline。
- 工具权限体系：每个工具在定义时就需要确定好权限等级：拦截、人工确认、放行。LLM 返回工具调用数据后，先根据工具名称判断是否拦截或者确认。如果需要用户确认，再检查传入的工具参数是否有危险的 shell 命令，若有，根据策略拦截或者让用户确认。拦截、用户确认是或否，都需要回传明确说明给 LLM，避免 LLM 无意义地重试。设为放行等级的调用也要先检查参数，避免越界
- 对工具授权进行记忆：当用户选择本次对话总是允许，下次该工具被调用时，如果参数没问题，即使是注册表写的 CONFIRM 也不用询问了
- 对话历史持久化：选择本地某个全局目录作为 Agent 的记忆目录，每次对话生成一个唯一的 ID，对话数据以 JSON 文件存在名为对应 ID 的目录下。用户可以选择新建对话或者载入历史对话。
- JSON 文件里存的是全量的 Response 结果，不是只有 choices[0].message.content, 还有 usage 等等，但是每次给 LLM 发请求时，会把 role、content 提出来放入 messages 参数，精简上下文。
- reasoning_content、content、tool call decision & result 都打印出来。
- 调用工具时，工具输出的结果不要直接回传给 LLM，因为可能会有巨量内容导致上下文溢出。需要先定一个字符数阈值，超出阈值时只留头尾砍掉中间，并且在中间标明省略了多少个字符。然后再拼接到 messages 里。
- 对话早期的工具结果里，content 可以替换成占位字符，减少无关上下文。
- 支持选择模型；选择模型后把选中模型存到本地，跨对话有效。