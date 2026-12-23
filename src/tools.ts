import fs from "fs";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { checkPermissions, TOOL_RISK, WORKSPACE_DIR } from "./tools.permission.js";

const execAsync = promisify(exec);

async function read_file(path: string) {
    return await fs.promises.readFile(path, 'utf8')
}

async function write_file(path: string, content: string) {
    await fs.promises.writeFile(path, content)
    return `Successfully write file ${path}`
}

async function run_shell(command: string): Promise<string> {
    if (!command.trim()) return ""

    try {
        const { stdout, stderr } = await execAsync(command, {
            cwd: WORKSPACE_DIR,
            timeout: 30_000,
            maxBuffer: 10 * 1024 * 1024,
        })
        return [stdout, stderr].filter(Boolean).join("\n").trim() || "(no output)"
    } catch (error) {
        const err = error as { code?: number | string; stdout?: string; stderr?: string; message: string }
        return `Command failed (exit ${err.code ?? "?"}):\n${(err.stderr || err.stdout || err.message).trim()}`
    }
}

const definitions = {
    read_file: {
        description: 'Read a file by a given path',
        parameters: {
            properties: {
                path: { type: 'string', description: 'The path of the given file' },
            },
            required: ['path'],
        },
        risk: TOOL_RISK.SAFE,
        run: read_file,
    },
    write_file: {
        description: 'Write given content into a file by a given path',
        parameters: {
            properties: {
                path: { type: 'string', description: 'The path of the given file' },
                content: { type: 'string', description: 'The content that needs to be written' },
            },
            required: ['path', 'content'],
        },
        risk: TOOL_RISK.CONFIRM,
        run: write_file,
    },
    run_shell: {
        description: 'Run a command-line in shell',
        parameters: {
            properties: {
                command: { type: 'string', description: 'The command that needs to be run' },
            },
            required: ['command'],
        },
        risk: TOOL_RISK.CONFIRM,
        run: run_shell,
    },
}

const registry = {}

for (const [name, definition] of Object.entries(definitions)) {
    registry[name] = {
        schema: {
            type: 'function',
            function: {
                name,
                description: definition.description,
                parameters: {
                    type: 'object',
                    properties: definition.parameters.properties,
                    required: definition.parameters.required,
                },
            },
        },
        run: definition.run,
        risk: definition.risk
    }
}

function getSchema(): ChatCompletionTool[] {
    return Object.values(registry).map(tool => tool.schema)
}

async function callTool(name: string, rawArgs: string): Promise<string> {
    const tool = registry[name]
    if (!tool) return `Unknown tool: ${name}`

    let args: unknown = {}
    if (rawArgs.trim()) {
        try {
            args = JSON.parse(rawArgs)
        } catch {
            return `Invalid JSON arguments for ${name}: ${rawArgs}`
        }
    }
    try {
        const res = await checkPermissions({ name, args, risk: tool.risk})
        if (!res.allowed) {
            return `No permission, reasion: ${res.reason}`
        }
    } catch(error) {
        return `Error when call tool ${name}: ${JSON.stringify(error)}`
    }
    let result = ''
    try {
        result = await tool.run(...(Object.values(args)))
    } catch (error) {
        result = `Tool ${name} returns error: ${JSON.stringify(error)}`
    }
    const MAX_OUTPUT_LENTH = 4000
    if (result.length > MAX_OUTPUT_LENTH) {
        result = `${result.slice(0, MAX_OUTPUT_LENTH / 2)} ...Tool ${name} result ${result.length - MAX_OUTPUT_LENTH} chars were omitted... ${result.slice(-MAX_OUTPUT_LENTH / 2)}`
    }
    return  result
}

export {
    read_file,
    write_file,
    run_shell,
    getSchema,
    callTool,
}