import './MermaidDiagram.css'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { useI18n } from '@/i18n/useI18n'
import { normalizeMermaid } from '@/utils/mermaid'
import { getThemeSnapshot, subscribeTheme } from '@/utils/theme'

interface MermaidDiagramProps {
  code: string
}

function mountSvg(host: HTMLElement, svg: string) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName.toLowerCase() === 'parsererror' || root.querySelector('parsererror')) {
    throw new Error('svg')
  }
  host.replaceChildren(document.importNode(root, true))
}

export default function MermaidDiagram({ code }: MermaidDiagramProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const { t } = useI18n()
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'light' as const)
  const [failed, setFailed] = useState(false)
  const reactId = useId().replace(/:/g, '')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    setFailed(false)

    const render = async () => {
      const { default: mermaid } = await import('mermaid')
      if (cancelled) return
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: theme === 'dark' ? 'dark' : 'default',
        fontFamily: getComputedStyle(host).fontFamily
      })
      const { svg } = await mermaid.render(`mermaid-${reactId}-${Date.now()}`, normalizeMermaid(code))
      if (cancelled) return
      mountSvg(host, svg)
    }

    render().catch(() => {
      if (cancelled) return
      host.replaceChildren()
      setFailed(true)
    })

    return () => {
      cancelled = true
    }
  }, [code, reactId, theme])

  return (
    <>
      <div
        className="mermaid-diagram"
        ref={hostRef}
        role="img"
        aria-label={t.diagram}
        hidden={failed}
      />
      {failed ? <pre className="mermaid-source">{code}</pre> : null}
    </>
  )
}
