import './HtmlPreviewDrawer.css'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { CloseOutlined } from '@ant-design/icons'
import { useI18n } from '@/i18n/useI18n'

export const HtmlPreviewContext = createContext<(html: string) => void>(() => {})

export function useHtmlPreview() {
  return useContext(HtmlPreviewContext)
}

interface HtmlPreviewDrawerProps {
  html: string | null
  onClose: () => void
}

export default function HtmlPreviewDrawer({ html, onClose }: HtmlPreviewDrawerProps) {
  const { t } = useI18n()
  const open = html !== null
  const drawerRef = useRef<HTMLElement>(null)
  const [frameHtml, setFrameHtml] = useState('')

  useEffect(() => {
    if (html !== null) setFrameHtml(html)
  }, [html])

  useEffect(() => {
    if (open) return
    const active = document.activeElement
    if (active instanceof HTMLElement && drawerRef.current?.contains(active)) {
      active.blur()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <aside
      ref={drawerRef}
      className={open ? 'html-preview-drawer is-open' : 'html-preview-drawer'}
      inert={!open}
    >
      <div className="html-preview-drawer-inner">
        <header className="html-preview-drawer-head">
          <div className="html-preview-drawer-titles">
            <h3>{t.htmlPreview}</h3>
            <p className="html-preview-note">{t.htmlPreviewNote}</p>
          </div>
          <button
            type="button"
            className="html-preview-drawer-close"
            aria-label={t.closeHtmlPreview}
            onClick={onClose}
          >
            <CloseOutlined />
          </button>
        </header>
        <iframe
          className="html-preview-frame"
          title={t.htmlFrame}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          referrerPolicy="no-referrer"
          srcDoc={frameHtml}
        />
      </div>
    </aside>
  )
}
