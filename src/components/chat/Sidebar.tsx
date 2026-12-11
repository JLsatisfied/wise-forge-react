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
import ShareDialog from '@/components/chat/ShareDialog'
import { ConversationListSkeleton } from '@/components/chat/ChatSkeleton'
import type { AuthUser, Conversation } from '@/types'
import BrandMark from '@/components/BrandMark'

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

function groupLabel(timestamp: number): string {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (timestamp >= startOfToday) return '今天'
  if (timestamp >= startOfToday - DAY_MS) return '昨天'
  if (timestamp >= startOfToday - 7 * DAY_MS) return '近 7 天'
  return '更早'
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
  const { modal } = App.useApp()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<Conversation | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [sharingId, setSharingId] = useState<string | null>(null)

  const visibleConversations = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return conversations
    return conversations.filter((conversation) => conversation.title.toLowerCase().includes(keyword))
  }, [conversations, query])

  const groups = useMemo(() => {
    const pinned = visibleConversations.filter((conversation) => conversation.pinnedAt)
    const map = new Map<string, Conversation[]>()
    for (const conversation of visibleConversations) {
      if (conversation.pinnedAt) continue
      const label = groupLabel(conversation.updatedAt)
      const list = map.get(label) ?? []
      list.push(conversation)
      map.set(label, list)
    }
    const dated = Array.from(map.entries()).map(([label, items]) => ({ label, items }))
    return pinned.length ? [{ label: '置顶', items: pinned }, ...dated] : dated
  }, [visibleConversations])

  const openRename = (conversation: Conversation) => {
    setRenaming(conversation)
    setRenameValue(conversation.title)
  }

  const confirmDelete = (conversation: Conversation) => {
    modal.confirm({
      title: '删除这段对话？',
      content: '删除后将无法恢复。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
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
          <strong>未来智匠</strong>
          <span>Wise Forge</span>
        </div>
      </div>

      <Button
        type="primary"
        block
        className="new-chat-btn"
        icon={<PlusOutlined />}
        onClick={onNew}
      >
        新建对话
      </Button>

      <Input
        className="conv-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder="搜索对话"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="搜索对话"
      />

      <div className="conv-scroll">
        {loading && conversations.length === 0 ? (
          <ConversationListSkeleton />
        ) : conversations.length === 0 ? (
          <div className="conv-empty">
            <p>还没有对话记录</p>
            <span>开始你的第一段对话吧</span>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="conv-empty">
            <p>没有匹配的对话</p>
            <span>换个标题关键词试试</span>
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
                  <span className="conv-title">{conversation.title}</span>
                  <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{
                      items: [
                        {
                          key: 'pin',
                          label: conversation.pinnedAt ? '取消置顶' : '置顶',
                          icon: <PushpinOutlined />
                        },
                        { key: 'rename', label: '重命名', icon: <EditOutlined /> },
                        { key: 'share', label: '分享', icon: <ShareAltOutlined /> },
                        {
                          key: 'delete',
                          label: '删除',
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
                      aria-label="对话操作"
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
            {!user?.img_url ? (user?.nickname || '匠').trim().slice(0, 1) : null}
          </Avatar>
          <div className="sidebar-user-meta">
            <span>{user?.nickname || '用户'}</span>
            <small>@{user?.username || 'unknown'}</small>
          </div>
          <button type="button" className="sidebar-logout" onClick={onLogout}>
            <LogoutOutlined />
            <span>退出</span>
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
        title="重命名对话"
        okText="保存"
        cancelText="取消"
        onOk={submitRename}
        onCancel={() => setRenaming(null)}
      >
        <Input
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onPressEnter={submitRename}
          maxLength={40}
          placeholder="输入对话名称"
          autoFocus
        />
      </Modal>
    </div>
  )
}
