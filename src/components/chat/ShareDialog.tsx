import { useEffect, useMemo, useState } from 'react'
import { App, Button, Modal } from 'antd'
import { CheckOutlined, LinkOutlined } from '@ant-design/icons'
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
        toast.error(data.msg || '分享链接创建失败')
        return
      }
      const next = { id: data.id, fingerprint }
      saveShareRecord(userId, conversation.id, next)
      setRecord(next)
      setCopied(false)
    } catch (error) {
      toast.error(getErrorMessage(error, '分享链接创建失败'))
    } finally {
      setCreating(false)
    }
  }

  const copyLink = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      toast.success('链接已复制')
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('复制失败，请手动选择复制')
    }
  }

  return (
    <Modal
      open={Boolean(conversation)}
      title="分享对话"
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={480}
      className="share-modal"
    >
      {conversation && (
        <div className="share-dialog">
          <p className="share-note">获得链接的人可以查看这段对话的副本，无法继续提问。</p>
          <div className="share-preview">
            {hasContent ? (
              conversation.messages.slice(0, 6).map((message) => (
                <div
                  key={message.id}
                  className={message.role === 'user' ? 'share-line is-user' : 'share-line'}
                >
                  <span>{message.role === 'user' ? '你' : '未来智匠'}</span>
                  <p>{previewText(message.content) || '…'}</p>
                </div>
              ))
            ) : (
              <p className="share-empty">这段对话还没有内容</p>
            )}
          </div>
          {link ? (
            <div className="share-link-row">
              <LinkOutlined />
              <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
              <button type="button" onClick={copyLink}>
                {copied ? <CheckOutlined /> : null}
                {copied ? '已复制' : '复制'}
              </button>
            </div>
          ) : null}
          <div className="share-actions">
            <span>{link ? '之后的新消息不会自动出现在链接里。' : '链接是当前对话的一份副本。'}</span>
            {link && stale ? (
              <Button onClick={publish} loading={creating}>
                更新链接
              </Button>
            ) : null}
            {!link ? (
              <Button type="primary" onClick={publish} loading={creating} disabled={!hasContent}>
                创建链接
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  )
}
