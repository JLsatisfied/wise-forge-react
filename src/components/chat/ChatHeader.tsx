import { useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { MenuOutlined, MoonOutlined, SearchOutlined, SunOutlined } from '@ant-design/icons'
import { getStoredTheme, setTheme, subscribeTheme } from '@/utils/theme'

export type ChatPresence = 'idle' | 'connecting' | 'generating'

interface ChatHeaderProps {
  title: string
  presence: ChatPresence
  onOpenSidebar: () => void
  findOpen?: boolean
  onToggleFind?: () => void
}

const PRESENCE = {
  idle: { text: 'DeepSeek · 就绪', dot: 'status-dot' },
  connecting: { text: 'DeepSeek · 正在连接', dot: 'status-dot is-connecting is-live' },
  generating: { text: 'DeepSeek · 正在生成', dot: 'status-dot is-generating is-live' }
} as const

function toggleTheme(event: MouseEvent<HTMLButtonElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  const next = getStoredTheme() === 'dark' ? 'light' : 'dark'
  document.documentElement.style.setProperty('--theme-x', `${rect.left + rect.width / 2}px`)
  document.documentElement.style.setProperty('--theme-y', `${rect.top + rect.height / 2}px`)
  const apply = () => flushSync(() => setTheme(next))
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const start = document.startViewTransition?.bind(document)
  if (!reduce && start) {
    start(apply)
    return
  }
  setTheme(next)
}

export default function ChatHeader({ title, presence, onOpenSidebar, findOpen = false, onToggleFind }: ChatHeaderProps) {
  const meta = PRESENCE[presence]
  const theme = useSyncExternalStore(subscribeTheme, getStoredTheme, () => 'light' as const)
  const dark = theme === 'dark'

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

      <div className="chat-header-actions">
        {onToggleFind && (
          <button
            type="button"
            className={findOpen ? 'icon-btn is-on' : 'icon-btn'}
            onClick={onToggleFind}
            aria-label="在这段对话中查找"
            aria-pressed={findOpen}
          >
            <SearchOutlined />
          </button>
        )}
        <button
          type="button"
          className="icon-btn theme-toggle"
          onClick={toggleTheme}
          aria-label={dark ? '切换到白天模式' : '切换到黑夜模式'}
          aria-pressed={dark}
        >
          {dark ? <SunOutlined /> : <MoonOutlined />}
        </button>
      </div>
    </header>
  )
}
