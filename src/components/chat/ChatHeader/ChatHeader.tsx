import './ChatHeader.css'
import { useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { MenuOutlined, MoonOutlined, SearchOutlined, SunOutlined } from '@ant-design/icons'
import LanguageSwitch from '@/components/LanguageSwitch/LanguageSwitch'
import { useI18n } from '@/i18n/useI18n'
import { getStoredTheme, setTheme, subscribeTheme } from '@/utils/theme'

export type ChatPresence = 'idle' | 'connecting' | 'generating'

interface ChatHeaderProps {
  title: string
  presence: ChatPresence
  onOpenSidebar: () => void
  findOpen?: boolean
  onToggleFind?: () => void
}

const PRESENCE_DOT = {
  idle: 'status-dot',
  connecting: 'status-dot is-connecting is-live',
  generating: 'status-dot is-generating is-live'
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
  const { t } = useI18n()
  const presenceText = {
    idle: t.presenceReady,
    connecting: t.presenceConnecting,
    generating: t.presenceGenerating
  }[presence]
  const theme = useSyncExternalStore(subscribeTheme, getStoredTheme, () => 'light' as const)
  const dark = theme === 'dark'

  return (
    <header className="chat-header">
      <button
        type="button"
        className="icon-btn mobile-menu-btn"
        onClick={onOpenSidebar}
        aria-label={t.openSidebar}
      >
        <MenuOutlined />
      </button>

      <div className="chat-header-info">
        <div className="chat-header-title">{title}</div>
        <div className="chat-header-sub" aria-live="polite">
          <span className={PRESENCE_DOT[presence]} />
          {presenceText}
        </div>
      </div>

      <div className="chat-header-actions">
        {onToggleFind && (
          <button
            type="button"
            className={findOpen ? 'icon-btn is-on' : 'icon-btn'}
            onClick={onToggleFind}
            aria-label={t.findInChat}
            aria-pressed={findOpen}
          >
            <SearchOutlined />
          </button>
        )}
        <button
          type="button"
          className="icon-btn theme-toggle"
          onClick={toggleTheme}
          aria-label={dark ? t.themeToLight : t.themeToDark}
          aria-pressed={dark}
        >
          {dark ? <SunOutlined /> : <MoonOutlined />}
        </button>
        <LanguageSwitch />
      </div>
    </header>
  )
}
