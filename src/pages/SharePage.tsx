import '@/styles/message.css'
import '@/styles/share.css'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Spin } from 'antd'
import { shareApi } from '@/api/share'
import { getErrorMessage } from '@/api/http'
import type { ChatMessage } from '@/types'
import BrandMark from '@/components/BrandMark'
import MarkdownStream from '@/components/chat/MarkdownStream'

export default function SharePage() {
  const { id = '' } = useParams()
  const [title, setTitle] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    shareApi
      .read(id)
      .then(({ data }) => {
        if (cancelled) return
        if (data.code !== 0) {
          setError(data.msg || '链接不存在或已失效')
          return
        }
        setTitle(data.title || '分享的对话')
        setMessages(Array.isArray(data.messages) ? data.messages : [])
      })
      .catch((reason) => {
        if (!cancelled) setError(getErrorMessage(reason, '分享内容暂时无法打开'))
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
        <span>加载中…</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="share-page">
        <div className="share-missing">
          <BrandMark size={48} />
          <h1>无法打开这段对话</h1>
          <p>{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="share-page">
      <header className="share-top">
        <BrandMark size={32} />
        <div>
          <strong>未来智匠</strong>
          <span>分享的对话</span>
        </div>
      </header>
      <main className="chat-column share-column">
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
                      <summary>深度思考</summary>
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
  )
}
