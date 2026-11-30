import type { AiMessage, AiProvider } from './ai-provider'
import { captureAiGeneration, startAiGeneration } from './analytics'

interface OpenAiResponseShape {
  choices: Array<{ message: { content: string } }>
}

function resolveProvider(baseUrl: string): string {
  try {
    const hostname = new URL(baseUrl).hostname
    if (hostname === 'api.openai.com') return 'openai'
    if (hostname.endsWith('.groq.com')) return 'groq'
    if (hostname.endsWith('.together.xyz')) return 'together'
  } catch {
    // Keep an explicit compatible-provider label for custom endpoints.
  }
  return 'openai-compatible'
}

export class OpenAiCompatibleAdapter implements AiProvider {
  readonly id = 'openai-compatible'
  readonly label = 'OpenAI / Compatible'

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async chat(messages: AiMessage[], signal?: AbortSignal): Promise<string> {
    const generation = startAiGeneration()
    const endpoint = `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`
    const trimmedApiKey = this.apiKey.trim()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }

    if (trimmedApiKey) {
      headers.Authorization = `Bearer ${trimmedApiKey}`
    }

    let res: Response
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: this.model, messages, max_tokens: 1000 }),
        signal,
      })
    } catch (err) {
      // fetch() rejects with a TypeError on network failure or CORS block.
      // Give a specific message so the user knows to check CORS / server status.
      if (err instanceof TypeError) {
        throw new Error(
          `Cannot reach ${endpoint}. ` +
            `If using a local provider (LM Studio, Ollama), make sure the server is running ` +
            `and CORS is enabled in its settings.`,
        )
      }
      throw err
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`AI API error ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`)
    }

    const data = (await res.json()) as OpenAiResponseShape
    const content = data.choices?.[0]?.message?.content
    if (!content) throw new Error('Empty response from AI provider')
    captureAiGeneration({
      context: generation,
      model: this.model,
      provider: resolveProvider(this.baseUrl),
      input: messages,
      output: content,
      stream: false,
    })
    return content
  }

  async chatStream(messages: AiMessage[], onChunk: (chunk: string) => void, signal?: AbortSignal): Promise<void> {
    const generation = startAiGeneration()
    const endpoint = `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`
    const trimmedApiKey = this.apiKey.trim()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }

    if (trimmedApiKey) {
      headers.Authorization = `Bearer ${trimmedApiKey}`
    }

    let res: Response
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: this.model, messages, max_tokens: 1000, stream: true }),
        signal,
      })
    } catch (err) {
      if (err instanceof TypeError) {
        throw new Error(
          `Cannot reach ${endpoint}. ` +
            `If using a local provider (LM Studio, Ollama), make sure the server is running ` +
            `and CORS is enabled in its settings.`,
        )
      }
      throw err
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`AI API error ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`)
    }

    if (!res.body) throw new Error('No response body')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()

    let output = ''
    let firstTokenAt: number | undefined
    let complete = false

    try {
      while (!complete) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        const lines = chunk.split('\n').filter((line) => line.trim() !== '')

        for (const line of lines) {
          const message = line.replace(/^data: /, '')
          if (message === '[DONE]') {
            complete = true
            break
          }

          try {
            const parsed = JSON.parse(message)
            const content = parsed.choices?.[0]?.delta?.content
            if (content) {
              firstTokenAt ??= Date.now()
              output += content
              onChunk(content)
            }
          } catch {
            // Skip invalid JSON chunks
          }
        }
      }
    } finally {
      reader.releaseLock()
    }

    captureAiGeneration({
      context: generation,
      model: this.model,
      provider: resolveProvider(this.baseUrl),
      input: messages,
      output,
      stream: true,
      firstTokenAt,
    })
  }
}
