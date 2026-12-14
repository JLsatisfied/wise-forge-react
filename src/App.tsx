import { App as AntdApp, ConfigProvider, theme as antdTheme } from 'antd'
import type { ThemeConfig } from 'antd'
import { useSyncExternalStore } from 'react'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import { getLocale, subscribeLocale } from '@/i18n/locale'
import { RouterProvider } from 'react-router-dom'
import { router } from '@/router'
import { getThemeSnapshot, subscribeTheme } from '@/utils/theme'

const THEME: ThemeConfig = {
  token: {
    colorPrimary: '#4f6ef7',
    colorInfo: '#4f6ef7',
    colorLink: '#4f6ef7',
    borderRadius: 10,
    colorText: '#1f2333',
    colorTextSecondary: '#5b6072',
    colorTextTertiary: '#6e7588',
    colorTextQuaternary: '#6e7588',
    colorBorder: '#e6e8f0',
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
    controlHeight: 38
  },
  components: {
    Button: { fontWeight: 500 },
    Tabs: { itemSelectedColor: '#4f6ef7', inkBarColor: '#4f6ef7' }
  }
}

const DARK_THEME: ThemeConfig = {
  ...THEME,
  algorithm: antdTheme.darkAlgorithm,
  token: {
    ...THEME.token,
    colorPrimary: '#8ea2ff',
    colorInfo: '#8ea2ff',
    colorLink: '#8ea2ff',
    colorBgBase: '#10131b',
    colorText: '#e7e9f2',
    colorTextSecondary: '#c2c7d6',
    colorTextTertiary: '#9198ad',
    colorTextQuaternary: '#9198ad',
    colorBorder: '#2c3348'
  }
}

export default function App() {
  const themeMode = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'light' as const)
  const locale = useSyncExternalStore(subscribeLocale, getLocale, () => 'zh' as const)
  return (
    <ConfigProvider locale={locale === 'en' ? enUS : zhCN} theme={themeMode === 'dark' ? DARK_THEME : THEME}>
      <AntdApp>
        <RouterProvider router={router} />
      </AntdApp>
    </ConfigProvider>
  )
}
