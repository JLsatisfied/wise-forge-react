/** 登录用户信息（/getUser 返回） */
export interface AuthUser {
  id: number
  nickname: string
  username: string
  img_url: string
  appid: string
}

/** 登录 / 刷新接口返回 */
export interface SessionPayload {
  code: number
  msg: string
  token: string
  /** access token 过期时间（epoch ms） */
  expiresAt: number
  /** refresh token 过期时间（epoch ms） */
  refreshExpiresAt: number
  /** 仅后端开启 REFRESH_TOKEN_IN_BODY 时返回 */
  refreshToken?: string
}

export type ChatRole = 'user' | 'assistant'

export type MessageStatus = 'streaming' | 'done' | 'error' | 'stopped'

export interface SearchSource {
  title: string
  url: string
  siteName?: string
  snippet?: string
  siteIcon?: string
  publishedAt?: string
}

/** 回答里的引用位置。end 按 Unicode 码点计，对应上游 annotations */
export interface SearchCitation {
  url: string
  end: number
}

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  /** 深度思考的推理过程（仅开启思考时有值） */
  reasoning?: string
  /** 联网搜索到的网页 */
  sources?: SearchSource[]
  /** 正文里的引用位置，渲染成编号标签 */
  citations?: SearchCitation[]
  /** 正在等待上游返回检索结果 */
  searching?: boolean
  status: MessageStatus
  /** 请求失败时的可展示文案 */
  error?: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  /** 置顶时间。有值表示固定在列表顶部 */
  pinnedAt?: number
  /** 当前看到的那一条路径。编辑产生的其他版本放在 branches 里 */
  messages: ChatMessage[]
  /** 同一条用户消息的历次编辑。没有时按 messages 线性还原 */
  branches?: ConversationBranches
}

/** 一条消息在分支树上的节点。同一父节点下的用户消息互为版本 */
export interface BranchNode {
  id: string
  parentId: string | null
  message: ChatMessage
  children: string[]
  selectedChildId: string | null
}

export interface ConversationBranches {
  rootIds: string[]
  activeLeafId: string
  nodes: Record<string, BranchNode>
}

/** 用户消息的版本位置。current 与 total 相等时是最新的一次，也就是当前对话 */
export interface MessageVersion {
  current: number
  total: number
}

/** 发送给 ai-core 的对话上下文 */
export interface ChatContextItem {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatResponseChunk {
  choices?: Array<{
    delta?: {
      content?: string
      reasoning_content?: string
      server_tool_event?: ServerToolEvent
      server_tool_calls?: ServerToolStep[]
      annotations?: UrlCitationAnnotation[]
    }
    server_tool_event?: ServerToolEvent
    message?: {
      server_tool_calls?: ServerToolStep[]
    }
    finish_reason?: string
  }>
  /** 后端单独生成的会话标题 */
  title?: string
  /** 流内错误提示 */
  message?: string
}

interface SourceFields {
  title?: string
  url?: string
  site_name?: string
  snippet?: string
  site_icon?: string
  published_at?: string
  date?: string
}

interface ServerToolEvent {
  type?: string
  call?: {
    action?: { type?: string }
    sources?: SourceFields[]
    page?: SourceFields
  }
}

interface ServerToolStep {
  calls?: Array<{
    sources?: SourceFields[]
    page?: SourceFields
  }>
}

interface UrlCitationAnnotation {
  type?: string
  url_citation?: {
    url?: string
    title?: string
    start_index?: number
    end_index?: number
  }
}
