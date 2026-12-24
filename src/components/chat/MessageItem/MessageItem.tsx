import './MessageItem.css'
import { memo, useEffect, useRef, useState } from 'react'
import { App, Avatar, Tooltip } from 'antd'
import {
  BulbOutlined,
  CaretRightOutlined,
  CheckOutlined,
  GlobalOutlined,
  CopyOutlined,
  DownOutlined,
  LeftOutlined,
  RightOutlined,
  EditOutlined,
  ReloadOutlined,
  SoundOutlined,
  StopOutlined,
  WarningOutlined
} from '@ant-design/icons'
import type { ChatMessage, MessageVersion, SearchSource } from '@/types'
import { useI18n } from '@/i18n/useI18n'
import BrandMark from '@/components/BrandMark/BrandMark'
import MarkdownStream from '../MarkdownStream/MarkdownStream'
import SourceDrawer from '../SourceDrawer/SourceDrawer'

interface MessageItemProps {
  message: ChatMessage
  userAvatar?: string
  userName?: string
  /** 全局是否有请求进行中（生成 / 检索） */
  busy?: boolean
  /** 当前消息是否正在朗读 */
  speaking?: boolean
  /** 用户消息被编辑过才会有。current 与 total 相等表示当前这次对话 */
  version?: MessageVersion
  onEdit?: (messageId: string, text: string) => void
  onSwitchVersion?: (messageId: string, delta: -1 | 1) => void
  onRegenerate?: (messageId: string) => void
  onSpeak?: (messageId: string, content: string) => void
  /** 只有最后一条被停止的回答可以接着写 */
  canContinue?: boolean
  onContinue?: (messageId: string) => void
}

function TypingDots() {
  const { t } = useI18n()
  return (
    <span className="typing-dots" aria-label={t.generating}>
      <i />
      <i />
      <i />
    </span>
  )
}

function ThinkingPanel({ reasoning, streaming }: { reasoning: string; streaming: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(streaming)
  const bodyRef = useRef<HTMLDivElement>(null)

  // 推理内容持续增长时，自动跟随到最新一行
  useEffect(() => {
    if (!streaming) return
    const element = bodyRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [reasoning, streaming])

  return (
    <div className={open ? 'thinking-panel is-open' : 'thinking-panel'}>
      <button type="button" className="thinking-head" onClick={() => setOpen((value) => !value)}>
        <span className="thinking-icon">
          <BulbOutlined />
        </span>
        <span className="thinking-title">{streaming ? t.thinkingNow : t.thinking}</span>
        <DownOutlined className="thinking-arrow" />
      </button>
      {open && (
        <div className="thinking-body" ref={bodyRef}>
          {reasoning}
        </div>
      )}
    </div>
  )
}

function AssistantMessage({
  message,
  busy = false,
  speaking = false,
  onRegenerate,
  onSpeak,
  canContinue = false,
  onContinue
}: MessageItemProps) {
  const { t } = useI18n()
  const { message: toast } = App.useApp()
  const [copied, setCopied] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)

  const streaming = message.status === 'streaming'
  const reasoning = message.reasoning?.trim() || ''
  const hasContent = Boolean(message.content.trim())
  const sources = message.sources || []
  const searching = Boolean(message.searching)

  const openSources = (index: number | null) => {
    setFocusIndex(index)
    setSourcesOpen(true)
  }

  const handleCopy = async () => {
    if (!message.content) return
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      toast.success(t.copiedAnswer)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t.copyFailed)
    }
  }

  return (
    <div className="msg msg-assistant" data-message-id={message.id}>
      <div className="msg-avatar">
        <BrandMark size={32} />
      </div>
      <div className="msg-main">
        {reasoning && <ThinkingPanel reasoning={reasoning} streaming={streaming && !hasContent} />}

        {searching && sources.length === 0 && (
          <div className="search-status-label">
            <GlobalOutlined />
            <span>{t.searching}</span>
          </div>
        )}

        {sources.length > 0 && (
          <button type="button" className="search-sources-toggle" onClick={() => openSources(null)}>
            <span className="search-favicon-stack" aria-hidden="true">
              {sources.slice(0, 3).map((source) => (
                <span key={source.url}>
                  <SiteMark source={source} />
                </span>
              ))}
            </span>
            <span>{searching ? t.searching : t.searched(sources.length)}</span>
            <RightOutlined />
          </button>
        )}

        {message.status === 'error' && (
          <div className="msg-error">
            <WarningOutlined />
            <span>{message.error || t.serviceDown}</span>
          </div>
        )}

        {hasContent ? (
          <MarkdownStream
            content={message.content}
            streaming={streaming}
            sources={sources}
            citations={message.citations}
            onCite={openSources}
          />
        ) : (
          streaming &&
          !reasoning &&
          !searching && (
            <div className="msg-typing">
              <TypingDots />
              <span>{t.thinkingLabel}</span>
            </div>
          )
        )}

        {hasContent && message.status === 'stopped' && (
          <div className="msg-note">
            <StopOutlined /> {t.stopped}
          </div>
        )}

        {hasContent && !streaming && (
          <div className="msg-actions">
            {canContinue && (message.status === 'stopped' || message.status === 'error') && (
              <button
                type="button"
                className="msg-action-chip"
                onClick={() => onContinue?.(message.id)}
                disabled={busy}
              >
                <CaretRightOutlined />
                <span>{t.continue}</span>
              </button>
            )}
            <button type="button" className="msg-action-chip" onClick={handleCopy}>
              {copied ? <CheckOutlined /> : <CopyOutlined />}
              <span>{t.copy}</span>
            </button>
            <button
              type="button"
              className={speaking ? 'msg-action-chip is-active' : 'msg-action-chip'}
              onClick={() => onSpeak?.(message.id, message.content)}
              disabled={busy && !speaking}
            >
              {speaking ? <StopOutlined /> : <SoundOutlined />}
              <span>{speaking ? t.stopSpeak : t.speak}</span>
            </button>
            <button
              type="button"
              className="msg-action-chip"
              onClick={() => onRegenerate?.(message.id)}
              disabled={busy}
            >
              <ReloadOutlined />
              <span>{t.regenerate}</span>
            </button>
          </div>
        )}
      </div>
      <SourceDrawer
        open={sourcesOpen}
        sources={sources}
        focusIndex={focusIndex}
        onClose={() => setSourcesOpen(false)}
      />
    </div>
  )
}

function SiteMark({ source }: { source: SearchSource }) {
  const [failed, setFailed] = useState(false)
  if (!source.siteIcon || failed) return <GlobalOutlined />
  return (
    <img src={source.siteIcon} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  )
}

function UserMessage({
  message,
  userAvatar,
  userName,
  busy = false,
  version,
  onEdit,
  onSwitchVersion
}: MessageItemProps) {
  const { t } = useI18n()
  const { message: toast } = App.useApp()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(message.content)
  const [copied, setCopied] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!editing) setDraft(message.content)
  }, [editing, message.content])

  useEffect(() => {
    if (!editing) return
    const element = textareaRef.current
    if (!element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [editing])

  useEffect(() => {
    if (!editing) return
    const element = textareaRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(Math.max(element.scrollHeight, 88), 240)}px`
  }, [editing, draft])

  const initial = (userName || t.me).trim().slice(0, 1)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      toast.success(t.copiedQuestion)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t.copyFailed)
    }
  }

  const submitEdit = () => {
    const text = draft.trim()
    if (!text) {
      toast.warning(t.emptyMessage)
      return
    }
    setEditing(false)
    if (text === message.content.trim()) return
    onEdit?.(message.id, text)
  }

  const draftReady = Boolean(draft.trim()) && draft.trim() !== message.content.trim()

  return (
    <div className={editing ? 'msg msg-user is-editing' : 'msg msg-user'} data-message-id={message.id}>
      <div className="msg-main">
        {editing ? (
          <div className="user-editor">
            <div className="user-editor-head">
              <EditOutlined />
              <span>{t.editMessage}</span>
            </div>
            <textarea
              ref={textareaRef}
              className="user-editor-input"
              value={draft}
              aria-label={t.editMessageLabel}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setEditing(false)
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  submitEdit()
                }
              }}
            />
            <div className="user-editor-foot">
              <div className="user-editor-note">
                <span>{t.editNote}</span>
                <span className="user-editor-kbd">{t.editKeys}</span>
              </div>
              <div className="user-editor-actions">
                <button type="button" className="user-editor-cancel" onClick={() => setEditing(false)}>
                  {t.cancel}
                </button>
                <button
                  type="button"
                  className="user-editor-save"
                  onClick={submitEdit}
                  disabled={busy || !draftReady}
                >
                  <ReloadOutlined />
                  {t.regenerate}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="user-bubble-wrap">
            <div className="user-bubble">{message.content}</div>
            <div className="user-toolbar">
              {version && version.total > 1 && (
                <div className="version-pager">
                  <button
                    type="button"
                    className="version-arrow"
                    aria-label={t.previousVersion}
                    disabled={busy || version.current <= 1}
                    onClick={() => onSwitchVersion?.(message.id, -1)}
                  >
                    <LeftOutlined />
                  </button>
                  <span className="version-count">
                    {version.current}/{version.total}
                  </span>
                  <button
                    type="button"
                    className="version-arrow"
                    aria-label={t.nextVersion}
                    disabled={busy || version.current >= version.total}
                    onClick={() => onSwitchVersion?.(message.id, 1)}
                  >
                    <RightOutlined />
                  </button>
                </div>
              )}
            <div className="user-actions">
              <Tooltip title={t.copy}>
                <button type="button" className="msg-action-btn" onClick={handleCopy}>
                  {copied ? <CheckOutlined /> : <CopyOutlined />}
                </button>
              </Tooltip>
              <Tooltip title={t.edit}>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={() => {
                    setDraft(message.content)
                    setEditing(true)
                  }}
                  disabled={busy}
                >
                  <EditOutlined />
                </button>
              </Tooltip>
            </div>
            </div>
          </div>
        )}
      </div>
      <Avatar className="msg-avatar user-avatar" size={32} src={userAvatar || undefined}>
        {!userAvatar ? initial : null}
      </Avatar>
    </div>
  )
}

function MessageItem(props: MessageItemProps) {
  return props.message.role === 'assistant' ? (
    <AssistantMessage {...props} />
  ) : (
    <UserMessage {...props} />
  )
}

export default memo(MessageItem)
