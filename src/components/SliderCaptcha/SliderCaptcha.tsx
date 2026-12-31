import './SliderCaptcha.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { ReloadOutlined } from '@ant-design/icons'
import { authApi } from '@/api/auth'
import { getErrorMessage } from '@/api/http'
import { useI18n } from '@/i18n/useI18n'

interface SliderCaptchaProps {
  resetKey: number
  onVerified: () => void
  onReset?: () => void
}

interface Challenge {
  bg: string
  piece: string
  y: number
  width: number
  height: number
  pieceWidth: number
  pieceHeight: number
}

type SliderStatus = 'loading' | 'ready' | 'checking' | 'passed' | 'failed'

const REFRESH_GAP_MS = 800

function svgSrc(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export default function SliderCaptcha({ resetKey, onVerified, onReset }: SliderCaptchaProps) {
  const { t } = useI18n()
  const boardRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef({ active: false, startX: 0, origin: 0, latest: 0, startedAt: 0 })
  const dragHandlers = useRef({ moveTo: (_clientX: number) => {}, endDrag: () => {} })
  const loadSeq = useRef(0)
  const loadingRef = useRef(false)
  const lastManualAt = useRef(0)
  const challengeRef = useRef<Challenge | null>(null)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [status, setStatus] = useState<SliderStatus>('loading')
  const [offset, setOffset] = useState(0)
  const [boardWidth, setBoardWidth] = useState(0)
  const [hint, setHint] = useState('')

  const scale = challenge && boardWidth ? boardWidth / challenge.width : 1
  const maxOffset = challenge ? challenge.width - challenge.pieceWidth : 0

  const loadChallenge = useCallback(async (source: 'auto' | 'manual' = 'auto') => {
    if (source === 'manual') {
      if (loadingRef.current) return
      const now = Date.now()
      if (now - lastManualAt.current < REFRESH_GAP_MS) return
      lastManualAt.current = now
    }
    loadingRef.current = true
    const seq = ++loadSeq.current
    const keepCurrent = source === 'manual' && Boolean(challengeRef.current)
    setStatus('loading')
    setOffset(0)
    if (!keepCurrent) setHint('')
    onReset?.()
    try {
      const { data } = await authApi.getSliderCaptcha()
      if (seq !== loadSeq.current) return
      if (data.code !== 0 || !data.bg || !data.piece) {
        if (keepCurrent && challengeRef.current) {
          setStatus('ready')
          setHint(data.msg || t.sliderTooOften)
          return
        }
        challengeRef.current = null
        setChallenge(null)
        setStatus('failed')
        setHint(data.msg || t.sliderFailed)
        return
      }
      const next = {
        bg: data.bg,
        piece: data.piece,
        y: data.y,
        width: data.width,
        height: data.height,
        pieceWidth: data.pieceWidth,
        pieceHeight: data.pieceHeight
      }
      challengeRef.current = next
      setChallenge(next)
      setStatus('ready')
      setHint('')
    } catch (error) {
      if (seq !== loadSeq.current) return
      if (keepCurrent && challengeRef.current) {
        setStatus('ready')
        setHint(getErrorMessage(error, t.sliderTooOften))
        return
      }
      challengeRef.current = null
      setChallenge(null)
      setStatus('failed')
      setHint(getErrorMessage(error, t.sliderFailed))
    } finally {
      if (seq === loadSeq.current) loadingRef.current = false
    }
  }, [onReset, t.sliderFailed, t.sliderTooOften])

  useEffect(() => {
    void loadChallenge()
  }, [loadChallenge, resetKey])

  useEffect(() => {
    const board = boardRef.current
    if (!board) return
    const update = () => setBoardWidth(board.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(board)
    return () => observer.disconnect()
  }, [challenge])

  const finishDrag = async (nextOffset: number) => {
    if (!challenge || status !== 'ready') return
    const duration = Date.now() - dragRef.current.startedAt
    setStatus('checking')
    try {
      const { data } = await authApi.verifySliderCaptcha({ x: nextOffset, duration })
      if (data.code !== 0) {
        setStatus('failed')
        setHint(data.msg || t.sliderRetry)
        window.setTimeout(() => {
          void loadChallenge()
        }, 700)
        return
      }
      setStatus('passed')
      setHint(t.sliderPassed)
      onVerified()
    } catch (error) {
      setStatus('failed')
      setHint(getErrorMessage(error, t.sliderRetry))
      window.setTimeout(() => {
        void loadChallenge()
      }, 700)
    }
  }

  const moveTo = (clientX: number) => {
    if (!dragRef.current.active || !challenge) return
    const delta = (clientX - dragRef.current.startX) / scale
    const next = Math.min(maxOffset, Math.max(0, dragRef.current.origin + delta))
    dragRef.current.latest = next
    setOffset(next)
  }

  const endDrag = () => {
    if (!dragRef.current.active) return
    dragRef.current.active = false
    const next = dragRef.current.latest
    if (next < 12) {
      setOffset(0)
      return
    }
    void finishDrag(next)
  }

  dragHandlers.current.moveTo = moveTo
  dragHandlers.current.endDrag = endDrag

  useEffect(() => {
    const onMove = (event: globalThis.PointerEvent) => dragHandlers.current.moveTo(event.clientX)
    const onUp = () => dragHandlers.current.endDrag()
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (status !== 'ready' || !challenge) return
    event.preventDefault()
    dragRef.current = {
      active: true,
      startX: event.clientX,
      origin: offset,
      latest: offset,
      startedAt: Date.now()
    }
  }

  const pieceLeft = offset * scale
  const pieceTop = challenge ? challenge.y * scale : 0
  const pieceW = challenge ? challenge.pieceWidth * scale : 0
  const pieceH = challenge ? challenge.pieceHeight * scale : 0
  const handleMax = Math.max(0, boardWidth - 40)
  const handleX = maxOffset ? (offset / maxOffset) * handleMax : 0
  const trackHint =
    status === 'passed' ? t.sliderPassed : status === 'checking' ? t.sliderChecking : t.sliderHint

  return (
    <div className={`slider-captcha is-${status}`}>
      <div className="slider-captcha-board" ref={boardRef}>
        {challenge ? (
          <>
            <img className="slider-captcha-bg" src={svgSrc(challenge.bg)} alt="" draggable={false} />
            <img
              className="slider-captcha-piece"
              src={svgSrc(challenge.piece)}
              alt=""
              draggable={false}
              style={{
                width: pieceW,
                height: pieceH,
                transform: `translate(${pieceLeft}px, ${pieceTop}px)`
              }}
              onPointerDown={onPointerDown}
            />
          </>
        ) : (
          <div className="slider-captcha-placeholder">{status === 'loading' ? t.loading : t.sliderFailed}</div>
        )}
        <button
          type="button"
          className="slider-captcha-refresh"
          onClick={() => void loadChallenge('manual')}
          disabled={status === 'loading' || status === 'checking' || status === 'passed'}
          aria-label={t.sliderRefresh}
        >
          <ReloadOutlined />
        </button>
      </div>

      <div className="slider-captcha-track">
        <div className="slider-captcha-fill" style={{ width: handleX + 20 }} />
        <span className="slider-captcha-track-text">{hint || trackHint}</span>
        <button
          type="button"
          className="slider-captcha-handle"
          style={{ transform: `translateX(${handleX}px)` }}
          aria-label={t.sliderHint}
          disabled={status !== 'ready'}
          onPointerDown={onPointerDown}
        >
          {status === 'passed' ? '✓' : '›'}
        </button>
      </div>
    </div>
  )
}
