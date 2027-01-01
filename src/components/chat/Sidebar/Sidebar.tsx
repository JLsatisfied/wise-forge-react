import './Sidebar.css'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { App, Avatar, Button, Dropdown, Input, Modal } from 'antd'
import type { InputRef } from 'antd'
import {
  CloseOutlined,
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
import { authApi } from '@/api/auth'
import { getErrorMessage } from '@/api/http'
import { displayTitle, type Copy } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import { useAuthStore } from '@/store/auth'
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
  const { modal, message } = App.useApp()
  const setUser = useAuthStore((state) => state.setUser)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [renaming, setRenaming] = useState<Conversation | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [sharingId, setSharingId] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileNickname, setProfileNickname] = useState('')
  const [profileAvatar, setProfileAvatar] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const searchInputRef = useRef<InputRef>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const keyword = query.trim().toLowerCase()
  const matchedConversations = useMemo(() => {
    if (!keyword) return []
    return conversations.filter((conversation) => displayTitle(conversation.title).toLowerCase().includes(keyword))
  }, [conversations, keyword, locale])

  const groups = useMemo(() => {
    const pinned = conversations.filter((conversation) => conversation.pinnedAt)
    const map = new Map<string, Conversation[]>()
    for (const conversation of conversations) {
      if (conversation.pinnedAt) continue
      const label = groupLabel(conversation.updatedAt, t)
      const list = map.get(label) ?? []
      list.push(conversation)
      map.set(label, list)
    }
    const dated = Array.from(map.entries()).map(([label, items]) => ({ label, items }))
    return pinned.length ? [{ label: t.pinned, items: pinned }, ...dated] : dated
  }, [conversations, t])

  useEffect(() => {
    if (!searchOpen) return
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [searchOpen])

  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  const pickConversation = (id: string) => {
    onSelect(id)
    closeSearch()
  }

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

  const openProfile = () => {
    if (!user) return
    setProfileNickname(user.nickname || '')
    setProfileAvatar(user.img_url || '')
    setProfileOpen(true)
  }

  const handleAvatarFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      message.error(t.avatarType)
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      message.error(t.avatarSize)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setProfileAvatar(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const submitProfile = async () => {
    const nickname = profileNickname.trim()
    if (!nickname) {
      message.error(t.enterNickname)
      return
    }
    setProfileSaving(true)
    try {
      const { data } = await authApi.updateUser({
        nickname,
        img_url: profileAvatar
      })
      if (data.code !== 0) {
        message.error(data.msg || t.profileSaveFailed)
        return
      }
      const profile = await authApi.getUser()
      if (profile.data.code !== 0 || !profile.data.users) {
        message.error(profile.data.msg || t.profileSaveFailed)
        return
      }
      setUser(profile.data.users)
      message.success(t.profileSaved)
      setProfileOpen(false)
    } catch (error) {
      message.error(getErrorMessage(error, t.profileSaveFailed))
    } finally {
      setProfileSaving(false)
    }
  }

  return (
    <div className="sidebar-inner">
      <div className="sidebar-brand">
        <BrandMark size={34} />
        <div className="sidebar-brand-text">
          <strong>{t.brand}</strong>
          <span>{locale === 'en' ? '未来智匠' : 'Wise Forge'}</span>
        </div>
        <button
          type="button"
          className={searchOpen ? 'sidebar-search-btn is-on' : 'sidebar-search-btn'}
          aria-label={t.searchChats}
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen(true)}
        >
          <SearchOutlined />
        </button>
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

      <div className="conv-scroll">
        {loading && conversations.length === 0 ? (
          <ConversationListSkeleton />
        ) : conversations.length === 0 ? (
          <div className="conv-empty">
            <p>{t.noChats}</p>
            <span>{t.noChatsHint}</span>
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
          <button
            type="button"
            className="sidebar-user-main"
            onClick={openProfile}
            aria-label={t.editProfile}
          >
            <Avatar size={32} src={user?.img_url || undefined}>
              {!user?.img_url ? (user?.nickname || t.brand).trim().slice(0, 1) : null}
            </Avatar>
            <div className="sidebar-user-meta">
              <span>{user?.nickname || t.user}</span>
              <small>@{user?.username || 'unknown'}</small>
            </div>
          </button>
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
        open={searchOpen}
        footer={null}
        closable={false}
        destroyOnHidden
        width={480}
        className="conv-search-modal"
        onCancel={closeSearch}
      >
        <div className="conv-search-bar">
          <Input
            ref={searchInputRef}
            className="conv-search"
            allowClear
            size="large"
            prefix={<SearchOutlined />}
            placeholder={t.searchChats}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t.searchChats}
          />
          <button
            type="button"
            className="conv-search-close"
            aria-label={t.closeSearch}
            onClick={closeSearch}
          >
            <CloseOutlined />
          </button>
        </div>
        {keyword && matchedConversations.length > 0 ? (
          <div className="conv-search-results">
            {matchedConversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                className={
                  conversation.id === activeId ? 'conv-search-item is-active' : 'conv-search-item'
                }
                onClick={() => pickConversation(conversation.id)}
              >
                {conversation.pinnedAt ? <PushpinFilled className="conv-pin" /> : null}
                <span>{displayTitle(conversation.title)}</span>
              </button>
            ))}
          </div>
        ) : null}
        {keyword && matchedConversations.length === 0 ? (
          <div className="conv-search-empty">
            <p>{conversations.length === 0 ? t.noChats : t.noMatch}</p>
            <span>{conversations.length === 0 ? t.noChatsHint : t.noMatchHint}</span>
          </div>
        ) : null}
      </Modal>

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

      <Modal
        open={profileOpen}
        title={t.editProfile}
        okText={t.save}
        cancelText={t.cancel}
        confirmLoading={profileSaving}
        onOk={() => void submitProfile()}
        onCancel={() => setProfileOpen(false)}
        destroyOnHidden
        width={360}
        className="profile-modal"
        centered
      >
        <div className="profile-form">
          <div className="profile-avatar-block">
            <button
              type="button"
              className="profile-avatar-btn"
              onClick={() => avatarInputRef.current?.click()}
              aria-label={t.changeAvatar}
            >
              {profileAvatar ? (
                <img src={profileAvatar} alt={t.avatarPreview} />
              ) : (
                <span>{(profileNickname || t.brand).trim().slice(0, 1)}</span>
              )}
            </button>
            <div className="profile-avatar-text">
              <strong>{t.changeAvatar}</strong>
              <span>{t.avatarHint}</span>
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              onChange={handleAvatarFile}
            />
          </div>
          <label className="profile-field">
            <span>{t.nickname}</span>
            <Input
              value={profileNickname}
              onChange={(event) => setProfileNickname(event.target.value)}
              onPressEnter={() => void submitProfile()}
              maxLength={20}
              placeholder={t.enterNickname}
            />
          </label>
          <label className="profile-field">
            <span>{t.account}</span>
            <Input value={user?.username || ''} disabled />
            <small>{t.usernameLocked}</small>
          </label>
        </div>
      </Modal>
    </div>
  )
}
