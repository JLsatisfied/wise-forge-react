import './ShareDialog.css'
import { useEffect, useMemo, useState } from 'react'
import { App, Button, Modal } from 'antd'
import { CheckOutlined, LinkOutlined } from '@ant-design/icons'
import { useI18n } from '@/i18n/useI18n'
import { shareApi } from '@/api/share'
import { getErrorMessage } from '@/api/http'
import type { Conversation } from '@/types'
import {
  loadShareRecord,
  saveShareRecord,
  shareFingerprint,
  shareUrl
} from '@/utils/shareLink'

interface ShareDialogProps {
  conversation: Conversation | null
  userId: number
  onClose: () => void
}

function previewText(content: string) {
  const plain = content.replace(/\s+/g, ' ').trim()
  if (plain.length <= 72) return plain
  return `${plain.slice(0, 72)}…`
}

export default function ShareDialog({ conversation, userId, onClose }: ShareDialogProps) {
  const { t } = useI18n()
  const { message: toast } = App.useApp()
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [record, setRecord] = useState(() =>
    conversation ? loadShareRecord(userId, conversation.id) : null
  )

  useEffect(() => {
    setRecord(conversation ? loadShareRecord(userId, conversation.id) : null)
    setCopied(false)
  }, [conversation?.id, userId])

  const fingerprint = useMemo(
    () => (conversation ? shareFingerprint(conversation) : ''),
    [conversation]
  )
  const hasContent = Boolean(conversation?.messages.some((message) => message.content.trim()))
  const link = record ? shareUrl(record.id) : ''
  const stale = Boolean(record && record.fingerprint !== fingerprint)

  const publish = async () => {
    if (!conversation || creating || !hasContent) return
    setCreating(true)
    try {
      const { data } = await shareApi.publish({
        conversationId: conversation.id,
        title: conversation.title,
        messages: conversation.messages
      })
      if (data.code !== 0 || !data.id) {
        toast.error(data.msg || t.shareFailed)
        return
      }
      const next = { id: data.id, fingerprint }
      saveShareRecord(userId, conversation.id, next)
      setRecord(next)
      setCopied(false)
    } catch (error) {
      toast.error(getErrorMessage(error, t.shareFailed))
    } finally {
      setCreating(false)
    }
  }

  const copyLink = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      toast.success(t.linkCopied)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t.copyFailed)
    }
  }

  return (
    <Modal
      open={Boolean(conversation)}
      title={t.shareTitle}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={480}
      className="share-modal"
    >
      {conversation && (
        <div className="share-dialog">
          <p className="share-note">{t.shareNote}</p>
          <div className="share-preview">
            {hasContent ? (
              conversation.messages.slice(0, 6).map((message) => (
                <div
                  key={message.id}
                  className={message.role === 'user' ? 'share-line is-user' : 'share-line'}
                >
                  <span>{message.role === 'user' ? t.you : t.brand}</span>
                  <p>{previewText(message.content) || '…'}</p>
                </div>
              ))
            ) : (
              <p className="share-empty">{t.shareEmpty}</p>
            )}
          </div>
          {link ? (
            <div className="share-link-row">
              <LinkOutlined />
              <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
              <button type="button" onClick={copyLink}>
                {copied ? <CheckOutlined /> : null}
                {copied ? t.copied : t.copy}
              </button>
            </div>
          ) : null}
          <div className="share-actions">
            <span>{link ? t.shareStale : t.shareFresh}</span>
            {link && stale ? (
              <Button onClick={publish} loading={creating}>
                {t.updateLink}
              </Button>
            ) : null}
            {!link ? (
              <Button type="primary" onClick={publish} loading={creating} disabled={!hasContent}>
                {t.createLink}
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  )
}
