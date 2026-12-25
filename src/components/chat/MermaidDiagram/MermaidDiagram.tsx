import './MermaidDiagram.css'
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { App } from 'antd'
import {
  CheckOutlined,
  CopyOutlined,
  MinusOutlined,
  PlusOutlined
} from '@ant-design/icons'
import svgPanZoom from 'svg-pan-zoom'
import { useI18n } from '@/i18n/useI18n'
import {
  clearPendingMermaid,
  normalizeMermaid,
  readCachedMermaid,
  readPendingMermaid,
  writeCachedMermaid,
  writePendingMermaid
} from '@/utils/mermaid'
import { getThemeSnapshot, subscribeTheme } from '@/utils/theme'

interface MermaidDiagramProps {
  code: string
}

type PanZoomHandle = ReturnType<typeof svgPanZoom>

const ZOOM_STEP = 0.25
const ZOOM_MIN = 0.5
const ZOOM_MAX = 2.5

function readViewBoxSize(svg: SVGElement) {
  const viewBox = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/)
  if (!viewBox || viewBox.length !== 4) return { width: 0, height: 0 }
  const width = Number.parseFloat(viewBox[2])
  const height = Number.parseFloat(viewBox[3])
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0 }
  }
  return { width, height }
}

function mountSvg(host: HTMLElement, svg: string) {
  // mermaid 流程图标签里的 <br> 不是合法 XML，直接解析会失败
  const doc = new DOMParser().parseFromString(svg.replace(/<br\s*>/gi, '<br/>'), 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName.toLowerCase() === 'parsererror' || root.querySelector('parsererror')) {
    throw new Error('svg')
  }
  const node = document.importNode(root, true)
  if (!(node instanceof SVGElement)) {
    host.replaceChildren(node)
    return null
  }
  node.removeAttribute('width')
  node.removeAttribute('height')
  node.style.maxWidth = 'none'
  const box = readViewBoxSize(node)
  if (box.width > 0 && box.height > 0) {
    // svg-pan-zoom 初始化后会拿掉 viewBox，缩放窗口变化时还要靠这份尺寸
    node.dataset.diagramWidth = String(box.width)
    node.dataset.diagramHeight = String(box.height)
  }
  host.replaceChildren(node)
  return node
}

/** svg-pan-zoom 要靠 SVG 自身宽高计算视口，窄图仍按原尺寸，避免被拉满对话栏 */
function sizeDiagram(viewport: HTMLElement, svg: SVGElement) {
  const storedWidth = Number.parseFloat(svg.dataset.diagramWidth || '')
  const storedHeight = Number.parseFloat(svg.dataset.diagramHeight || '')
  const box =
    storedWidth > 0 && storedHeight > 0
      ? { width: storedWidth, height: storedHeight }
      : readViewBoxSize(svg)
  const style = getComputedStyle(viewport)
  const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
  const padY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
  const innerWidth = Math.max(viewport.clientWidth - padX, 1)
  if (box.width <= 0 || box.height <= 0) {
    svg.style.width = '100%'
    svg.style.height = '240px'
    viewport.style.height = ''
    return
  }
  const fittedWidth = Math.min(box.width, innerWidth)
  const fittedHeight = fittedWidth * (box.height / box.width)
  svg.style.width = `${fittedWidth}px`
  svg.style.height = `${fittedHeight}px`
  viewport.style.height = `${fittedHeight + padY}px`
}

/** 不传容器时 mermaid 会把临时图画到 body 上，窗口滚动条一出一进，视口就会左右晃 */
function createRenderHost(width: number) {
  const node = document.createElement('div')
  node.setAttribute('aria-hidden', 'true')
  node.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    `width:${Math.max(width, 1)}px`,
    'visibility:hidden',
    'pointer-events:none'
  ].join(';')
  document.body.appendChild(node)
  return node
}

async function renderMermaidSvg(
  source: string,
  theme: string,
  reactId: string,
  width: number,
  fontFamily: string
) {
  const cached = readCachedMermaid(source, theme)
  if (cached) return cached
  const pending = readPendingMermaid(source, theme)
  if (pending) return pending

  const task = (async () => {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      fontFamily
    })
    const scratch = createRenderHost(width)
    try {
      const { svg } = await mermaid.render(`mermaid-${reactId}-${Date.now()}`, source, scratch)
      writeCachedMermaid(source, theme, svg)
      return svg
    } finally {
      scratch.remove()
      clearPendingMermaid(source, theme)
    }
  })()

  writePendingMermaid(source, theme, task)
  return task
}

export default function MermaidDiagram({ code }: MermaidDiagramProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<PanZoomHandle | null>(null)
  const fitZoomRef = useRef(1)
  const { message } = App.useApp()
  const { t } = useI18n()
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'light' as const)
  const source = normalizeMermaid(code)
  const [failed, setFailed] = useState(false)
  const [svg, setSvg] = useState<string | null>(() => readCachedMermaid(source, theme))
  const [view, setView] = useState<'diagram' | 'code'>('diagram')
  const [zoom, setZoom] = useState(1)
  const [fitZoom, setFitZoom] = useState(1)
  const [copied, setCopied] = useState(false)
  const reactId = useId().replace(/:/g, '')

  const destroyPan = () => {
    panRef.current?.destroy()
    panRef.current = null
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    const cached = readCachedMermaid(source, theme)
    if (cached) {
      setFailed(false)
      setSvg(cached)
      return
    }

    setFailed(false)

    renderMermaidSvg(
      source,
      theme,
      reactId,
      host.clientWidth || host.parentElement?.clientWidth || 800,
      getComputedStyle(host).fontFamily
    )
      .then((next) => {
        if (cancelled) return
        setSvg(next)
      })
      .catch(() => {
        if (cancelled) return
        destroyPan()
        host.replaceChildren()
        setSvg(null)
        setFailed(true)
        setView('code')
      })

    return () => {
      cancelled = true
    }
  }, [reactId, source, theme])

  // 图在绘制前挂上，并通知列表立刻改高度，避免先画出图表再滚回底部
  useLayoutEffect(() => {
    const host = hostRef.current
    const viewport = viewportRef.current
    if (!host || !viewport) return

    destroyPan()

    if (svg && !failed && view === 'diagram') {
      try {
        const node = mountSvg(host, svg)
        if (node) {
          sizeDiagram(viewport, node)
          const pan = svgPanZoom(node, {
            panEnabled: true,
            zoomEnabled: true,
            controlIconsEnabled: false,
            dblClickZoomEnabled: false,
            // 滚轮留给对话列表，缩放只走工具栏加减号
            mouseWheelZoomEnabled: false,
            fit: true,
            center: true,
            minZoom: 0.1,
            maxZoom: 20,
            onZoom: (next) => setZoom(next)
          })
          const fitted = pan.getZoom()
          fitZoomRef.current = fitted
          pan.setMinZoom(fitted * ZOOM_MIN)
          pan.setMaxZoom(fitted * ZOOM_MAX)
          panRef.current = pan
          setFitZoom(fitted)
          setZoom(fitted)
        }
      } catch {
        destroyPan()
        host.replaceChildren()
        setFailed(true)
        setView('code')
        return
      }
    } else if (view === 'code' || failed) {
      viewport.style.height = ''
    }

    if (svg || failed) {
      cardRef.current?.dispatchEvent(new Event('wf-row-resize', { bubbles: true }))
    }

    return () => {
      destroyPan()
    }
  }, [failed, svg, view])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    let lastWidth = viewport.clientWidth
    const observer = new ResizeObserver(() => {
      const pan = panRef.current
      const svgNode = hostRef.current?.querySelector('svg')
      if (!pan || !(svgNode instanceof SVGElement) || viewport.hidden) return
      if (viewport.clientWidth === lastWidth) return
      lastWidth = viewport.clientWidth
      sizeDiagram(viewport, svgNode)
      pan.resize()
      pan.fit()
      pan.center()
      const fitted = pan.getZoom()
      fitZoomRef.current = fitted
      pan.setMinZoom(fitted * ZOOM_MIN)
      pan.setMaxZoom(fitted * ZOOM_MAX)
      setFitZoom(fitted)
      setZoom(fitted)
      cardRef.current?.dispatchEvent(new Event('wf-row-resize', { bubbles: true }))
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [failed, svg, view])

  const showCode = view === 'code' || failed
  const zoomMin = fitZoom * ZOOM_MIN
  const zoomMax = fitZoom * ZOOM_MAX

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      message.success(t.copiedCode)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      message.error(t.copyFailed)
    }
  }

  const handleZoom = (direction: 1 | -1) => {
    const pan = panRef.current
    if (!pan) return
    const next = Math.min(
      zoomMax,
      Math.max(zoomMin, pan.getZoom() + fitZoomRef.current * ZOOM_STEP * direction)
    )
    pan.zoom(next)
  }

  return (
    <div className="mermaid-card" ref={cardRef}>
      <div className="mermaid-toolbar">
        <div className="mermaid-tabs" role="tablist" aria-label={t.diagram}>
          <button
            type="button"
            role="tab"
            className={view === 'diagram' && !failed ? 'mermaid-tab is-on' : 'mermaid-tab'}
            aria-selected={view === 'diagram' && !failed}
            disabled={failed}
            onClick={() => setView('diagram')}
          >
            {t.diagramView}
          </button>
          <button
            type="button"
            role="tab"
            className={showCode ? 'mermaid-tab is-on' : 'mermaid-tab'}
            aria-selected={showCode}
            onClick={() => setView('code')}
          >
            {t.codeView}
          </button>
        </div>
        <div className="mermaid-actions">
          {!showCode ? (
            <>
              <button
                type="button"
                className="mermaid-action"
                aria-label={t.zoomOut}
                disabled={zoom <= zoomMin + 0.001}
                onClick={() => handleZoom(-1)}
              >
                <MinusOutlined />
              </button>
              <button
                type="button"
                className="mermaid-action"
                aria-label={t.zoomIn}
                disabled={zoom >= zoomMax - 0.001}
                onClick={() => handleZoom(1)}
              >
                <PlusOutlined />
              </button>
            </>
          ) : (
            <button type="button" className="mermaid-action mermaid-copy" onClick={handleCopy}>
              {copied ? <CheckOutlined /> : <CopyOutlined />}
              <span>{copied ? t.copied : t.copy}</span>
            </button>
          )}
        </div>
      </div>
      <div className="mermaid-viewport" hidden={showCode} ref={viewportRef}>
        <div className="mermaid-diagram" ref={hostRef} role="img" aria-label={t.diagram} />
      </div>
      {showCode ? <pre className="mermaid-source">{code}</pre> : null}
    </div>
  )
}
