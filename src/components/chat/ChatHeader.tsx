import { MenuOutlined } from '@ant-design/icons'

export type ChatPresence = 'idle' | 'connecting' | 'generating'

interface ChatHeaderProps {
  title: string
  presence: ChatPresence
  onOpenSidebar: () => void
}

const PRESENCE = {
  idle: { text: 'DeepSeek · 就绪', dot: 'status-dot' },
  connecting: { text: 'DeepSeek · 正在连接', dot: 'status-dot is-connecting is-live' },
  generating: { text: 'DeepSeek · 正在生成', dot: 'status-dot is-generating is-live' }
} as const

export default function ChatHeader({ title, presence, onOpenSidebar }: ChatHeaderProps) {
  const meta = PRESENCE[presence]

  return (
    <header className="chat-header">
      <button
        type="button"
        className="icon-btn mobile-menu-btn"
        onClick={onOpenSidebar}
        aria-label="打开对话列表"
      >
        <MenuOutlined />
      </button>

      <div className="chat-header-info">
        <div className="chat-header-title">{title}</div>
        <div className="chat-header-sub" aria-live="polite">
          <span className={meta.dot} />
          {meta.text}
        </div>
      </div>
    </header>
  )
}
