import './Sidebar.css'
import { useMemo, useState } from 'react'
import { App, Avatar, Button, Dropdown, Input, Modal } from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  LogoutOutlined,
  MoreOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  SearchOutlined,
  ShareAltOutlined
} from '@ant-design/icons'
import ShareDialog from '@/components/chat/ShareDialog/ShareDialog'
import { ConversationListSkeleton } from '@/components/chat/ChatSkeleton/ChatSkeleton'
import { displayTitle, type Copy } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import type { AuthUser, Conversation } from '@/types'
import BrandMark from '@/components/BrandMark/BrandMark'

interface SidebarProps {
  conversations: Conversation[]
  loading?: boolean
  activeId: string | null
  user: AuthUser | null
  onNew: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void | Promise<unknown>
  onRename: (id: string, title: string) => void | Promise<boolean>
  onTogglePin: (id: string) => void | Promise<unknown>
  onLogout: () => void
}

const DAY_MS = 24 * 60 * 60 * 1000

function groupLabel(timestamp: number, t: Copy): string {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (timestamp >= startOfToday) return t.today
  if (timestamp >= startOfToday - DAY_MS) return t.yesterday
  if (timestamp >= startOfToday - 7 * DAY_MS) return t.last7Days
  return t.earlier
}

export default function Sidebar({
  conversations,
  loading = false,
  activeId,
  user,
  onNew,
  onSelect,
  onDelete,
  onRename,
  onTogglePin,
  onLogout
}: SidebarProps) {
  const { locale, t } = useI18n()
  const { modal } = App.useApp()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<Conversation | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [sharingId, setSharingId] = useState<string | null>(null)

  const visibleConversations = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return conversations
    return conversations.filter((conversation) => displayTitle(conversation.title).toLowerCase().includes(keyword))
  }, [conversations, query, locale])

  const groups = useMemo(() => {
    const pinned = visibleConversations.filter((conversation) => conversation.pinnedAt)
    const map = new Map<string, Conversation[]>()
    for (const conversation of visibleConversations) {
      if (conversation.pinnedAt) continue
      const label = groupLabel(conversation.updatedAt, t)
      const list = map.get(label) ?? []
      list.push(conversation)
      map.set(label, list)
    }
    const dated = Array.from(map.entries()).map(([label, items]) => ({ label, items }))
    return pinned.length ? [{ label: t.pinned, items: pinned }, ...dated] : dated
  }, [t, visibleConversations])

  const openRename = (conversation: Conversation) => {
    setRenaming(conversation)
    setRenameValue(conversation.title)
  }

  const confirmDelete = (conversation: Conversation) => {
    modal.confirm({
      title: t.deleteChatTitle,
      content: t.deleteChatBody,
      okText: t.delete,
      okButtonProps: { danger: true },
      cancelText: t.cancel,
      onOk: () => onDelete(conversation.id)
    })
  }

  const submitRename = async () => {
    if (!renaming) return
    const saved = await onRename(renaming.id, renameValue)
    if (saved) setRenaming(null)
  }

  return (
    <div className="sidebar-inner">
      <div className="sidebar-brand">
        <BrandMark size={34} />
        <div className="sidebar-brand-text">
          <strong>{t.brand}</strong>
          <span>{locale === 'en' ? '未来智匠' : 'Wise Forge'}</span>
        </div>
      </div>

      <Button
        type="primary"
        block
        className="new-chat-btn"
        icon={<PlusOutlined />}
        onClick={onNew}
      >
        {t.newChat}
      </Button>

      <Input
        className="conv-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t.searchChats}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={t.searchChats}
      />

      <div className="conv-scroll">
        {loading && conversations.length === 0 ? (
          <ConversationListSkeleton />
        ) : conversations.length === 0 ? (
          <div className="conv-empty">
            <p>{t.noChats}</p>
            <span>{t.noChatsHint}</span>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="conv-empty">
            <p>{t.noMatch}</p>
            <span>{t.noMatchHint}</span>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="conv-group">
              <div className="conv-group-label">{group.label}</div>
              {group.items.map((conversation) => (
                <div
                  key={conversation.id}
                  role="button"
                  tabIndex={0}
                  className={
                    conversation.id === activeId ? 'conv-item is-active' : 'conv-item'
                  }
                  onClick={() => onSelect(conversation.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect(conversation.id)
                    }
                  }}
                >
                  {conversation.pinnedAt ? <PushpinFilled className="conv-pin" /> : null}
                  <span className="conv-title">{displayTitle(conversation.title)}</span>
                  <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{
                      items: [
                        {
                          key: 'pin',
                          label: conversation.pinnedAt ? t.unpin : t.pinned,
                          icon: <PushpinOutlined />
                        },
                        { key: 'rename', label: t.rename, icon: <EditOutlined /> },
                        { key: 'share', label: t.share, icon: <ShareAltOutlined /> },
                        {
                          key: 'delete',
                          label: t.delete,
                          icon: <DeleteOutlined />,
                          className: 'conv-menu-delete'
                        }
                      ],
                      onClick: ({ key, domEvent }) => {
                        domEvent.stopPropagation()
                        if (key === 'pin') onTogglePin(conversation.id)
                        if (key === 'rename') openRename(conversation)
                        if (key === 'share') setSharingId(conversation.id)
                        if (key === 'delete') confirmDelete(conversation)
                      }
                    }}
                  >
                    <button
                      type="button"
                      className="conv-more"
                      onClick={(event) => event.stopPropagation()}
                      aria-label={t.chatActions}
                    >
                      <MoreOutlined />
                    </button>
                  </Dropdown>
                </div>
              ))}
            </section>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <Avatar size={32} src={user?.img_url || undefined}>
            {!user?.img_url ? (user?.nickname || t.brand).trim().slice(0, 1) : null}
          </Avatar>
          <div className="sidebar-user-meta">
            <span>{user?.nickname || t.user}</span>
            <small>@{user?.username || 'unknown'}</small>
          </div>
          <button type="button" className="sidebar-logout" onClick={onLogout}>
            <LogoutOutlined />
            <span>{t.logout}</span>
          </button>
        </div>
      </div>

      <ShareDialog
        conversation={conversations.find((item) => item.id === sharingId) ?? null}
        userId={user?.id ?? 0}
        onClose={() => setSharingId(null)}
      />

      <Modal
        open={Boolean(renaming)}
        title={t.renameChat}
        okText={t.save}
        cancelText={t.cancel}
        onOk={submitRename}
        onCancel={() => setRenaming(null)}
      >
        <Input
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onPressEnter={submitRename}
          maxLength={40}
          placeholder={t.renamePlaceholder}
          autoFocus
        />
      </Modal>
    </div>
  )
}
