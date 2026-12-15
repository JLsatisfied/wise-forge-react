import './LanguageSwitch.css'
import { useI18n } from '@/i18n/useI18n'
import type { Locale } from '@/i18n/locale'

export default function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n()

  const choose = (next: Locale) => {
    if (next !== locale) setLocale(next)
  }

  return (
    <div className="lang-switch" role="group" aria-label={t.language}>
      <button type="button" className={locale === 'zh' ? 'is-on' : ''} aria-pressed={locale === 'zh'} onClick={() => choose('zh')}>
        中
      </button>
      <button type="button" className={locale === 'en' ? 'is-on' : ''} aria-pressed={locale === 'en'} onClick={() => choose('en')}>
        EN
      </button>
    </div>
  )
}
