import '@/components/chat/MessageList/MessageList.css'
import '@/components/chat/MessageItem/MessageItem.css'
import './SharePage.css'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Spin } from 'antd'
import { shareApi } from '@/api/share'
import { getErrorMessage } from '@/api/http'
import LanguageSwitch from '@/components/LanguageSwitch/LanguageSwitch'
import { strings } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import type { ChatMessage } from '@/types'
import BrandMark from '@/components/BrandMark/BrandMark'
import MarkdownStream from '@/components/chat/MarkdownStream/MarkdownStream'
import HtmlPreviewDrawer, { HtmlPreviewContext } from '@/components/chat/HtmlPreviewDrawer/HtmlPreviewDrawer'

export default function SharePage() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const [title, setTitle] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    shareApi
      .read(id)
      .then(({ data }) => {
        if (cancelled) return
        if (data.code !== 0) {
          setError(data.msg || strings().shareMissing)
          return
        }
        setTitle(data.title || strings().sharedChat)
        setMessages(Array.isArray(data.messages) ? data.messages : [])
      })
      .catch((reason) => {
        if (!cancelled) setError(getErrorMessage(reason, strings().shareOpenFailed))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <div className="app-splash">
        <BrandMark size={52} />
        <Spin size="small" />
        <span>{t.loading}</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="share-page">
        <div className="share-missing">
          <BrandMark size={48} />
          <h1>{t.shareMissingTitle}</h1>
          <p>{error}</p>
        </div>
      </div>
    )
  }

  return (
    <HtmlPreviewContext.Provider value={setPreviewHtml}>
    <div className="share-page">
      <div className="share-body">
      <header className="share-top">
        <BrandMark size={32} />
        <div>
          <strong>{t.brand}</strong>
          <span>{t.sharedChat}</span>
        </div>
        <LanguageSwitch />
      </header>
      <main className="share-column">
        <h1 className="share-title">{title}</h1>
        <div className="message-list">
          {messages.map((message) =>
            message.role === 'user' ? (
              <div key={message.id} className="msg msg-user">
                <div className="msg-main">
                  <div className="user-bubble">{message.content}</div>
                </div>
              </div>
            ) : (
              <div key={message.id} className="msg msg-assistant">
                <div className="msg-avatar">
                  <BrandMark size={32} />
                </div>
                <div className="msg-main">
                  {message.reasoning ? (
                    <details className="share-reasoning">
                      <summary>{t.thinking}</summary>
                      <p>{message.reasoning}</p>
                    </details>
                  ) : null}
                  <MarkdownStream content={message.content} />
                </div>
              </div>
            )
          )}
        </div>
      </main>
      </div>
      <HtmlPreviewDrawer html={previewHtml} onClose={() => setPreviewHtml(null)} />
    </div>
    </HtmlPreviewContext.Provider>
  )
}
