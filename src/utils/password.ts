import type { Rule } from 'antd/es/form'
import { strings } from '@/i18n/copy'

export function scorePassword(password: string) {
  let score = 0
  if (password.length >= 8) score++
  if (/[a-z]/.test(password)) score++
  if (/[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^a-zA-Z0-9]/.test(password)) score++
  const copy = strings()
  const levels = [
    { label: '', color: '#dc2626' },
    { label: copy.strengthWeak, color: '#dc2626' },
    { label: copy.strengthLow, color: '#f59e0b' },
    { label: copy.strengthFair, color: '#4f6ef7' },
    { label: copy.strengthGood, color: '#2563eb' },
    { label: copy.strengthStrong, color: '#16a34a' }
  ]
  return { score, ...levels[Math.min(score, 5)] }
}

export const passwordRule: Rule = {
  validator: (_, value: string) => {
    const copy = strings()
    if (!value) return Promise.reject(new Error(copy.enterPassword))
    if (/[一-龥]/.test(value)) {
      return Promise.reject(new Error(copy.passwordNoChinese))
    }
    if (scorePassword(value).score < 3) {
      return Promise.reject(new Error(copy.passwordWeak))
    }
    return Promise.resolve()
  }
}
