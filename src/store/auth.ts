import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AuthUser } from '@/types'

interface SignInPayload {
  token: string
  expiresAt: number
  refreshToken?: string | null
  freeLogin: boolean
}

interface RefreshedPayload {
  token: string
  expiresAt: number
  refreshToken?: string | null
}

interface AuthState {
  token: string | null
  /** access token 过期时间（epoch ms），0 表示未知 */
  expiresAt: number
  /** 默认由后端放在 HttpOnly Cookie 中；仅跨站部署且后端开启 body 回传时才有值 */
  refreshToken: string | null
  freeLogin: boolean
  user: AuthUser | null
  signIn: (payload: SignInPayload) => void
  applyRefreshed: (payload: RefreshedPayload) => void
  setUser: (user: AuthUser | null) => void
  clearSession: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      expiresAt: 0,
      refreshToken: null,
      freeLogin: false,
      user: null,
      signIn: ({ token, expiresAt, refreshToken, freeLogin }) =>
        set({ token, expiresAt, refreshToken: refreshToken ?? null, freeLogin, user: null }),
      applyRefreshed: ({ token, expiresAt, refreshToken }) =>
        set((state) => ({
          token,
          expiresAt,
          refreshToken: refreshToken ?? state.refreshToken
        })),
      setUser: (user) => set({ user }),
      clearSession: () =>
        set({ token: null, expiresAt: 0, refreshToken: null, freeLogin: false, user: null })
    }),
    {
      name: 'wise-forge-react-auth',
      // 用户信息（头像可能是较大的 base64）不落盘，进入页面时通过 /getUser 重新获取
      partialize: (state) => ({
        token: state.token,
        expiresAt: state.expiresAt,
        refreshToken: state.refreshToken,
        freeLogin: state.freeLogin
      })
    }
  )
)
