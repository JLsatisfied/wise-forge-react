import './Composer.css'
import { forwardRef, useImperativeHandle, useRef } from 'react'
import { useI18n } from '@/i18n/useI18n'
import { Button, Input, Tooltip } from 'antd'
import type { TextAreaRef } from 'antd/es/input/TextArea'
import { ArrowUpOutlined, BulbOutlined, GlobalOutlined, PauseOutlined } from '@ant-design/icons'

const { TextArea } = Input

interface ComposerProps {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  streaming: boolean
  disabled?: boolean
  thinking: boolean
  onThinkingChange: (enabled: boolean) => void
  webSearch: boolean
  onWebSearchChange: (enabled: boolean) => void
}

export interface ComposerHandle {
  /** 聚焦输入框，并把光标放到已有内容末尾 */
  focus: () => void
}

const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  {
    value,
    onChange,
    onSend,
    onStop,
    streaming,
    disabled = false,
    thinking,
    onThinkingChange,
    webSearch,
    onWebSearchChange
  },
  ref
) {
  const { t } = useI18n()
  // 中文输入法组词期间的 Enter 不能当成发送
  const composingRef = useRef(false)
  const textAreaRef = useRef<TextAreaRef>(null)

  useImperativeHandle(ref, () => ({
    focus() {
      const area = textAreaRef.current
      area?.focus()
      const element = area?.resizableTextArea?.textArea
      if (!element) return
      const end = element.value.length
      element.setSelectionRange(end, end)
    }
  }))
  const busy = streaming
  const canSend = Boolean(value.trim()) && !busy && !disabled

  const submit = () => {
    if (!canSend) return
    onSend()
  }

  return (
    <div className="composer">
      <TextArea
        ref={textAreaRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t.composerPlaceholder}
        autoSize={{ minRows: 1, maxRows: 6 }}
        variant="borderless"
        disabled={disabled}
        className="composer-input"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey) return
          if (event.nativeEvent.isComposing || composingRef.current) return
          event.preventDefault()
          submit()
        }}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
        }}
      />

      <div className="composer-footer">
        <div className="composer-tools">
          <Tooltip title={t.webSearchTip}>
            <button
              type="button"
              className={webSearch ? 'composer-tool is-on' : 'composer-tool'}
              aria-pressed={webSearch}
              onClick={() => onWebSearchChange(!webSearch)}
              disabled={busy}
            >
              <GlobalOutlined />
              <span className="composer-tool-label">{t.webSearch}</span>
            </button>
          </Tooltip>
          <Tooltip title={t.thinkingTip}>
            <button
              type="button"
              className={thinking ? 'composer-tool is-on' : 'composer-tool'}
              aria-pressed={thinking}
              onClick={() => onThinkingChange(!thinking)}
              disabled={busy}
            >
              <BulbOutlined />
              <span className="composer-tool-label">{t.thinking}</span>
            </button>
          </Tooltip>
        </div>

        <div className="composer-right">
          <span className="composer-hint">{t.composerHint}</span>
          {streaming ? (
            <Tooltip title={t.stopGenerate}>
              <Button
                shape="circle"
                className="send-btn stop-btn"
                icon={<PauseOutlined />}
                onClick={onStop}
                aria-label={t.stopGenerate}
              />
            </Tooltip>
          ) : (
            <Tooltip title={t.send}>
              <Button
                type="primary"
                shape="circle"
                className="send-btn"
                icon={<ArrowUpOutlined />}
                onClick={submit}
                disabled={!canSend}
                aria-label={t.send}
              />
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  )
})

export default Composer
