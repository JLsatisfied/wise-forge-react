import '@/styles/chat-skeleton.css'
import { useI18n } from '@/i18n/useI18n'

const CONV_WIDTHS = ['78%', '62%', '88%', '54%', '70%', '46%']

/** 对话页加载时的整页骨架，替代转圈和「加载中」文案。 */
export default function ChatSkeleton() {
  const { t } = useI18n()
  return (
    <div className="chat-sk" role="status" aria-label={t.loadingChat}>
      <aside className="chat-sk-side">
        <div className="chat-sk-brand">
          <span className="chat-sk-block chat-sk-logo" />
          <span className="chat-sk-block chat-sk-name" />
        </div>
        <span className="chat-sk-block chat-sk-btn" />
        <span className="chat-sk-block chat-sk-search" />
        <div className="chat-sk-convs">
          {CONV_WIDTHS.map((width) => (
            <span key={width} className="chat-sk-block chat-sk-conv" style={{ width }} />
          ))}
        </div>
        <div className="chat-sk-user">
          <span className="chat-sk-block chat-sk-avatar" />
          <span className="chat-sk-block chat-sk-user-line" />
        </div>
      </aside>
      <section className="chat-sk-main">
        <header className="chat-sk-header">
          <span className="chat-sk-block chat-sk-title" />
          <span className="chat-sk-block chat-sk-icon" />
        </header>
        <div className="chat-sk-body">
          <span className="chat-sk-block chat-sk-msg chat-sk-msg-user" />
          <span className="chat-sk-block chat-sk-msg" />
          <span className="chat-sk-block chat-sk-msg chat-sk-msg-short" />
        </div>
        <div className="chat-sk-compose">
          <span className="chat-sk-block chat-sk-input" />
        </div>
      </section>
    </div>
  )
}

/** 侧栏对话列表还在读取时，用几行占位，不显示「正在读取」。 */
export function ConversationListSkeleton() {
  const { t } = useI18n()
  return (
    <div className="chat-sk-list" role="status" aria-label={t.loadingList}>
      {CONV_WIDTHS.map((width) => (
        <span key={width} className="chat-sk-block chat-sk-conv" style={{ width }} />
      ))}
    </div>
  )
}
