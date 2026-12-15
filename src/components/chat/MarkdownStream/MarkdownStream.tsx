import './MarkdownStream.css'
import { createContext, memo, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import type { PluggableList } from 'unified'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { Highlight, themes } from 'prism-react-renderer'
import { App, Modal } from 'antd'
import { CheckOutlined, CopyOutlined, EyeOutlined } from '@ant-design/icons'
import { useI18n } from '@/i18n/useI18n'
import { normalizeLanguage } from '@/utils/codeHighlight'
import { withCitationMarkers } from '@/utils/citations'
import { normalizeMathDelimiters, splitMarkdownBlocks } from '@/utils/markdown'
import { mermaidSource } from '@/utils/mermaid'
import MermaidDiagram from '../MermaidDiagram/MermaidDiagram'
import type { SearchCitation, SearchSource } from '@/types'

const CitationContext = createContext<(index: number) => void>(() => {})

const REMARK_PLUGINS: PluggableList = [remarkGfm, remarkMath]
const REHYPE_PLUGINS: PluggableList = [[rehypeKatex, { strict: 'ignore', errorColor: 'currentColor' }]]

function extractLanguage(children: ReactNode): string {
  if (!children || typeof children !== 'object' || !('props' in children)) return ''
  const props = (children as { props?: { className?: string } }).props
  const match = /language-([^\s]+)/.exec(props?.className || '')
  return match ? match[1] : ''
}

function extractText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

/** 代码块：不注入 HTML，完全由 React 组件渲染；HTML 代码可打开沙箱 iframe 预览 */
function CodeBlock({ children }: { children?: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null)
  const { message } = App.useApp()
  const [copied, setCopied] = useState(false)
  const { t } = useI18n()
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  const language = extractLanguage(children)
  const isHtml = /^(html?|xhtml)$/i.test(language)
  const prismLanguage = normalizeLanguage(language)
  const codeText = extractText(children).replace(/\n$/, '')

  const handleCopy = async () => {
    const text = codeText || preRef.current?.innerText || ''
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      message.success(t.copiedCode)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      message.error(t.copyFailed)
    }
  }

  const handlePreview = () => {
    setPreviewHtml(codeText || preRef.current?.innerText || '')
  }

  return (
    <>
      <div className="md-code">
        <div className="md-code-head">
          <span className="md-code-lang">{language || 'code'}</span>
          <div className="md-code-actions">
            {isHtml && (
              <button type="button" className="md-code-copy" onClick={handlePreview}>
                <EyeOutlined />
                <span>{t.preview}</span>
              </button>
            )}
            <button type="button" className="md-code-copy" onClick={handleCopy}>
              {copied ? <CheckOutlined /> : <CopyOutlined />}
              <span>{copied ? t.copied : t.copy}</span>
            </button>
          </div>
        </div>
        {prismLanguage ? (
          <Highlight theme={themes.nightOwl} code={codeText} language={prismLanguage}>
            {({ className, style, tokens, getLineProps, getTokenProps }) => (
              <pre
                ref={preRef}
                className={`${className} md-code-highlight`}
                style={{ ...style, backgroundColor: 'transparent' }}
              >
                {tokens.map((line, lineIndex) => (
                  <div key={lineIndex} {...getLineProps({ line })}>
                    {line.map((token, tokenIndex) => (
                      <span key={tokenIndex} {...getTokenProps({ token })} />
                    ))}
                  </div>
                ))}
              </pre>
            )}
          </Highlight>
        ) : (
          <pre ref={preRef}>{children}</pre>
        )}
      </div>

      <Modal
        open={previewHtml !== null}
        onCancel={() => setPreviewHtml(null)}
        footer={null}
        width={980}
        title={t.htmlPreview}
        className="html-preview-modal"
        destroyOnHidden
      >
        <p className="html-preview-note">{t.htmlPreviewNote}</p>
        <iframe
          className="html-preview-frame"
          title={t.htmlFrame}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          referrerPolicy="no-referrer"
          srcDoc={previewHtml ?? ''}
        />
      </Modal>
    </>
  )
}

const MARKDOWN_COMPONENTS: Components = {
  pre({ children }) {
    return <CodeBlock>{children}</CodeBlock>
  },
  a({ node, children, href, ...rest }) {
    void node
    const { t } = useI18n()
    const onCite = useContext(CitationContext)
    const cite = /^#cite-(\d+)$/.exec(href || '')
    if (cite) {
      const index = Number(cite[1]) - 1
      return (
        <button
          type="button"
          className="answer-citation"
          aria-label={t.citeLabel(cite[1])}
          onClick={() => onCite(index)}
        >
          {cite[1]}
        </button>
      )
    }
    return (
      <a {...rest} href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    )
  },
  table({ node, children, ...rest }) {
    void node
    return (
      <div className="md-table-wrap">
        <table {...rest}>{children}</table>
      </div>
    )
  },
  input({ node, ...rest }) {
    void node
    return <input {...rest} disabled />
  }
}

/**
 * 单个 Markdown 块。块内容一旦稳定（后面出现了新的空行分块），
 * 引用不变，memo 直接命中，不再重新解析。
 */
const MarkdownBlock = memo(function MarkdownBlock({ text, live }: { text: string; live: boolean }) {
  const diagram = live ? null : mermaidSource(text)
  if (diagram) return <MermaidDiagram code={diagram} />
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      components={MARKDOWN_COMPONENTS}
    >
      {text}
    </ReactMarkdown>
  )
})

interface MarkdownStreamProps {
  content: string
  streaming?: boolean
  sources?: SearchSource[]
  citations?: SearchCitation[]
  onCite?: (index: number) => void
}

/**
 * 增量渲染的 Markdown：
 * - 按顶层块切分，已完成块 memo，只重渲染正在增长的最后一块；
 * - 全部输出为 React 元素，不用 innerHTML / dangerouslySetInnerHTML。
 */
export default function MarkdownStream({
  content,
  streaming = false,
  sources,
  citations,
  onCite
}: MarkdownStreamProps) {
  const display = useMemo(
    () => normalizeMathDelimiters(withCitationMarkers(content, citations, sources)),
    [citations, content, sources]
  )
  const blocks = useMemo(() => splitMarkdownBlocks(display), [display])

  return (
    <CitationContext.Provider value={onCite || (() => {})}>
      <div className={streaming ? 'md-body md-streaming' : 'md-body'}>
        {blocks.map((block, index) => (
          <MarkdownBlock key={index} text={block} live={streaming && index === blocks.length - 1} />
        ))}
      </div>
    </CitationContext.Provider>
  )
}
