export type ThemeMode = 'light' | 'dark'

const KEY = 'wise-forge-react:theme'

function readTheme(): ThemeMode {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

let mode: ThemeMode = readTheme()
/** 只有对话页挂载时才把主题画到页面上，登录页保持白天 */
let active = false
const listeners = new Set<() => void>()

function syncDom() {
  if (active && mode === 'dark') document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
}

function emit() {
  listeners.forEach((listener) => listener())
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 对话页当前实际呈现的主题。离开对话页时回到白天 */
export function getThemeSnapshot(): ThemeMode {
  return active && mode === 'dark' ? 'dark' : 'light'
}

export function getStoredTheme(): ThemeMode {
  return mode
}

export function setThemeActive(next: boolean) {
  if (active === next) return
  active = next
  syncDom()
  emit()
}

export function setTheme(next: ThemeMode) {
  mode = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // 浏览器拒绝写入时，当前这次切换仍然生效
  }
  syncDom()
  emit()
}
