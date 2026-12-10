import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { paths } from '@/router/paths'
import { Spin } from 'antd'
import { authApi } from '@/api/auth'
import { useAuthStore } from '@/store/auth'
import BrandMark from '@/components/BrandMark'

interface RequireAuthProps {
  children?: ReactNode
}

/**
 * 登录守卫：有 token 才允许进入对话页。
 * 进入时拉取一次用户信息，同时让拦截器顺带完成过期 token 的静默刷新。
 */
export default function RequireAuth({ children }: RequireAuthProps) {
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const [loading, setLoading] = useState(Boolean(token))
  const hasToken = Boolean(token)

  useEffect(() => {
    if (!hasToken) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    authApi
      .getUser()
      .then(({ data }) => {
        if (!cancelled && data.code === 0 && data.users) {
          useAuthStore.getState().setUser(data.users)
        }
      })
      .catch(() => {
        // 401 已由拦截器处理；网络异常时保留本地缓存的用户信息
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [hasToken])

  if (!token) return <Navigate to={paths.login} replace />

  if (loading && !user) {
    return (
      <div className="app-splash">
        <BrandMark size={56} />
        <Spin size="small" />
        <span>正在进入工作台…</span>
      </div>
    )
  }

  return children ?? <Outlet />
}
