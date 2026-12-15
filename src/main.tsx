import '@ant-design/v5-patch-for-react-19'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { router } from '@/router'
import { analyticsPath, trackPage } from '@/utils/analytics'
import './style/base.css'

let currentPath = analyticsPath(window.location.pathname)
router.subscribe((state) => {
  const path = analyticsPath(state.location.pathname)
  if (path === currentPath) return
  currentPath = path
  trackPage(path)
})

const container = document.getElementById('root')
if (!container) throw new Error('找不到 #root 挂载节点')

createRoot(container).render(
    <StrictMode>
        <App />
    </StrictMode>
)
