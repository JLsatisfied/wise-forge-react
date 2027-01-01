import type {
  BranchNode,
  ChatMessage,
  Conversation,
  ConversationBranches,
  SearchCitation,
  SearchSource
} from '@/types'
import { buildLinearBranches, commitLeaf, pathMessages } from '@/utils/branches'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

function normalizeMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null

  const role = value.role === 'assistant' ? 'assistant' : value.role === 'user' ? 'user' : null
  if (!role) return null

  const rawStatus = value.status
  const status =
    rawStatus === 'done' || rawStatus === 'error' || rawStatus === 'stopped' || rawStatus === 'streaming'
      ? rawStatus
      : 'done'

  const sources = normalizeSources(value.sources)
  const citations = normalizeCitations(value.citations)

  return {
    id: typeof value.id === 'string' && value.id ? value.id : `${Date.now()}-${Math.random()}`,
    role,
    content: typeof value.content === 'string' ? value.content : '',
    reasoning: typeof value.reasoning === 'string' ? value.reasoning : undefined,
    sources,
    citations,
    // 页面在生成途中被关闭时，恢复为「已停止」，避免永远显示加载态
    status: status === 'streaming' ? 'stopped' : status,
    error: typeof value.error === 'string' ? value.error : undefined,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now()
  }
}

function normalizeSources(value: unknown): SearchSource[] | undefined {
  if (!Array.isArray(value)) return undefined
  const sources = value.filter(isRecord).flatMap((item) => {
    const url = typeof item.url === 'string' ? item.url : ''
    if (!url) return []
    const source: SearchSource = {
      title: typeof item.title === 'string' ? item.title : '',
      url
    }
    if (typeof item.siteName === 'string') source.siteName = item.siteName
    if (typeof item.snippet === 'string') source.snippet = item.snippet
    if (typeof item.siteIcon === 'string') source.siteIcon = item.siteIcon
    if (typeof item.publishedAt === 'string') source.publishedAt = item.publishedAt
    return [source]
  })
  return sources.length ? sources : undefined
}

function normalizeCitations(value: unknown): SearchCitation[] | undefined {
  if (!Array.isArray(value)) return undefined
  const citations = value.filter(isRecord).flatMap((item) => {
    const url = typeof item.url === 'string' ? item.url : ''
    const end = typeof item.end === 'number' ? item.end : -1
    if (!url || end < 0) return []
    return [{ url, end }]
  })
  return citations.length ? citations : undefined
}

function normalizeBranches(value: unknown, messages: ChatMessage[]): ConversationBranches {
  const fallback = () => buildLinearBranches(messages)
  if (!isRecord(value) || !isRecord(value.nodes)) return fallback()

  const nodes: Record<string, BranchNode> = {}
  Object.entries(value.nodes).forEach(([key, item]) => {
    if (!isRecord(item)) return
    const message = normalizeMessage(item.message)
    if (!message) return
    const id = typeof item.id === 'string' && item.id ? item.id : message.id
    nodes[id] = {
      id,
      parentId: typeof item.parentId === 'string' ? item.parentId : null,
      message: { ...message, id },
      children: Array.isArray(item.children)
        ? item.children.filter((child): child is string => typeof child === 'string')
        : [],
      selectedChildId: typeof item.selectedChildId === 'string' ? item.selectedChildId : null
    }
    if (key !== id) delete nodes[key]
  })

  if (Object.keys(nodes).length === 0) return fallback()

  Object.values(nodes).forEach((node) => {
    if (node.parentId && !nodes[node.parentId]) node.parentId = null
    node.children = node.children.filter((id) => nodes[id]?.parentId === node.id)
    if (node.selectedChildId && !node.children.includes(node.selectedChildId)) {
      node.selectedChildId = node.children[node.children.length - 1] ?? null
    }
  })

  const rootIds = Array.isArray(value.rootIds)
    ? value.rootIds.filter((id): id is string => typeof id === 'string' && Boolean(nodes[id]) && !nodes[id].parentId)
    : []
  Object.values(nodes).forEach((node) => {
    if (!node.parentId && !rootIds.includes(node.id)) rootIds.push(node.id)
    if (node.parentId && nodes[node.parentId] && !nodes[node.parentId].children.includes(node.id)) {
      nodes[node.parentId].children.push(node.id)
    }
  })

  const savedLeaf = typeof value.activeLeafId === 'string' ? value.activeLeafId : ''
  const activeLeafId = savedLeaf && nodes[savedLeaf] ? savedLeaf : rootIds[rootIds.length - 1] ?? ''
  if (!activeLeafId) return fallback()
  return commitLeaf({ rootIds, activeLeafId, nodes }, activeLeafId)
}

export function normalizeConversation(value: unknown): Conversation | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null

  const storedMessages = Array.isArray(value.messages)
    ? value.messages.map(normalizeMessage).filter((item): item is ChatMessage => item !== null)
    : []
  const branches = normalizeBranches(value.branches, storedMessages)

  return {
    id: value.id,
    title: typeof value.title === 'string' && value.title ? value.title : '新对话',
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now(),
    pinnedAt: typeof value.pinnedAt === 'number' && value.pinnedAt > 0 ? 1 : undefined,
    branches,
    messages: pathMessages(branches)
  }
}
