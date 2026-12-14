import { useSyncExternalStore } from 'react'
import { strings, type Copy } from './copy'
import { getLocale, setLocale, subscribeLocale, type Locale } from './locale'

export function useI18n(): { locale: Locale; setLocale: (next: Locale) => void; t: Copy } {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, () => 'zh' as const)
  return { locale, setLocale, t: strings() }
}
