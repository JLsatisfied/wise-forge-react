import type { ChatMessage, MessageVersion } from '@/types'
import MessageItem from './MessageItem'

interface MessageListProps {
  messages: ChatMessage[]
  userAvatar?: string
  userName?: string
  busy?: boolean
  speakingId?: string | null
  versions?: Record<string, MessageVersion>
  onEdit: (messageId: string, text: string) => void
  onSwitchVersion: (messageId: string, delta: -1 | 1) => void
  onRegenerate: (messageId: string) => void
  onSpeak: (messageId: string, content: string) => void
}

export default function MessageList({
  messages,
  userAvatar,
  userName,
  busy,
  speakingId,
  versions,
  onEdit,
  onSwitchVersion,
  onRegenerate,
  onSpeak
}: MessageListProps) {
  return (
    <div className="message-list">
      {messages.map((message) => (
        <MessageItem
          key={message.id}
          message={message}
          userAvatar={userAvatar}
          userName={userName}
          busy={busy}
          speaking={speakingId === message.id}
          version={versions?.[message.id]}
          onEdit={onEdit}
          onSwitchVersion={onSwitchVersion}
          onRegenerate={onRegenerate}
          onSpeak={onSpeak}
        />
      ))}
    </div>
  )
}
