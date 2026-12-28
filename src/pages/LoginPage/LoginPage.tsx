import './LoginPage.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Checkbox, Form, Input, Modal, Tabs } from 'antd'
import type { Rule } from 'antd/es/form'
import {
  LockOutlined,
  MailOutlined,
  PlusOutlined,
  SafetyOutlined,
  UserOutlined
} from '@ant-design/icons'
import { authApi } from '@/api/auth'
import { getErrorMessage } from '@/api/http'
import { paths } from '@/router/paths'
import { useAuthStore } from '@/store/auth'
import { encryptField, loadPublicKey } from '@/utils/crypto'
import { passwordRule, scorePassword } from '@/utils/password'
import LanguageSwitch from '@/components/LanguageSwitch/LanguageSwitch'
import { strings } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import AuthScene from '@/components/AuthScene/AuthScene'
import BrandMark from '@/components/BrandMark/BrandMark'
import SliderCaptcha from '@/components/SliderCaptcha/SliderCaptcha'

type AuthMode = 'login' | 'register' | 'change' | 'reset'

interface LoginFormValues {
  user: string
  password: string
  freeLogin?: boolean
}

interface RegisterFormValues {
  name: string
  user: string
  email: string
  password: string
  confirmPassword: string
  captcha: string
}

interface ChangePasswordValues {
  user: string
  password: string
  newPassword: string
  confirmPassword: string
}

interface ResetPasswordValues {
  user: string
  email: string
  captcha: string
}

const usernameRule: Rule = {
  validator: (_, value: string) => {
    const copy = strings()
    if (!value) return Promise.reject(new Error(copy.enterAccount))
    if (/[一-龥]/.test(value)) {
      return Promise.reject(new Error(copy.accountNoChinese))
    }
    if (value.trim().length > 64) {
      return Promise.reject(new Error(copy.accountTooLong))
    }
    return Promise.resolve()
  }
}

function IcpRecord() {
  return (
    <a
      className="icp-record"
      href="https://beian.miit.gov.cn/"
      target="_blank"
      rel="noopener noreferrer"
    >
      浙ICP备2026109307号-1
    </a>
  )
}

function confirmRule(field: 'password' | 'newPassword'): Rule {
  return ({ getFieldValue }) => ({
    validator(_, value) {
      const copy = strings()
      if (!value) return Promise.reject(new Error(copy.enterPasswordAgain))
      if (getFieldValue(field) === value) return Promise.resolve()
      return Promise.reject(new Error(copy.passwordMismatch))
    }
  })
}

export default function LoginPage() {
  const { locale, t } = useI18n()
  const { message: toast } = App.useApp()
  const navigate = useNavigate()

  const [mode, setMode] = useState<AuthMode>('login')
  const [loginLoading, setLoginLoading] = useState(false)
  const [registerLoading, setRegisterLoading] = useState(false)
  const [changeLoading, setChangeLoading] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [avatar, setAvatar] = useState('')
  const [captchaSvg, setCaptchaSvg] = useState('')
  const [captchaLoading, setCaptchaLoading] = useState(false)
  const [sliderOpen, setSliderOpen] = useState(false)
  const [sliderNonce, setSliderNonce] = useState(0)
  const pendingLogin = useRef<LoginFormValues | null>(null)

  const [loginForm] = Form.useForm<LoginFormValues>()
  const [registerForm] = Form.useForm<RegisterFormValues>()
  const [changeForm] = Form.useForm<ChangePasswordValues>()
  const [resetForm] = Form.useForm<ResetPasswordValues>()
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const passwordValue = Form.useWatch('password', registerForm)
  const newPasswordValue = Form.useWatch('newPassword', changeForm)
  const strength = useMemo(() => scorePassword(passwordValue || ''), [passwordValue, locale])
  const newStrength = useMemo(() => scorePassword(newPasswordValue || ''), [newPasswordValue, locale])

  const authCopy = {
    login: { title: t.welcomeBack, subtitle: t.welcomeBackLead },
    register: { title: t.createAccount, subtitle: t.createAccountLead },
    change: { title: t.changePassword, subtitle: t.changePasswordLead },
    reset: { title: t.resetPassword, subtitle: t.resetPasswordLead }
  }

  const captchaSrc = useMemo(
    () =>
      captchaSvg
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(captchaSvg)}`
        : '',
    [captchaSvg]
  )

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true)
    try {
      const { data } = await authApi.captcha()
      if (data.code === 0 && data.imgData) {
        setCaptchaSvg(data.imgData)
      } else {
        toast.error(data.msg || strings().captchaFailed)
      }
    } catch (error) {
      toast.error(getErrorMessage(error, strings().captchaFailed))
    } finally {
      setCaptchaLoading(false)
    }
  }, [toast])

  useEffect(() => {
    // 预热 RSA 公钥，正式提交时无需再等一次请求
    loadPublicKey().catch(() => {
      /* 提交时会再次拉取并给出具体错误 */
    })
  }, [])

  useEffect(() => {
    if (mode === 'register' || mode === 'reset') void loadCaptcha()
  }, [mode, loadCaptcha])

  const reloadSlider = () => {
    setSliderNonce((value) => value + 1)
  }

  const handleLogin = (values: LoginFormValues) => {
    if (loginLoading || sliderOpen) return
    pendingLogin.current = values
    reloadSlider()
    setSliderOpen(true)
  }

  const submitLogin = async (values: LoginFormValues) => {
    if (loginLoading) return
    setLoginLoading(true)
    try {
      const [user, password] = await Promise.all([
        encryptField(values.user.trim()),
        encryptField(values.password)
      ])
      const { data } = await authApi.login({
        user,
        password,
        freeLogin: Boolean(values.freeLogin)
      })
      if (data.code !== 0 || !data.token) {
        toast.error(data.msg || t.loginFailed)
        reloadSlider()
        return
      }
      useAuthStore.getState().signIn({
        token: data.token,
        expiresAt: data.expiresAt,
        refreshToken: data.refreshToken ?? null,
        freeLogin: Boolean(values.freeLogin)
      })
      setSliderOpen(false)
      toast.success(t.loginSuccess)
      navigate(paths.chat, { replace: true })
    } catch (error) {
      toast.error(getErrorMessage(error, t.loginFailed))
      reloadSlider()
    } finally {
      setLoginLoading(false)
    }
  }

  const openAccountForm = (next: 'change' | 'reset') => {
    const user = String(loginForm.getFieldValue('user') || '').trim()
    if (next === 'change') changeForm.setFieldsValue({ user })
    else resetForm.setFieldsValue({ user })
    setMode(next)
  }

  const handleChangePassword = async (values: ChangePasswordValues) => {
    if (changeLoading) return
    if (values.password === values.newPassword) {
      toast.error(t.passwordSame)
      return
    }
    setChangeLoading(true)
    try {
      const [user, password, newPassword] = await Promise.all([
        encryptField(values.user.trim()),
        encryptField(values.password),
        encryptField(values.newPassword)
      ])
      const { data } = await authApi.changePassword({ user, password, newPassword })
      if (data.code !== 0) {
        toast.error(data.msg || t.passwordChangeFailed)
        return
      }
      toast.success(t.passwordChanged)
      loginForm.setFieldsValue({ user: values.user.trim(), password: '' })
      changeForm.resetFields()
      setMode('login')
    } catch (error) {
      toast.error(getErrorMessage(error, t.passwordChangeFailed))
    } finally {
      setChangeLoading(false)
    }
  }

  const handleResetPassword = async (values: ResetPasswordValues) => {
    if (resetLoading) return
    setResetLoading(true)
    try {
      const { data } = await authApi.resetPassword({
        user: values.user.trim(),
        email: values.email.trim(),
        captcha: values.captcha.trim()
      })
      if (data.code !== 0) {
        toast.error(data.msg || t.resetFailed)
        void loadCaptcha()
        resetForm.setFieldValue('captcha', '')
        return
      }
      toast.success(data.msg || t.resetSent)
      resetForm.resetFields()
      setMode('login')
    } catch (error) {
      toast.error(getErrorMessage(error, t.resetFailed))
    } finally {
      setResetLoading(false)
    }
  }

  const handleAvatarFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      toast.error(t.avatarType)
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t.avatarSize)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatar(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const handleRegister = async (values: RegisterFormValues) => {
    if (registerLoading) return
    setRegisterLoading(true)
    try {
      const { data } = await authApi.register({
        name: values.name.trim(),
        user: values.user.trim(),
        email: values.email.trim(),
        password: values.password,
        img_url: avatar,
        captcha: values.captcha.trim()
      })
      if (data.code !== 0) {
        toast.error(data.msg || t.registerFailed)
        void loadCaptcha()
        return
      }
      toast.success(t.registerSuccess)
      setMode('login')
      loginForm.setFieldsValue({ user: values.user.trim() })
      registerForm.resetFields()
      setAvatar('')
      setCaptchaSvg('')
    } catch (error) {
      toast.error(getErrorMessage(error, t.registerFailed))
      void loadCaptcha()
    } finally {
      setRegisterLoading(false)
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
            {t.heroTitleA}
            <br />
            {t.heroTitleB}
          </h1>
          <p>{t.heroLead}</p>
        </div>

        <ul className="auth-features">
          <li>
            <span>✦</span> {t.featureStream}
          </li>
          <li>
            <span>✦</span> {t.featureThink}
          </li>
          <li>
            <span>✦</span> {t.featureMemory}
          </li>
        </ul>

        <div className="auth-visual-foot">
          <span>© {new Date().getFullYear()} {t.brandLine}</span>
          <IcpRecord />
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
            <h2>{authCopy[mode].title}</h2>
            <p>{authCopy[mode].subtitle}</p>
          </header>

          {mode === 'change' ? (
            <Form
              form={changeForm}
              layout="vertical"
              size="large"
              requiredMark={false}
              onFinish={handleChangePassword}
            >
              <Form.Item name="user" rules={[usernameRule]}>
                <Input prefix={<UserOutlined />} placeholder={t.account} autoComplete="username" maxLength={64} />
              </Form.Item>

              <Form.Item
                name="password"
                rules={[{ required: true, message: t.enterCurrentPassword }]}
              >
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder={t.currentPassword}
                  autoComplete="current-password"
                />
              </Form.Item>

              <Form.Item name="newPassword" rules={[passwordRule]}>
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder={t.newPassword}
                  autoComplete="new-password"
                />
              </Form.Item>

              {newPasswordValue && (
                <div className="pwd-strength">
                  <div className="pwd-bars">
                    {[1, 2, 3, 4, 5].map((index) => (
                      <i
                        key={index}
                        className={index <= newStrength.score ? 'is-on' : ''}
                        style={
                          index <= newStrength.score ? { background: newStrength.color } : undefined
                        }
                      />
                    ))}
                  </div>
                  <span style={{ color: newStrength.color }}>{newStrength.label}</span>
                </div>
              )}

              <Form.Item
                name="confirmPassword"
                rules={[confirmRule('newPassword')]}
                dependencies={['newPassword']}
              >
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder={t.confirmNewPassword}
                  autoComplete="new-password"
                />
              </Form.Item>

              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large" loading={changeLoading}>
                  {t.confirmChange}
                </Button>
              </Form.Item>

              <button type="button" className="auth-back" onClick={() => setMode('login')}>
                {t.backToLogin}
              </button>
            </Form>
          ) : mode === 'reset' ? (
            <Form
              form={resetForm}
              layout="vertical"
              size="large"
              requiredMark={false}
              onFinish={handleResetPassword}
            >
              <Form.Item name="user" rules={[usernameRule]}>
                <Input prefix={<UserOutlined />} placeholder={t.account} autoComplete="username" maxLength={64} />
              </Form.Item>

              <Form.Item
                name="email"
                rules={[
                  { required: true, message: t.enterEmail },
                  { type: 'email', message: t.emailInvalid }
                ]}
              >
                <Input prefix={<MailOutlined />} placeholder={t.email} autoComplete="email" />
              </Form.Item>

              <Form.Item>
                <div className="captcha-row">
                  <Form.Item
                    name="captcha"
                    noStyle
                    rules={[{ required: true, message: t.enterCaptcha }]}
                  >
                    <Input prefix={<SafetyOutlined />} placeholder={t.captcha} maxLength={6} />
                  </Form.Item>
                  <button type="button" className="captcha-addon" onClick={() => void loadCaptcha()}>
                    {captchaSrc ? (
                      <img className="captcha-img" src={captchaSrc} alt={t.captchaAlt} />
                    ) : (
                      captchaLoading ? t.loading : t.getCaptcha
                    )}
                  </button>
                </div>
              </Form.Item>

              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large" loading={resetLoading}>
                  {t.resetPassword}
                </Button>
              </Form.Item>

              <button type="button" className="auth-back" onClick={() => setMode('login')}>
                {t.backToLogin}
              </button>
            </Form>
          ) : (
          <Tabs
            activeKey={mode}
            centered
            onChange={(key) => setMode(key as AuthMode)}
            items={[
              {
                key: 'login',
                label: t.login,
                children: (
                  <Form
                    form={loginForm}
                    layout="vertical"
                    size="large"
                    requiredMark={false}
                    onFinish={handleLogin}
                  >
                    <Form.Item
                      name="user"
                      rules={[{ required: true, whitespace: true, message: t.enterAccountOrEmail }]}
                    >
                      <Input prefix={<UserOutlined />} placeholder={t.accountOrEmail} autoComplete="username" />
                    </Form.Item>

                    <Form.Item
                      name="password"
                      rules={[{ required: true, message: t.enterPassword }]}
                    >
                      <Input.Password
                        prefix={<LockOutlined />}
                        placeholder={t.password}
                        autoComplete="current-password"
                      />
                    </Form.Item>

                    <div className="auth-form-row">
                      <Form.Item name="freeLogin" valuePropName="checked" noStyle>
                        <Checkbox>{t.stayLoggedIn}</Checkbox>
                      </Form.Item>
                      <div className="auth-links">
                        <button type="button" onClick={() => openAccountForm('change')}>
                          {t.changePassword}
                        </button>
                        <button type="button" onClick={() => openAccountForm('reset')}>
                          {t.forgotPassword}
                        </button>
                      </div>
                    </div>

                    <Form.Item className="auth-submit">
                      <Button
                        type="primary"
                        htmlType="submit"
                        block
                        size="large"
                        loading={loginLoading}
                      >
                        {t.login}
                      </Button>
                    </Form.Item>

                  </Form>
                )
              },
              {
                key: 'register',
                label: t.register,
                children: (
                  <Form
                    form={registerForm}
                    layout="vertical"
                    size="large"
                    requiredMark={false}
                    onFinish={handleRegister}
                  >
                    <div className="avatar-upload">
                      <button
                        type="button"
                        className="avatar-trigger"
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        {avatar ? (
                          <img src={avatar} alt={t.avatarPreview} />
                        ) : (
                          <PlusOutlined />
                        )}
                      </button>
                      <div className="avatar-upload-text">
                        <strong>{t.avatarOptional}</strong>
                        <span>{t.avatarHint}</span>
                      </div>
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/png,image/jpeg"
                        style={{ display: 'none' }}
                        onChange={handleAvatarFile}
                      />
                    </div>

                    <Form.Item
                      name="name"
                      rules={[{ required: true, whitespace: true, message: t.enterNickname }]}
                    >
                      <Input prefix={<UserOutlined />} placeholder={t.nickname} maxLength={20} />
                    </Form.Item>

                    <Form.Item name="user" rules={[usernameRule]}>
                      <Input prefix={<UserOutlined />} placeholder={t.account} autoComplete="username" maxLength={64} />
                    </Form.Item>

                    <Form.Item name="email" rules={[{ required: true, type: 'email', message: t.emailValid }]}>
                      <Input prefix={<MailOutlined />} placeholder={t.emailHint} />
                    </Form.Item>

                    <Form.Item name="password" rules={[passwordRule]}>
                      <Input.Password
                        prefix={<LockOutlined />}
                        placeholder={t.password}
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
                              style={
                                index <= strength.score ? { background: strength.color } : undefined
                              }
                            />
                          ))}
                        </div>
                        <span style={{ color: strength.color }}>{strength.label}</span>
                      </div>
                    )}

                    <Form.Item
                      name="confirmPassword"
                      rules={[confirmRule('password')]}
                      dependencies={['password']}
                    >
                      <Input.Password prefix={<LockOutlined />} placeholder={t.confirmPassword} />
                    </Form.Item>

                    <Form.Item>
                      <div className="captcha-row">
                        <Form.Item
                          name="captcha"
                          noStyle
                          rules={[{ required: true, message: t.enterCaptcha }]}
                        >
                          <Input
                            prefix={<SafetyOutlined />}
                            placeholder={t.captcha}
                            maxLength={6}
                          />
                        </Form.Item>
                        <button
                          type="button"
                          className="captcha-addon"
                          onClick={() => void loadCaptcha()}
                        >
                          {captchaSrc ? (
                            <img
                              className="captcha-img"
                              src={captchaSrc}
                              alt={t.captchaAlt}
                            />
                          ) : (
                            captchaLoading ? t.loading : t.getCaptcha
                          )}
                        </button>
                      </div>
                    </Form.Item>

                    <Form.Item className="auth-submit">
                      <Button
                        type="primary"
                        htmlType="submit"
                        block
                        size="large"
                        loading={registerLoading}
                      >
                        {t.register}
                      </Button>
                    </Form.Item>

                  </Form>
                )
              }
            ]}
          />
          )}
        </div>
        <Modal
          open={sliderOpen}
          title={t.sliderTitle}
          footer={null}
          destroyOnHidden
          width={440}
          maskClosable={!loginLoading}
          closable={!loginLoading}
          onCancel={() => setSliderOpen(false)}
        >
          <SliderCaptcha
            resetKey={sliderNonce}
            onVerified={() => {
              const values = pendingLogin.current
              if (values) void submitLogin(values)
            }}
          />
        </Modal>
        <div className="auth-mobile-foot">
          <span>© {new Date().getFullYear()} {t.brandLine}</span>
          <IcpRecord />
        </div>
      </main>
    </div>
  )
}
