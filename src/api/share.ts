import { http } from './http'
import type { ChatMessage } from '@/types'

export interface ShareLinkResult {
  code: number
  msg?: string
  id: string
  updatedAt: number
}

export interface SharedConversation {
  code: number
  msg?: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

export const shareApi = {
  publish(body: { conversationId: string; title: string; messages: ChatMessage[] }) {
    return http.post<ShareLinkResult>('/share', body)
  },
  read(id: string) {
    return http.get<SharedConversation>(`/share/${encodeURIComponent(id)}`)
  }
}
