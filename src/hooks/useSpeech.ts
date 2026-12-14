import { useCallback, useEffect, useRef, useState } from 'react'
import { App } from 'antd'
import { API_BASE, ensureValidToken, refreshAccessToken } from '@/api/http'
import { strings } from '@/i18n/copy'
import { useAuthStore } from '@/store/auth'
import { markdownToPlainText, splitSpeechText } from '@/utils/text'

// 上游语音合成返回 24kHz / 16bit / 单声道 PCM，并且边生成边下发。
// 这里按分片解码、排期播放，实现「边接收边播放」
const SAMPLE_RATE = 24000
const BYTES_PER_SAMPLE = 2
// 后端单次上限 10000 字符，留出余量
const MAX_CHUNK_LENGTH = 9000
// 先攒约 0.25 秒音频再开始排期，避免开头数据太少导致断音
const START_BUFFER_BYTES = SAMPLE_RATE * BYTES_PER_SAMPLE * 0.25
// 重复朗读复用缓存，避免反复消耗上游额度
const MAX_CACHE_BYTES = 24 * 1024 * 1024
const MAX_CACHE_PIECE_BYTES = 30 * 1024 * 1024
const EMPTY_BYTES = new Uint8Array(0)

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext }

async function requestTts(
  text: string,
  signal: AbortSignal,
  retried = false
): Promise<Response> {
  const token = await ensureValidToken()
  if (!token) throw new Error(strings().speakLogin)

  const response = await fetch(`${API_BASE}tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ text, format: 'pcm' }),
    signal
  })

  if (response.status === 401 && !retried) {
    const next = await refreshAccessToken()
    if (next) return requestTts(text, signal, true)
    useAuthStore.getState().clearSession()
    throw new Error(strings().sessionExpired)
  }

  if (!response.ok) {
    let message = strings().speakFailed
    try {
      const data = (await response.json()) as { msg?: string }
      if (data?.msg) message = data.msg
    } catch {
      // 非 JSON 错误体，使用默认提示
    }
    throw new Error(message)
  }

  return response
}

export function useSpeech() {
  const { message: toast } = App.useApp()
  const [speakingId, setSpeakingId] = useState<string | null>(null)

  const speakingIdRef = useRef<string | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const sourcesRef = useRef<AudioBufferSourceNode[]>([])
  const timerRef = useRef<number | null>(null)
  const sessionRef = useRef(0)
  const cacheRef = useRef(new Map<string, Uint8Array>())
  const cachedBytesRef = useRef(0)

  const setSpeaking = (id: string | null) => {
    speakingIdRef.current = id
    setSpeakingId(id)
  }

  const stopSources = useCallback(() => {
    for (const source of sourcesRef.current) {
      try {
        source.stop()
      } catch {
        // 已结束的节点 stop 会抛错，忽略
      }
      try {
        source.disconnect()
      } catch {
        // 忽略重复断开
      }
    }
    sourcesRef.current = []
  }, [])

  const stop = useCallback(() => {
    sessionRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    stopSources()
    setSpeaking(null)
  }, [stopSources])

  const ensureContext = (): AudioContext | null => {
    if (!audioContextRef.current) {
      const AudioCtor =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext
      if (!AudioCtor) return null
      audioContextRef.current = new AudioCtor()
    }
    const context = audioContextRef.current
    // 浏览器要求用户手势后才能出声，点击朗读时恢复上下文
    if (context.state === 'suspended') void context.resume()
    return context
  }

  /** PCM（16bit 小端）→ AudioBuffer，接到上一个节点的结束时间后面，保证连续播放 */
  const schedulePcm = (
    context: AudioContext,
    pcm: Uint8Array,
    state: { nextStartAt: number }
  ) => {
    const sampleCount = Math.floor(pcm.length / BYTES_PER_SAMPLE)
    if (!sampleCount) return

    const buffer = context.createBuffer(1, sampleCount, SAMPLE_RATE)
    const channel = buffer.getChannelData(0)
    const view = new DataView(pcm.buffer, pcm.byteOffset, sampleCount * BYTES_PER_SAMPLE)
    for (let index = 0; index < sampleCount; index += 1) {
      channel[index] = view.getInt16(index * BYTES_PER_SAMPLE, true) / 32768
    }

    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    const startAt = Math.max(context.currentTime + 0.1, state.nextStartAt)
    source.start(startAt)
    state.nextStartAt = startAt + buffer.duration
    sourcesRef.current.push(source)
    source.onended = () => {
      try {
        source.disconnect()
      } catch {
        // 忽略
      }
      const index = sourcesRef.current.indexOf(source)
      if (index >= 0) sourcesRef.current.splice(index, 1)
    }
  }

  const cachePcm = (text: string, pcm: Uint8Array) => {
    if (!pcm.length || pcm.length > MAX_CACHE_PIECE_BYTES || cacheRef.current.has(text)) return
    cacheRef.current.set(text, pcm)
    cachedBytesRef.current += pcm.length
    while (cachedBytesRef.current > MAX_CACHE_BYTES && cacheRef.current.size > 1) {
      const oldestKey = cacheRef.current.keys().next().value
      if (oldestKey === undefined) break
      const oldest = cacheRef.current.get(oldestKey)
      cacheRef.current.delete(oldestKey)
      cachedBytesRef.current -= oldest ? oldest.length : 0
    }
  }

  /** 流式读取一段文本的 PCM，边收边排期 */
  const streamPiece = async (
    context: AudioContext,
    piece: string,
    state: { nextStartAt: number },
    signal: AbortSignal
  ) => {
    const response = await requestTts(piece, signal)
    const reader = response.body?.getReader()
    if (!reader) throw new Error(strings().speakStreamUnsupported)

    const collected: Uint8Array[] = []
    // 网络分片可能把 16bit 样本切断，保留奇数字节与下一片拼接
    let carry = EMPTY_BYTES
    let pending = EMPTY_BYTES

    const flush = (whole: Uint8Array) => {
      if (!whole.length) return
      if (!pending.length) {
        if (whole.length >= START_BUFFER_BYTES) {
          schedulePcm(context, whole, state)
        } else {
          pending = whole.slice()
        }
        return
      }
      const merged = new Uint8Array(pending.length + whole.length)
      merged.set(pending)
      merged.set(whole, pending.length)
      if (merged.length >= START_BUFFER_BYTES) {
        schedulePcm(context, merged, state)
        pending = EMPTY_BYTES
      } else {
        pending = merged
      }
    }

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || !value.length) continue
      collected.push(value)

      let bytes = value
      if (carry.length) {
        const joined = new Uint8Array(carry.length + bytes.length)
        joined.set(carry)
        joined.set(bytes, carry.length)
        bytes = joined
        carry = EMPTY_BYTES
      }
      const usable = bytes.length - (bytes.length % BYTES_PER_SAMPLE)
      if (usable < bytes.length) carry = bytes.slice(usable)
      flush(bytes.subarray(0, usable))
    }

    // 收尾：把不足一个缓冲阈值的尾部样本也排上
    if (pending.length) {
      schedulePcm(context, pending, state)
      pending = EMPTY_BYTES
    }

    if (collected.length) {
      const total = collected.reduce((sum, chunk) => sum + chunk.length, 0)
      const pcm = new Uint8Array(total)
      let offset = 0
      for (const chunk of collected) {
        pcm.set(chunk, offset)
        offset += chunk.length
      }
      cachePcm(piece, pcm)
    }
  }

  const speak = useCallback(
    (messageId: string, markdown: string) => {
      // 再次点击同一条消息视为停止
      if (speakingIdRef.current === messageId) {
        stop()
        return
      }
      stop()

      const text = markdownToPlainText(markdown)
      if (!text) return
      const pieces = splitSpeechText(text, MAX_CHUNK_LENGTH)
      if (!pieces.length) return

      const context = ensureContext()
      if (!context) {
        toast.error(strings().speakUnsupported)
        return
      }

      const currentSession = sessionRef.current
      const controller = new AbortController()
      controllerRef.current = controller
      const state = { nextStartAt: context.currentTime + 0.1 }
      setSpeaking(messageId)

      const run = async () => {
        for (const piece of pieces) {
          if (currentSession !== sessionRef.current) return
          const cached = cacheRef.current.get(piece)
          if (cached) {
            schedulePcm(context, cached, state)
            continue
          }
          await streamPiece(context, piece, state, controller.signal)
        }
        if (currentSession !== sessionRef.current) return
        // 所有音频已排期，等最后一段播完再复位按钮状态
        const remaining = Math.max(0, (state.nextStartAt - context.currentTime) * 1000)
        timerRef.current = window.setTimeout(() => {
          if (currentSession !== sessionRef.current) return
          timerRef.current = null
          stopSources()
          controllerRef.current = null
          setSpeaking(null)
        }, remaining + 150)
      }

      void run().catch((error: unknown) => {
        if (currentSession !== sessionRef.current || controller.signal.aborted) return
        stop()
        toast.error(error instanceof Error ? error.message : strings().speakPlayFailed)
      })
    },
    // schedulePcm / streamPiece 只依赖 ref，stop 与 toast 稳定
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stop, stopSources, toast]
  )

  useEffect(() => {
    return () => {
      sessionRef.current += 1
      controllerRef.current?.abort()
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      stopSources()
      audioContextRef.current?.close().catch(() => {})
      audioContextRef.current = null
    }
  }, [stopSources])

  return { speakingId, speak, stop }
}
