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