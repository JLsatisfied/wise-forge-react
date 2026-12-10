import { App as AntdApp, ConfigProvider } from 'antd'
import type { ThemeConfig } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { RouterProvider } from 'react-router-dom'
import { router } from '@/router'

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

export default function App() {
  return (
    <ConfigProvider locale={zhCN} theme={THEME}>
      <AntdApp>
        <RouterProvider router={router} />
      </AntdApp>
    </ConfigProvider>
  )
}
