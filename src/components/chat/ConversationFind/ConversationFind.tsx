import './ConversationFind.css'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { CloseOutlined, DownOutlined, SearchOutlined, UpOutlined } from '@ant-design/icons'
import { useI18n } from '@/i18n/useI18n'
import type { FindHit } from '@/utils/findHits'

const FIND_ALL = 'wf-find'
const FIND_CURRENT = 'wf-find-current'

function canHighlight(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'
}

function clearHighlights() {
  if (!canHighlight()) return
  CSS.highlights.delete(FIND_ALL)
  CSS.highlights.delete(FIND_CURRENT)
}

function paintHighlights(hits: Range[], current: Range | null) {
  clearHighlights()
  if (!canHighlight() || hits.length === 0) return
  const rest = hits.filter((hit) => hit !== current)
  if (rest.length > 0) CSS.highlights.set(FIND_ALL, new Highlight(...rest))
  if (current) CSS.highlights.set(FIND_CURRENT, new Highlight(current))
}

function collectHits(root: HTMLElement, query: string): Range[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: Range[] = []
  const zones = root.querySelectorAll<HTMLElement>('.user-bubble, .msg-assistant .md-body')
  zones.forEach((zone) => {
    const walker = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      const parent = node.parentElement
      const value = node.nodeValue || ''
      if (value && parent && !parent.closest('button, a, input, textarea')) {
        const lower = value.toLowerCase()
        let from = 0
        while (from < lower.length) {
          const at = lower.indexOf(needle, from)
          if (at < 0) break
          const range = document.createRange()
          range.setStart(node, at)
          range.setEnd(node, at + needle.length)
          hits.push(range)
          from = at + Math.max(needle.length, 1)
        }
      }
      node = walker.nextNode()
    }
  })
  return hits
}

function hitsInMessage(root: HTMLElement, messageId: string, query: string): Range[] {
  const message = root.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`)
  if (!message) return []
  return collectHits(message, query)
}

function scrollHitIntoView(range: Range, scroller: HTMLElement) {
  const rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return
  const box = scroller.getBoundingClientRect()
  if (rect.top >= box.top + 24 && rect.bottom <= box.bottom - 24) return
  scroller.scrollTo({
    top: scroller.scrollTop + rect.top - box.top - box.height / 2,
    behavior: 'smooth'
  })
}

interface ConversationFindProps {
  query: string
  index: number
  count: number
  revision: string
  hit: FindHit | null
  scrollerRef: RefObject<HTMLDivElement | null>
  onQuery: (value: string) => void
  onStep: (delta: number) => void
  onClose: () => void
}

export default function ConversationFind({
  query,
  index,
  count,
  revision,
  hit,
  scrollerRef,
  onQuery,
  onStep,
  onClose
}: ConversationFindProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const scrolledKey = useRef('')

  useLayoutEffect(() => {
    inputRef.current?.focus()
  }, [])

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    let cancelled = false
    let frame = 0
    let tries = 0

    const paint = () => {
      if (cancelled) return
      const visible = collectHits(scroller, query)
      const local = hit ? hitsInMessage(scroller, hit.messageId, query) : []
      const current = local[hit?.occurrence ?? 0] ?? local[0] ?? null
      paintHighlights(visible, current)
      const key = `${query}:${hit?.messageId ?? ''}:${hit?.occurrence ?? 0}`
      if (current && scrolledKey.current !== key) {
        scrolledKey.current = key
        scrollHitIntoView(current, scroller)
      }
      if (!current) scrolledKey.current = key
      // 虚拟列表可能还没挂上目标消息，等它出现后再标出当前命中
      if (hit && !current && tries < 12) {
        tries += 1
        frame = window.requestAnimationFrame(paint)
      }
    }

    paint()
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
    }
  }, [hit, query, revision, scrollerRef])

  useLayoutEffect(() => clearHighlights, [])

  const label = !query.trim() ? '' : count === 0 ? t.noResults : `${(index % count) + 1}/${count}`

  return (
    <div className="conv-find">
      <SearchOutlined className="conv-find-icon" />
      <input
        ref={inputRef}
        value={query}
        placeholder={t.findInChat}
        aria-label={t.findInChat}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          }
          if (event.key !== 'Enter') return
          event.preventDefault()
          onStep(event.shiftKey ? -1 : 1)
        }}
      />
      <span className="conv-find-count">{label}</span>
      <button type="button" className="conv-find-btn" aria-label={t.previousHit} disabled={count === 0} onClick={() => onStep(-1)}>
        <UpOutlined />
      </button>
      <button type="button" className="conv-find-btn" aria-label={t.nextHit} disabled={count === 0} onClick={() => onStep(1)}>
        <DownOutlined />
      </button>
      <button type="button" className="conv-find-btn" aria-label={t.closeFind} onClick={onClose}>
        <CloseOutlined />
      </button>
    </div>
  )
}
