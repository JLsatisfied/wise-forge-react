import { http } from './http'
import type { AuthUser, SessionPayload } from '@/types'

interface SimpleResult {
  code: number
  msg: string
}

export interface PublicKeyResult {
  code: number
  msg: string
  key: string
}

export interface CaptchaResult {
  code: number
  msg: string
  imgData: string
}

export interface SliderCaptchaResult {
  code: number
  msg?: string
  bg: string
  piece: string
  y: number
  width: number
  height: number
  pieceWidth: number
  pieceHeight: number
}

export interface SliderVerifyBody {
  x: number
  duration: number
}

export interface UserResult {
  code: number
  msg: string
  users: AuthUser
}

export interface LoginBody {
  user: string
  password: string
  freeLogin: boolean
}

export interface RegisterBody {
  name: string
  user: string
  email: string
  password: string
  img_url: string
  captcha: string
}

export interface ChangePasswordBody {
  user: string
  password: string
  newPassword: string
}

export interface UpdateUserBody {
  nickname: string
  img_url: string
}

export interface ResetPasswordBody {
  user: string
  email: string
  captcha: string
}

export interface ConfirmResetBody {
  token: string
  password: string
}

export const authApi = {
  publicKey() {
    return http.get<PublicKeyResult>('/publicKey')
  },
  captcha() {
    return http.get<CaptchaResult>(`/captcha?t=${Date.now()}`)
  },
  getSliderCaptcha() {
    return http.get<SliderCaptchaResult>(`/getSliderCaptcha?t=${Date.now()}`)
  },
  verifySliderCaptcha(body: SliderVerifyBody) {
    return http.post<SimpleResult>('/verifySliderCaptcha', body)
  },
  login(body: LoginBody) {
    return http.post<SessionPayload>('/login', body)
  },
  register(body: RegisterBody) {
    return http.post<SimpleResult>('/register', body)
  },
  changePassword(body: ChangePasswordBody) {
    return http.post<SimpleResult>('/changePassword', body)
  },
  resetPassword(body: ResetPasswordBody) {
    return http.post<SimpleResult>('/resetPassword', body)
  },
  confirmReset(body: ConfirmResetBody) {
    return http.post<SimpleResult>('/confirmReset', body)
  },
  getUser() {
    return http.get<UserResult>('/getUser')
  },
  updateUser(body: UpdateUserBody) {
    return http.post<SimpleResult>('/updateUser', body)
  },
  logout(refreshToken?: string | null) {
    return http.post<SimpleResult>('/logout', refreshToken ? { refreshToken } : {})
  }
}
