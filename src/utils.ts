import { createInterface, Interface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

let rl: Interface | undefined

export function getReadline() {
    rl ??= createInterface({
        input: stdin,
        output: stdout
    })
    return rl
}

export function closeReadline(): void {
    rl?.close()
    rl = undefined
}

export async function confirm(question:string): Promise<boolean> {
    try {
        const answer = await getReadline().question(`${question} (y/N) `)
        return /^y(es)?$/i.test(answer.trim())
    } catch (error) {
        return false
    }
}

export async function choose({ question, options}) {
    try {
        const answer = await getReadline().question(`${question}\n\n${options.map((x, i) => `${i + 1}. ${x.label}`).join('\n')}\n\nPlease enter a number between 1 and ${options.length}\n`)
        const value = Number(answer)
        if (!Number.isInteger(value)) {
            return ''
        } else {
            return options[value - 1]?.value || ''
        }
    } catch (error) {
        return ''
    }
}

const CHARS_PER_TOKEN = 3

export function estimateTokens(value: unknown): number {
    if (!value) return 0
    return Math.ceil(JSON.stringify(value).length / CHARS_PER_TOKEN)
}