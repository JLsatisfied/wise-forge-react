import '@/styles/auth.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Checkbox, Form, Input, Tabs } from 'antd'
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
import BrandMark from '@/components/BrandMark'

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

const AUTH_COPY: Record<AuthMode, { title: string; subtitle: string }> = {
  login: { title: '欢迎回来', subtitle: '登录后即可开始与 AI 对话' },
  register: { title: '创建账号', subtitle: '注册一个账号，开启智能对话之旅' },
  change: { title: '修改密码', subtitle: '验证当前密码后设置一个新密码' },
  reset: { title: '重置密码', subtitle: '重置链接会发送到注册时绑定的邮箱' }
}

const usernameRule: Rule = {
  validator: (_, value: string) => {
    if (!value) return Promise.reject(new Error('请输入账号'))
    if (/[一-龥]/.test(value)) {
      return Promise.reject(new Error('账号不能使用中文'))
    }
    if (value.trim().length > 64) {
      return Promise.reject(new Error('账号不能超过 64 个字符'))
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
      if (!value) return Promise.reject(new Error('请再次输入密码'))
      if (getFieldValue(field) === value) return Promise.resolve()
      return Promise.reject(new Error('两次输入的密码不一致'))
    }
  })
}

export default function LoginPage() {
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

  const [loginForm] = Form.useForm<LoginFormValues>()
  const [registerForm] = Form.useForm<RegisterFormValues>()
  const [changeForm] = Form.useForm<ChangePasswordValues>()
  const [resetForm] = Form.useForm<ResetPasswordValues>()
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const passwordValue = Form.useWatch('password', registerForm)
  const newPasswordValue = Form.useWatch('newPassword', changeForm)
  const strength = useMemo(() => scorePassword(passwordValue || ''), [passwordValue])
  const newStrength = useMemo(() => scorePassword(newPasswordValue || ''), [newPasswordValue])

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
        toast.error(data.msg || '验证码加载失败')
      }
    } catch (error) {
      toast.error(getErrorMessage(error, '验证码加载失败'))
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

  const handleLogin = async (values: LoginFormValues) => {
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
        toast.error(data.msg || '登录失败，请稍后重试')
        return
      }
      useAuthStore.getState().signIn({
        token: data.token,
        expiresAt: data.expiresAt,
        refreshToken: data.refreshToken ?? null,
        freeLogin: Boolean(values.freeLogin)
      })
      toast.success('登录成功，欢迎回来')
      navigate(paths.chat, { replace: true })
    } catch (error) {
      toast.error(getErrorMessage(error, '登录失败，请稍后重试'))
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
      toast.error('新密码不能与当前密码相同')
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
        toast.error(data.msg || '密码修改失败，请稍后重试')
        return
      }
      toast.success('密码修改成功，请重新登录')
      loginForm.setFieldsValue({ user: values.user.trim(), password: '' })
      changeForm.resetFields()
      setMode('login')
    } catch (error) {
      toast.error(getErrorMessage(error, '密码修改失败，请稍后重试'))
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
        toast.error(data.msg || '重置失败，请稍后重试')
        void loadCaptcha()
        resetForm.setFieldValue('captcha', '')
        return
      }
      toast.success(data.msg || '重置链接已发送，请查收邮箱')
      resetForm.resetFields()
      setMode('login')
    } catch (error) {
      toast.error(getErrorMessage(error, '重置失败，请稍后重试'))
    } finally {
      setResetLoading(false)
    }
  }

  const handleAvatarFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      toast.error('仅支持 JPG / PNG 格式的图片')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('图片大小不能超过 2MB')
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
        toast.error(data.msg || '注册失败，请稍后重试')
        void loadCaptcha()
        return
      }
      toast.success('注册成功，请登录')
      setMode('login')
      loginForm.setFieldsValue({ user: values.user.trim() })
      registerForm.resetFields()
      setAvatar('')
      setCaptchaSvg('')
    } catch (error) {
      toast.error(getErrorMessage(error, '注册失败，请稍后重试'))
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
          <span>未来智匠 · Wise Forge</span>
        </div>

        <div className="auth-visual-copy">
          <h1>
            让每一次思考
            <br />
            都有回响
          </h1>
          <p>与 DeepSeek 深度对话，写作、编程、分析问题，一气呵成。</p>
        </div>

        <ul className="auth-features">
          <li>
            <span>✦</span> 流式增量输出
          </li>
          <li>
            <span>✦</span> 深度思考模式
          </li>
          <li>
            <span>✦</span> 多轮上下文记忆
          </li>
        </ul>

        <div className="auth-visual-foot">
          <span>© {new Date().getFullYear()} 未来智匠 Wise Forge</span>
          <IcpRecord />
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <BrandMark size={36} />
            <span>未来智匠 Wise Forge</span>
          </div>

          <header className="auth-head">
            <h2>{AUTH_COPY[mode].title}</h2>
            <p>{AUTH_COPY[mode].subtitle}</p>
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
                <Input prefix={<UserOutlined />} placeholder="账号" autoComplete="username" maxLength={64} />
              </Form.Item>

              <Form.Item
                name="password"
                rules={[{ required: true, message: '请输入当前密码' }]}
              >
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder="当前密码"
                  autoComplete="current-password"
                />
              </Form.Item>

              <Form.Item name="newPassword" rules={[passwordRule]}>
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder="新密码（至少 8 位）"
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
                  placeholder="确认新密码"
                  autoComplete="new-password"
                />
              </Form.Item>

              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large" loading={changeLoading}>
                  确认修改
                </Button>
              </Form.Item>

              <button type="button" className="auth-back" onClick={() => setMode('login')}>
                返回登录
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
                <Input prefix={<UserOutlined />} placeholder="账号" autoComplete="username" maxLength={64} />
              </Form.Item>

              <Form.Item
                name="email"
                rules={[
                  { required: true, message: '请输入注册邮箱' },
                  { type: 'email', message: '邮箱格式不正确' }
                ]}
              >
                <Input prefix={<MailOutlined />} placeholder="注册邮箱" autoComplete="email" />
              </Form.Item>

              <Form.Item>
                <div className="captcha-row">
                  <Form.Item
                    name="captcha"
                    noStyle
                    rules={[{ required: true, message: '请输入验证码' }]}
                  >
                    <Input prefix={<SafetyOutlined />} placeholder="验证码" maxLength={6} />
                  </Form.Item>
                  <button type="button" className="captcha-addon" onClick={() => void loadCaptcha()}>
                    {captchaSrc ? (
                      <img className="captcha-img" src={captchaSrc} alt="验证码，点击刷新" />
                    ) : (
                      captchaLoading ? '加载中…' : '获取验证码'
                    )}
                  </button>
                </div>
              </Form.Item>

              <Form.Item className="auth-submit">
                <Button type="primary" htmlType="submit" block size="large" loading={resetLoading}>
                  重置密码
                </Button>
              </Form.Item>

              <button type="button" className="auth-back" onClick={() => setMode('login')}>
                返回登录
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
                label: '登录',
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
                      rules={[{ required: true, whitespace: true, message: '请输入账号或邮箱' }]}
                    >
                      <Input prefix={<UserOutlined />} placeholder="账号或邮箱" autoComplete="username" />
                    </Form.Item>

                    <Form.Item
                      name="password"
                      rules={[{ required: true, message: '请输入密码' }]}
                    >
                      <Input.Password
                        prefix={<LockOutlined />}
                        placeholder="密码"
                        autoComplete="current-password"
                      />
                    </Form.Item>

                    <div className="auth-form-row">
                      <Form.Item name="freeLogin" valuePropName="checked" noStyle>
                        <Checkbox>30 天内免登录</Checkbox>
                      </Form.Item>
                      <div className="auth-links">
                        <button type="button" onClick={() => openAccountForm('change')}>
                          修改密码
                        </button>
                        <button type="button" onClick={() => openAccountForm('reset')}>
                          忘记密码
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
                        登录
                      </Button>
                    </Form.Item>

                  </Form>
                )
              },
              {
                key: 'register',
                label: '注册',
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
                          <img src={avatar} alt="头像预览" />
                        ) : (
                          <PlusOutlined />
                        )}
                      </button>
                      <div className="avatar-upload-text">
                        <strong>头像（可选）</strong>
                        <span>支持 JPG / PNG，不超过 2MB</span>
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
                      rules={[{ required: true, whitespace: true, message: '请输入昵称' }]}
                    >
                      <Input prefix={<UserOutlined />} placeholder="昵称" maxLength={20} />
                    </Form.Item>

                    <Form.Item name="user" rules={[usernameRule]}>
                      <Input prefix={<UserOutlined />} placeholder="账号" autoComplete="username" maxLength={64} />
                    </Form.Item>

                    <Form.Item name="email" rules={[{ required: true, type: 'email', message: '请输入有效的邮箱' }]}>
                      <Input prefix={<MailOutlined />} placeholder="邮箱（用于找回密码）" />
                    </Form.Item>

                    <Form.Item name="password" rules={[passwordRule]}>
                      <Input.Password
                        prefix={<LockOutlined />}
                        placeholder="密码"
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
                      <Input.Password prefix={<LockOutlined />} placeholder="确认密码" />
                    </Form.Item>

                    <Form.Item>
                      <div className="captcha-row">
                        <Form.Item
                          name="captcha"
                          noStyle
                          rules={[{ required: true, message: '请输入验证码' }]}
                        >
                          <Input
                            prefix={<SafetyOutlined />}
                            placeholder="验证码"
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
                              alt="验证码，点击刷新"
                            />
                          ) : (
                            captchaLoading ? '加载中…' : '获取验证码'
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
                        注册
                      </Button>
                    </Form.Item>

                  </Form>
                )
              }
            ]}
          />
          )}
        </div>
        <div className="auth-mobile-foot">
          <span>© {new Date().getFullYear()} 未来智匠 Wise Forge</span>
          <IcpRecord />
        </div>
      </main>
    </div>
  )
}
