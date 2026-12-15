import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom'
import { Spin } from 'antd'
import BrandMark from '@/components/BrandMark/BrandMark'
import ChatSkeleton from '@/components/chat/ChatSkeleton/ChatSkeleton'
import RequireAuth from '@/components/RequireAuth'
import { useAuthStore } from '@/store/auth'
import { useI18n } from '@/i18n/useI18n'
import { paths } from '@/router/paths'

const LoginPage = lazy(() => import('@/pages/LoginPage/LoginPage'))
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage/ResetPasswordPage'))
const ChatPage = lazy(() => import('@/pages/ChatPage/ChatPage'))
const SharePage = lazy(() => import('@/pages/SharePage/SharePage'))

/**
 * createBrowserRouter 的路由表。新增页面只改这里。
 * 子路由写在 children 里，path 相对父级（如 chat 下的 settings → /chat/settings）。
 * 登录守卫放在父级，子路由自动继承。
 */
export const router = createBrowserRouter([
  {
    element: (
      <Suspense fallback={<PageFallback />}>
        <Outlet />
      </Suspense>
    ),
    children: [
      {
        path: paths.login,
        element: <GuestOnly />,
        children: [{ index: true, element: <LoginPage /> }]
      },
      {
        path: paths.chat,
        element: <RequireAuth />,
        children: [
          {
            element: (
              <Suspense fallback={<ChatSkeleton />}>
                <Outlet />
              </Suspense>
            ),
            children: [{ index: true, element: <ChatPage /> }]
          }
        ]
      },
      { path: paths.resetPassword, element: <ResetPasswordPage /> },
      { path: `${paths.share}/:id`, element: <SharePage /> },
      { path: '*', element: <RootRedirect /> }
    ]
  }
])

function GuestOnly() {
  const token = useAuthStore((state) => state.token)
  if (token) return <Navigate to={paths.chat} replace />
  return <Outlet />
}

function RootRedirect() {
  const token = useAuthStore((state) => state.token)
  return <Navigate to={token ? paths.chat : paths.login} replace />
}

function PageFallback() {
  const { t } = useI18n()
  return (
    <div className="app-splash">
      <BrandMark size={52} />
      <Spin size="small" />
      <span>{t.loading}</span>
    </div>
  )
}
