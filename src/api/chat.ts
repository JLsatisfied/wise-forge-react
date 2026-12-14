import { strings } from '@/i18n/copy'
import { API_BASE, ensureValidToken, refreshAccessToken } from './http'
import { useAuthStore } from '@/store/auth'
import type { ChatContextItem, ChatResponseChunk, SearchCitation, SearchSource } from '@/types'

export const DEFAULT_MODEL = 'deepseek-flash'

const CHAT_ENDPOINT = `${API_BASE}deepseekMoudle`

export interface ChatRequestPayload {
  text: ChatContextItem[]
  moduleId: string
  thinking: boolean
  title: boolean
  webSearch: boolean
}

export interface StreamHandlers {
  onDelta: (delta: string) => void
  onReasoning: (delta: string) => void
  onTitle: (title: string) => void
  onSearch: (update: { searching: boolean; sources: SearchSource[]; citations: SearchCitation[] }) => void
}

/** 业务级错误（后端以 SSE 事件或 JSON 返回的中文提示） */
export class ChatStreamError extends Error {}

async function requestStream(
  payload: ChatRequestPayload,
  handlers: StreamHandlers,
  signal: AbortSignal,
  retried = false
): Promise<void> {
  const token = await ensureValidToken()
  if (!token) throw new ChatStreamError(strings().loginRequired)

  const response = await fetch(CHAT_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload),
    signal
  })

  // access token 失效时静默换新并重试一次；仍失败才清登录态
  if (response.status === 401 && !retried) {
    const next = await refreshAccessToken()
    if (next) return requestStream(payload, handlers, signal, true)
    useAuthStore.getState().clearSession()
    throw new ChatStreamError(strings().sessionExpired)
  }

  if (!response.ok) {
    let message = strings().serviceDown
    try {
      const data = (await response.json()) as { msg?: string }
      if (data?.msg) message = data.msg
    } catch {
      // 响应体不是 JSON 时使用默认提示
    }
    throw new ChatStreamError(message)
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('text/event-stream')) {
    // 中间件错误等场景可能返回 200 + JSON，这里转成可展示的错误
    let message = strings().serviceDown
    const text = await response.text()
    try {
      const data = JSON.parse(text) as { msg?: string; message?: string }
      message = data.msg || data.message || message
    } catch {
      if (text.trim()) message = text.trim()
    }
    throw new ChatStreamError(message)
  }

  if (!response.body) throw new ChatStreamError(strings().streamUnsupported)

  await readEventStream(response.body, handlers)
}

function readSourceItem(item: {
  title?: string
  url?: string
  site_name?: string
  snippet?: string
  site_icon?: string
  published_at?: string
  date?: string
} | undefined): SearchSource | null {
  const url = typeof item?.url === 'string' ? item.url : ''
  if (!url) return null
  const published = item?.published_at || item?.date
  return {
    title: String(item?.title || item?.site_name || url),
    url,
    siteName: item?.site_name ? String(item.site_name) : undefined,
    snippet: item?.snippet ? String(item.snippet) : undefined,
    siteIcon: item?.site_icon ? String(item.site_icon) : undefined,
    publishedAt: published ? String(published) : undefined
  }
}

function readSourceList(items: Parameters<typeof readSourceItem>[0][] | undefined): SearchSource[] {
  if (!Array.isArray(items)) return []
  return items.flatMap((item) => {
    const source = readSourceItem(item)
    return source ? [source] : []
  })
}

function readCitations(annotations: NonNullable<NonNullable<NonNullable<ChatResponseChunk['choices']>[number]['delta']>['annotations']> | undefined): SearchCitation[] {
  if (!Array.isArray(annotations)) return []
  return annotations.flatMap((item) => {
    const cite = item?.url_citation
    const url = typeof cite?.url === 'string' ? cite.url : ''
    if (!url || typeof cite?.end_index !== 'number') return []
    return [{ url, end: cite.end_index }]
  })
}

function readSearchUpdate(choice: NonNullable<ChatResponseChunk['choices']>[number] | undefined) {
  if (!choice) return null
  const event = choice.server_tool_event || choice.delta?.server_tool_event
  const sources = readSourceList(event?.call?.sources)
  const page = readSourceItem(event?.call?.page)
  if (page) sources.push(page)
  const steps = choice.delta?.server_tool_calls || choice.message?.server_tool_calls || []
  for (const step of steps) {
    for (const call of step.calls || []) {
      sources.push(...readSourceList(call.sources))
      const opened = readSourceItem(call.page)
      if (opened) sources.push(opened)
    }
  }
  const citations = readCitations(choice.delta?.annotations)
  if (event?.type !== 'call_started' && event?.type !== 'call_completed' && sources.length === 0 && citations.length === 0) {
    return null
  }
  return { searching: event?.type === 'call_started', sources, citations }
}

function handleEvent(raw: string, handlers: StreamHandlers): void {
  const data = raw
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''))
    .join('\n')

  if (!data || data === '[DONE]') return

  let chunk: ChatResponseChunk
  try {
    chunk = JSON.parse(data) as ChatResponseChunk
  } catch {
    return
  }

  const choice = chunk.choices?.[0]
  const delta = choice?.delta
  if (delta?.reasoning_content) handlers.onReasoning(delta.reasoning_content)
  if (delta?.content) handlers.onDelta(delta.content)

  const search = readSearchUpdate(choice)
  if (search) handlers.onSearch(search)

  if (typeof chunk.title === 'string' && chunk.title.trim()) {
    handlers.onTitle(chunk.title.trim())
  }

  // 后端在流内下发错误时只有 message 字段
  if (typeof chunk.message === 'string' && chunk.message && !chunk.choices?.length) {
    throw new ChatStreamError(chunk.message)
  }
}

async function readEventStream(
  body: ReadableStream<Uint8Array>,
  handlers: StreamHandlers
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const drain = () => {
    while (true) {
      const boundary = /\r?\n\r?\n/.exec(buffer)
      if (!boundary) return
      const raw = buffer.slice(0, boundary.index)
      buffer = buffer.slice(boundary.index + boundary[0].length)
      handleEvent(raw, handlers)
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      drain()
    }
    buffer += decoder.decode()
    if (buffer.trim()) handleEvent(buffer, handlers)
  } finally {
    reader.releaseLock()
  }
}

/**
 * 与 ai-core 的 SSE 对话接口通信。
 * 采用 fetch + ReadableStream 逐段消费，配合上层节流刷新，实现增量渲染。
 */
export function streamChat(
  payload: ChatRequestPayload,
  handlers: StreamHandlers,
  signal: AbortSignal
): Promise<void> {
  return requestStream(payload, handlers, signal)
}
