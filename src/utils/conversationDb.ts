import type { Conversation } from '@/types'

const DB_NAME = 'wise-forge-react'
const STORE = 'conversations'

interface ConversationRecord {
  key: string
  userId: number
  id: string
  conversation: Conversation
}

let database: IDBDatabase | null = null
let opening: Promise<IDBDatabase> | null = null

function recordKey(userId: number, id: string): string {
  return `${userId}:${id}`
}

function forgetDatabase(db?: IDBDatabase | null) {
  if (!db || database === db) database = null
  opening = null
}

function openDatabase(): Promise<IDBDatabase> {
  if (database) return Promise.resolve(database)
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'key' })
        store.createIndex('userId', 'userId', { unique: false })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      database = db
      // 开发者工具删除库时连接会失效。不关掉并丢掉缓存，下次还会拿到旧连接
      db.onversionchange = () => {
        db.close()
        forgetDatabase(db)
      }
      db.onclose = () => {
        forgetDatabase(db)
      }
      resolve(db)
    }
    request.onerror = () => {
      opening = null
      reject(request.error)
    }
  })
  return opening
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | void> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const request = run(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(request ? request.result : undefined)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
  )
}

export function getStoredConversation(userId: number, id: string): Promise<Conversation | null> {
  return runTransaction('readonly', (store) => store.get(recordKey(userId, id))).then((row) => {
    const record = row as ConversationRecord | undefined
    return record?.conversation ?? null
  })
}

export function listStoredConversations(userId: number): Promise<Conversation[]> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly')
        const request = tx.objectStore(STORE).index('userId').getAll(userId)
        tx.oncomplete = () => {
          const rows = (request.result || []) as ConversationRecord[]
          resolve(rows.map((row) => row.conversation))
        }
        tx.onerror = () => reject(tx.error)
      })
  )
}

export function putStoredConversation(userId: number, conversation: Conversation): Promise<void> {
  const row: ConversationRecord = {
    key: recordKey(userId, conversation.id),
    userId,
    id: conversation.id,
    conversation
  }
  return runTransaction('readwrite', (store) => store.put(row)).then(() => undefined)
}

function hasStoredBranches(conversation: Conversation | undefined): boolean {
  const nodes = conversation?.branches?.nodes
  return Boolean(nodes && Object.keys(nodes).length > 0)
}

/** 按当前应保留的 id 同步本地缓存。没有正文的标题不能覆盖已有正文。 */
export function syncStoredConversations(
  userId: number,
  conversations: Conversation[],
  retainedIds: string[]
): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        const store = tx.objectStore(STORE)
        const request = store.index('userId').getAll(userId)
        request.onsuccess = () => {
          const keep = new Set(retainedIds.map((id) => recordKey(userId, id)))
          const rows = (request.result || []) as ConversationRecord[]
          rows.forEach((row) => {
            if (!keep.has(row.key)) store.delete(row.key)
          })
          conversations.forEach((conversation) => {
            const existing = rows.find((row) => row.id === conversation.id)?.conversation
            if (hasStoredBranches(existing) && !hasStoredBranches(conversation)) return
            const row: ConversationRecord = {
              key: recordKey(userId, conversation.id),
              userId,
              id: conversation.id,
              conversation
            }
            store.put(row)
          })
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
  )
}

export function deleteStoredConversation(userId: number, id: string): Promise<void> {
  return runTransaction('readwrite', (store) => store.delete(recordKey(userId, id))).then(() => undefined)
}

/** 关页时数据库已经打开，直接发起写入，避免再等一次异步打开 */
export function putStoredConversationNow(userId: number, conversation: Conversation): void {
  if (!database) return
  const row: ConversationRecord = {
    key: recordKey(userId, conversation.id),
    userId,
    id: conversation.id,
    conversation
  }
  database.transaction(STORE, 'readwrite').objectStore(STORE).put(row)
}

export function deleteStoredConversationNow(userId: number, id: string): void {
  if (!database) return
  database.transaction(STORE, 'readwrite').objectStore(STORE).delete(recordKey(userId, id))
}

/** 对话改由 IndexedDB 保存，清掉以前写在 localStorage 里的副本 */
export function clearLegacyConversationStorage(userId: number): void {
  localStorage.removeItem(`wise-forge-react:conversations:${userId}`)
  localStorage.removeItem(`wise-forge-react:conversations-synced:${userId}`)
  localStorage.removeItem(`wise-forge-react:conversations-migrated:${userId}`)
}
