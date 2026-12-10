import type { Rule } from 'antd/es/form'

export function scorePassword(password: string) {
  let score = 0
  if (password.length >= 8) score++
  if (/[a-z]/.test(password)) score++
  if (/[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^a-zA-Z0-9]/.test(password)) score++
  const levels = [
    { label: '', color: '#dc2626' },
    { label: '太弱', color: '#dc2626' },
    { label: '较弱', color: '#f59e0b' },
    { label: '一般', color: '#4f6ef7' },
    { label: '较强', color: '#2563eb' },
    { label: '很强', color: '#16a34a' }
  ]
  return { score, ...levels[Math.min(score, 5)] }
}

export const passwordRule: Rule = {
  validator: (_, value: string) => {
    if (!value) return Promise.reject(new Error('请输入密码'))
    if (/[一-龥]/.test(value)) {
      return Promise.reject(new Error('密码不能使用中文'))
    }
    if (scorePassword(value).score < 3) {
      return Promise.reject(
        new Error('密码强度不足：至少 8 位，并包含大小写字母、数字或特殊字符中的两种以上')
      )
    }
    return Promise.resolve()
  }
}
