import { paths } from '@/router/paths'

declare global {
  interface Window {
    _hmt?: unknown[][]
  }
}

function queue(command: unknown[]) {
  window._hmt = window._hmt || []
  window._hmt.push(command)
}

/** 分享链接里的 id 不上报。 */
export function analyticsPath(pathname: string) {
  if (pathname === paths.share || pathname.startsWith(`${paths.share}/`)) return paths.share
  return pathname || paths.login
}

export function trackPage(pathname: string) {
  queue(['_trackPageview', analyticsPath(pathname)])
}

export function trackLogin() {
  queue(['_trackEvent', 'auth', 'login'])
}

export function trackLogout() {
  queue(['_trackEvent', 'auth', 'logout'])
}
