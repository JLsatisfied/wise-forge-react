import axios from 'axios'
import type { AxiosError, InternalAxiosRequestConfig } from 'axios'
import { strings } from '@/i18n/copy'
import { useAuthStore } from '@/store/auth'
import type { SessionPayload } from '@/types'

export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) || '/aicg/'

/** 这些接口直接用当前 token，不触发静默刷新，避免递归和多余的刷新请求 */
const AUTH_PATHS = [
  '/login',
  '/refresh',
  '/register',
  '/captcha',
  '/getSliderCaptcha',
  '/verifySliderCaptcha',
  '/publicKey',
  '/resetPassword',
  '/confirmReset',
  '/changePassword',
  '/logout'
]

/** access token 剩余有效期不足该值时提前刷新 */
const REFRESH_AHEAD_MS = 60 * 1000

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean }

/** 同一时刻只允许一个刷新请求（单飞），并发请求复用同一个 Promise */
let refreshing: Promise<string | null> | null = null

export const http = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  // 验证码依赖 session cookie，refresh token 也走 HttpOnly Cookie
  withCredentials: true
})

export function isAuthPath(url?: string): boolean {
  if (!url) return false
  return AUTH_PATHS.some((path) => url.includes(path))
}

/** 用 refresh token 换新的 access token；失败返回 null，由调用方决定是否登出 */
export function refreshAccessToken(): Promise<string | null> {
  const state = useAuthStore.getState()
  if (!state.token) return Promise.resolve(null)
  if (refreshing) return refreshing

  // 刷新专用请求不能用 http 实例，否则 /refresh 自身失败时会再次进入拦截器造成递归
  refreshing = axios
    .post<SessionPayload>(
      `${API_BASE}refresh`,
      state.refreshToken ? { refreshToken: state.refreshToken } : {},
      { withCredentials: true, timeout: 15000 }
    )
    .then(({ data }) => {
      if (data?.code !== 0 || !data.token) return null
      // 刷新期间用户可能已退出或重新登录，这时不能把旧会话写回去
      if (useAuthStore.getState().token !== state.token) return null
      useAuthStore.getState().applyRefreshed({
        token: data.token,
        expiresAt: data.expiresAt,
        refreshToken: data.refreshToken
      })
      return data.token
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null
    })

  return refreshing
}

/**
 * 取一个可用的 access token：
 * - 没有过期信息时直接返回，交给 401 兜底；
 * - 临近过期时先静默刷新；
 * - 刷新失败时返回旧 token，让后续 401 走登出流程。
 */
export async function ensureValidToken(): Promise<string | null> {
  const { token, expiresAt } = useAuthStore.getState()
  if (!token) return null
  if (!expiresAt || expiresAt - Date.now() > REFRESH_AHEAD_MS) return token
  const next = await refreshAccessToken()
  return next || token
}

http.interceptors.request.use(async (config) => {
  const skipRefresh = isAuthPath(config.url)
  const token = skipRefresh ? useAuthStore.getState().token : await ensureValidToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined
    if (error.response?.status === 401 && config) {
      const sentAuth = config.headers?.Authorization
      const current = useAuthStore.getState().token
      const isCurrentToken = !!current && sentAuth === `Bearer ${current}`

      // 当前 token 失效：先用 refresh token 静默换新，再把原请求重放一次
      if (isCurrentToken && !isAuthPath(config.url) && !config._retry) {
        const next = await refreshAccessToken()
        if (next) {
          config._retry = true
          config.headers.Authorization = `Bearer ${next}`
          return http.request(config)
        }
      }

      // 刷新也失败（refresh 过期 / 被撤销）才清登录态
      if (isCurrentToken) {
        useAuthStore.getState().clearSession()
      }
    }
    return Promise.reject(error)
  }
)

/** 从 axios / fetch 异常里提取可展示的提示。未传 fallback 时跟随当前界面语言 */
export function getErrorMessage(error: unknown, fallback = strings().network): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { msg?: string } | undefined
    if (data?.msg) return data.msg
    if (error.code === 'ECONNABORTED') return strings().timeout
    if (error.response?.status === 401) return strings().sessionExpired
    if (error.response?.status && error.response.status >= 500) {
      return strings().serviceDown
    }
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}
