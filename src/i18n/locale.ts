export type Locale = 'zh' | 'en'

const KEY = 'wise-forge-react:locale'

function readLocale(): Locale {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

let locale: Locale = readLocale()
const listeners = new Set<() => void>()

function applyLang(next: Locale) {
  document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN'
}

applyLang(locale)

export function subscribeLocale(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getLocale(): Locale {
  return locale
}

export function setLocale(next: Locale) {
  if (locale === next) return
  locale = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // 浏览器拒绝写入时，这一次切换仍然生效
  }
  applyLang(next)
  listeners.forEach((listener) => listener())
}
