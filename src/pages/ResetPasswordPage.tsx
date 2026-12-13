import '@/styles/auth.css'
import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Form, Input } from 'antd'
import type { Rule } from 'antd/es/form'
import { LockOutlined } from '@ant-design/icons'
import { authApi } from '@/api/auth'
import { getErrorMessage } from '@/api/http'
import BrandMark from '@/components/BrandMark'
import { paths } from '@/router/paths'
import { passwordRule, scorePassword } from '@/utils/password'

interface ResetFormValues {
  password: string
  confirmPassword: string
}

const confirmRule: Rule = ({ getFieldValue }) => ({
  validator(_, value: string) {
    if (!value) return Promise.reject(new Error('请再次输入密码'))
    if (getFieldValue('password') === value) return Promise.resolve()
    return Promise.reject(new Error('两次输入的密码不一致'))
  }
})

export default function ResetPasswordPage() {
  const { message: toast } = App.useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [form] = Form.useForm<ResetFormValues>()
  const passwordValue = Form.useWatch('password', form)
  const strength = useMemo(() => scorePassword(passwordValue || ''), [passwordValue])

  const handleFinish = async (values: ResetFormValues) => {
    try {
      const { data } = await authApi.confirmReset({ token, password: values.password })
      if (data.code !== 0) {
        toast.error(data.msg || '链接已失效，请重新申请重置')
        return
      }
      toast.success(data.msg || '密码已更新，请使用新密码登录')
      navigate(paths.login, { replace: true })
    } catch (error) {
      toast.error(getErrorMessage(error, '密码更新失败，请稍后重试'))
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-visual">
        <div className="auth-visual-glow" />
        <div className="auth-visual-brand">
          <BrandMark size={44} />
          <span>未来智匠 · Wise Forge</span>
        </div>
        <div className="auth-visual-copy">
          <h1>
            设置一个
            <br />
            新的密码
          </h1>
          <p>链接 30 分钟内有效。设置完成之前，原来的密码仍然可以登录。</p>
        </div>
      </aside>
      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <BrandMark size={36} />
            <span>未来智匠 Wise Forge</span>
          </div>
          <header className="auth-head">
            <h2>设置新密码</h2>
            <p>{token ? '请输入并确认你的新密码' : '这个重置链接不完整'}</p>
          </header>
          {token ? (
            <Form
              form={form}
              layout="vertical"
              size="large"
              requiredMark={false}
              onFinish={handleFinish}
            >
              <Form.Item name="password" rules={[passwordRule]}>
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder="新密码（至少 8 位）"
                  autoComplete="new-password"
                />
              </Form.Item>
              {passwordValue && (
                <div className="pwd-strength">
                  <div className="pwd-bars">
                    {[1, 2, 3, 4, 5].map((index) => (
                      <i
                        key={index}
                        className={index <= strength.score ? 'is-on' : ''}
                        style={index <= strength.score ? { background: strength.color } : undefined}
                      />
                    ))}
                  </div>
                  <span style={{ color: strength.color }}>{strength.label}</span>
                </div>
              )}
              <Form.Item name="confirmPassword" rules={[confirmRule]} dependencies={['password']}>
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder="确认新密码"
                  autoComplete="new-password"
                />
              </Form.Item>
              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large">
                  确认新密码
                </Button>
              </Form.Item>
            </Form>
          ) : (
            <Button type="primary" block size="large" onClick={() => navigate(paths.login)}>
              返回登录
            </Button>
          )}
        </div>
      </main>
    </div>
  )
}
