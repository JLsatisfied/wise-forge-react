import type { ChatMessage, ConversationBranches, MessageVersion } from '@/types'

function cloneBranches(branches: ConversationBranches): ConversationBranches {
  return {
    rootIds: [...branches.rootIds],
    activeLeafId: branches.activeLeafId,
    nodes: { ...branches.nodes }
  }
}

/** 把一段还没有分叉的历史收成一条分支 */
export function buildLinearBranches(messages: ChatMessage[]): ConversationBranches {
  const nodes: ConversationBranches['nodes'] = {}
  const rootIds: string[] = []
  let parentId: string | null = null

  messages.forEach((message) => {
    nodes[message.id] = {
      id: message.id,
      parentId,
      message,
      children: [],
      selectedChildId: null
    }
    if (parentId && nodes[parentId]) {
      nodes[parentId] = {
        ...nodes[parentId],
        children: [...nodes[parentId].children, message.id],
        selectedChildId: message.id
      }
    } else {
      rootIds.push(message.id)
      nodes[message.id] = { ...nodes[message.id], parentId: null }
    }
    parentId = message.id
  })

  return { rootIds, activeLeafId: parentId ?? '', nodes }
}

export function ensureBranches(
  branches: ConversationBranches | undefined,
  messages: ChatMessage[]
): ConversationBranches {
  if (branches && branches.activeLeafId && branches.nodes[branches.activeLeafId]) return branches
  if (branches && messages.length === 0 && branches.activeLeafId === '') return branches
  return buildLinearBranches(messages)
}

function pathIds(branches: ConversationBranches, leafId: string): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  let current = leafId ? branches.nodes[leafId] : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    ids.unshift(current.id)
    current = current.parentId ? branches.nodes[current.parentId] : undefined
  }
  return ids
}

export function pathMessages(branches: ConversationBranches, leafId = branches.activeLeafId): ChatMessage[] {
  return pathIds(branches, leafId)
    .map((id) => branches.nodes[id]?.message)
    .filter((item): item is ChatMessage => Boolean(item))
}

function siblingIds(branches: ConversationBranches, nodeId: string): string[] {
  const node = branches.nodes[nodeId]
  if (!node) return []
  const ids = node.parentId ? branches.nodes[node.parentId]?.children ?? [] : branches.rootIds
  return ids.filter((id) => branches.nodes[id]?.message.role === node.message.role)
}

export function versionOf(branches: ConversationBranches, messageId: string): MessageVersion | null {
  const siblings = siblingIds(branches, messageId)
  const index = siblings.indexOf(messageId)
  if (index < 0 || siblings.length < 2) return null
  return { current: index + 1, total: siblings.length }
}

function deepestLeaf(branches: ConversationBranches, startId: string): string {
  let current = startId
  const seen = new Set<string>()
  while (current && !seen.has(current)) {
    seen.add(current)
    const node = branches.nodes[current]
    if (!node || node.children.length === 0) return current
    const selected =
      node.selectedChildId && node.children.includes(node.selectedChildId)
        ? node.selectedChildId
        : node.children[node.children.length - 1]
    if (!branches.nodes[selected]) return current
    current = selected
  }
  return startId
}

export function commitLeaf(branches: ConversationBranches, leafId: string): ConversationBranches {
  const path = pathIds(branches, leafId)
  if (path.length === 0) return { ...branches, activeLeafId: '' }
  const nodes = { ...branches.nodes }
  for (let index = 0; index < path.length - 1; index += 1) {
    const node = nodes[path[index]]
    nodes[path[index]] = { ...node, selectedChildId: path[index + 1] }
  }
  return { ...branches, nodes, activeLeafId: path[path.length - 1] }
}

export function appendMessagesToBranches(
  branches: ConversationBranches,
  messages: ChatMessage[]
): ConversationBranches {
  const next = cloneBranches(branches)
  let parentId = next.activeLeafId || null

  messages.forEach((message) => {
    next.nodes[message.id] = {
      id: message.id,
      parentId,
      message,
      children: [],
      selectedChildId: null
    }
    if (parentId && next.nodes[parentId]) {
      const parent = next.nodes[parentId]
      next.nodes[parentId] = {
        ...parent,
        children: [...parent.children, message.id],
        selectedChildId: message.id
      }
    } else {
      next.nodes[message.id] = { ...next.nodes[message.id], parentId: null }
      next.rootIds = [...next.rootIds, message.id]
    }
    parentId = message.id
  })

  next.activeLeafId = parentId ?? ''
  return parentId ? commitLeaf(next, parentId) : next
}

export function patchBranchMessage(
  branches: ConversationBranches,
  messageId: string,
  patch: Partial<ChatMessage>
): ConversationBranches {
  const node = branches.nodes[messageId]
  if (!node) return branches
  return {
    ...branches,
    nodes: {
      ...branches.nodes,
      [messageId]: { ...node, message: { ...node.message, ...patch, id: node.message.id } }
    }
  }
}

/** 编辑用户消息：保留原来的整段对话，在同一位置追加一个新版本 */
export function forkUserMessage(
  branches: ConversationBranches,
  messageId: string,
  message: ChatMessage
): ConversationBranches | null {
  const current = branches.nodes[messageId]
  if (!current || current.message.role !== 'user') return null

  const next = cloneBranches(branches)
  const parentId = current.parentId
  next.nodes[message.id] = {
    id: message.id,
    parentId,
    message,
    children: [],
    selectedChildId: null
  }

  if (parentId && next.nodes[parentId]) {
    const parent = next.nodes[parentId]
    next.nodes[parentId] = {
      ...parent,
      children: [...parent.children, message.id],
      selectedChildId: message.id
    }
  } else {
    next.nodes[message.id] = { ...next.nodes[message.id], parentId: null }
    next.rootIds = [...next.rootIds, message.id]
  }

  return commitLeaf(next, message.id)
}

/** 切到同一位置的前一个或后一个版本，并带上那次编辑后面的对话 */
export function switchMessageVersion(
  branches: ConversationBranches,
  messageId: string,
  delta: -1 | 1
): ConversationBranches | null {
  const siblings = siblingIds(branches, messageId)
  const index = siblings.indexOf(messageId)
  const nextIndex = index + delta
  if (index < 0 || nextIndex < 0 || nextIndex >= siblings.length) return null
  return commitLeaf(branches, deepestLeaf(branches, siblings[nextIndex]))
}

/** 从某条消息起丢掉当前路径上的后续内容，其他版本仍保留 */
export function dropSubtree(branches: ConversationBranches, messageId: string): ConversationBranches {
  const node = branches.nodes[messageId]
  if (!node) return branches

  const remove = new Set<string>()
  const walk = (id: string) => {
    if (remove.has(id)) return
    remove.add(id)
    branches.nodes[id]?.children.forEach(walk)
  }
  walk(messageId)

  const nodes = { ...branches.nodes }
  remove.forEach((id) => {
    delete nodes[id]
  })

  let activeLeafId = ''
  if (node.parentId && nodes[node.parentId]) {
    const parent = nodes[node.parentId]
    const children = parent.children.filter((id) => id !== messageId)
    nodes[node.parentId] = {
      ...parent,
      children,
      selectedChildId: children.includes(parent.selectedChildId ?? '')
        ? parent.selectedChildId
        : children[children.length - 1] ?? null
    }
    activeLeafId = node.parentId
  }

  const rootIds = branches.rootIds.filter((id) => !remove.has(id))
  if (!activeLeafId) activeLeafId = rootIds[rootIds.length - 1] ?? ''
  return commitLeaf({ nodes, rootIds, activeLeafId }, activeLeafId)
}
