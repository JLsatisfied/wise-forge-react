import '../LoginPage/LoginPage.css'
import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Form, Input } from 'antd'
import type { Rule } from 'antd/es/form'
import { LockOutlined } from '@ant-design/icons'
import { authApi } from '@/api/auth'
import { getErrorMessage } from '@/api/http'
import AuthScene from '@/components/AuthScene/AuthScene'
import BrandMark from '@/components/BrandMark/BrandMark'
import LanguageSwitch from '@/components/LanguageSwitch/LanguageSwitch'
import { strings } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import { paths } from '@/router/paths'
import { passwordRule, scorePassword } from '@/utils/password'

interface ResetFormValues {
  password: string
  confirmPassword: string
}

const confirmRule: Rule = ({ getFieldValue }) => ({
  validator(_, value: string) {
    const copy = strings()
    if (!value) return Promise.reject(new Error(copy.enterPasswordAgain))
    if (getFieldValue('password') === value) return Promise.resolve()
    return Promise.reject(new Error(copy.passwordMismatch))
  }
})

export default function ResetPasswordPage() {
  const { locale, t } = useI18n()
  const { message: toast } = App.useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [form] = Form.useForm<ResetFormValues>()
  const passwordValue = Form.useWatch('password', form)
  const strength = useMemo(() => scorePassword(passwordValue || ''), [passwordValue, locale])

  const handleFinish = async (values: ResetFormValues) => {
    try {
      const { data } = await authApi.confirmReset({ token, password: values.password })
      if (data.code !== 0) {
        toast.error(data.msg || t.resetLinkExpired)
        return
      }
      toast.success(data.msg || t.passwordUpdated)
      navigate(paths.login, { replace: true })
    } catch (error) {
      toast.error(getErrorMessage(error, t.passwordUpdateFailed))
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-visual">
        <div className="auth-visual-glow" />
        <div className="auth-visual-brand">
          <BrandMark size={44} />
          <span>{t.brandFull}</span>
        </div>
        <AuthScene />
        <div className="auth-visual-copy">
          <h1>
            {t.resetHeroA}
            <br />
            {t.resetHeroB}
          </h1>
          <p>{t.resetHeroLead}</p>
        </div>
      </aside>
      <main className="auth-panel">
        <div className="auth-lang">
          <LanguageSwitch />
        </div>
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <BrandMark size={36} />
            <span>{t.brandLine}</span>
          </div>
          <header className="auth-head">
            <h2>{t.setNewPassword}</h2>
            <p>{token ? t.resetEnter : t.resetIncomplete}</p>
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
                  placeholder={t.newPassword}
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
                  placeholder={t.confirmNewPassword}
                  autoComplete="new-password"
                />
              </Form.Item>
              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large">
                  {t.confirmNew}
                </Button>
              </Form.Item>
            </Form>
          ) : (
            <Button type="primary" block size="large" onClick={() => navigate(paths.login)}>
              {t.backToLogin}
            </Button>
          )}
        </div>
      </main>
    </div>
  )
}
