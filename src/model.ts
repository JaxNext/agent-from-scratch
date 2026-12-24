import { choose } from "./utils.js";
import { getModelConfig, setModelConfig } from "./config.js";

export async function getModels(client) {
    const modelConfig = (await getModelConfig()) || {}
    if (Object.keys(modelConfig.modelsMap || {}).length) {
        return new Map(Object.entries(modelConfig.modelsMap))
    }

    const page = await client.models.list()
    const modelsMap = new Map()
    for (const item of page.data) {
        modelsMap.set(item.id, item)
    }
    await setModelConfig({
        ...modelConfig,
        modelsMap
    })
    return modelsMap
}

export async function chooseModel(client) {
    const modelsMap = await getModels(client)
    
    const options = [...modelsMap].map(x => {
        return {
            label: x[0],
            value: x[0]
        }
    })
    const response = await choose({
        question: 'Which model do you want to use?',
        options
    })
    if (modelsMap.has(response)) {
        const modelConfig = (await getModelConfig()) || {}
        await setModelConfig({
            ...modelConfig,
            currentModelId: response
        })
        return modelsMap.get(response)
    } else {
        console.log('Choose model failed');
    }
}

export async function getCurrentModel(client) {
    const { currentModelId, modelsMap } = (await getModelConfig()) || {}
    
    if (currentModelId && modelsMap.has(currentModelId)) return modelsMap.get(currentModelId)
    
    const modelInfo = await chooseModel(client)
    return modelInfo
}
