import './SourceDrawer.css'
import { useEffect, useState } from 'react'
import { Drawer } from 'antd'
import { CloseOutlined, ExportOutlined, GlobalOutlined } from '@ant-design/icons'
import { useI18n } from '@/i18n/useI18n'
import type { SearchSource } from '@/types'

interface SourceDrawerProps {
  open: boolean
  sources: SearchSource[]
  focusIndex: number | null
  onClose: () => void
}

function formatSourceDate(value?: string): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) {
    const month = String(parsed.getMonth() + 1).padStart(2, '0')
    const day = String(parsed.getDate()).padStart(2, '0')
    return `${parsed.getFullYear()}/${month}/${day}`
  }
  const matched = value.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/)
  if (!matched) return ''
  return `${matched[1]}/${matched[2].padStart(2, '0')}/${matched[3].padStart(2, '0')}`
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return url
  }
}

function SiteIcon({ source }: { source: SearchSource }) {
  const [failed, setFailed] = useState(false)
  if (!source.siteIcon || failed) return <GlobalOutlined />
  return (
    <img
      src={source.siteIcon}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

export default function SourceDrawer({ open, sources, focusIndex, onClose }: SourceDrawerProps) {
  const { t } = useI18n()
  useEffect(() => {
    if (!open || focusIndex === null) return
    const timer = window.setTimeout(() => {
      document
        .querySelector(`[data-source-index="${focusIndex}"]`)
        ?.scrollIntoView({ block: 'center' })
    }, 260)
    return () => window.clearTimeout(timer)
  }, [focusIndex, open])

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="right"
      width="min(420px, 100vw)"
      closable={false}
      destroyOnHidden
      className="source-drawer-panel"
      styles={{ body: { padding: 0 } }}
    >
      <div className="source-drawer">
        <header className="source-drawer-head">
          <span className="source-drawer-icon">
            <GlobalOutlined />
          </span>
          <div className="source-drawer-titles">
            <h3>{t.sourcesTitle}</h3>
            <p>{t.sourcesSummary(sources.length)}</p>
          </div>
          <button type="button" className="source-drawer-close" aria-label={t.closeSources} onClick={onClose}>
            <CloseOutlined />
          </button>
        </header>
        <div className="source-drawer-body">
          {sources.map((source, index) => {
            const date = formatSourceDate(source.publishedAt)
            return (
              <a
                key={`${source.url}-${index}`}
                className={focusIndex === index ? 'source-card is-active' : 'source-card'}
                data-source-index={index}
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                <div className="source-card-top">
                  <span className="source-card-index">{index + 1}</span>
                  <span className="source-card-favicon">
                    <SiteIcon source={source} />
                  </span>
                  <span className="source-card-meta">
                    <span className="source-card-site">{source.siteName || sourceHost(source.url)}</span>
                    {date && <span className="source-card-date">{date}</span>}
                  </span>
                  <ExportOutlined className="source-card-link-icon" />
                </div>
                <h4 className="source-card-title">{source.title || source.url}</h4>
                {source.snippet && <p className="source-card-summary">{source.snippet}</p>}
                <p className="source-card-url">{sourceHost(source.url)}</p>
              </a>
            )
          })}
        </div>
      </div>
    </Drawer>
  )
}
