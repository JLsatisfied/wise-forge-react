---
name: wise-forge-api
description: >-
  约束未来智匠 wise-forge-react 对接 ai-core 的接口、登录态和流式请求。
  在新增接口、登录、token 刷新、SSE 对话、语音合成或会话处理时使用（src/api、src/store/auth.ts、/aicg）。
---

# wise-forge-react 接口约定

后端是旁边的 `ai-core`，前缀 `/aicg/`。前端不改接口路径的既有拼写，包括 `POST /aicg/deepseekMoudle`。

## 普通 JSON

JSON 请求走 `src/api/http.ts` 的 `http`（axios）。`baseURL` 是 `VITE_API_BASE`，缺省 `/aicg/`。`withCredentials: true` 必须保留，验证码校验 cookie 和 refresh token cookie 都靠它。

新接口加到对应模块的对象上，组件只调用这些方法：

| 模块 | 对象 | 范围 |
| --- | --- | --- |
| `src/api/auth.ts` | `authApi` | 登录、注册、验证码、公钥、改密、用户信息 |
| `src/api/chat.ts` | 流式对话 | SSE，不用 axios |
| `src/api/conversation.ts` | `conversationApi` | 对话列表与写入 |
| `src/api/share.ts` | `shareApi` | 分享链接 |

响应体是 `{ code, msg, ... }`。`code === 0` 才算成功，失败把 `msg` 展示给用户。组件里用 `getErrorMessage(error)`，不要自己拼「请求失败」。

只在一个模块里用的请求体和响应类型，定义在该文件。跨页面的用户、消息、会话类型放在 `src/types/index.ts`。

## 登录态

唯一的会话 store 是 `src/store/auth.ts` 的 `useAuthStore`。写入只用 `signIn`、`applyRefreshed`、`setUser`、`clearSession`。

- access token 放在 `Authorization: Bearer`
- refresh token 默认在 HttpOnly Cookie。只有后端把 token 放进响应体时，才把 `refreshToken` 存进 store
- `partialize` 不持久化 `user`。进入受保护页时 `RequireAuth` 调用 `authApi.getUser()`
- 密码在提交前用 `encryptField` / `loadPublicKey` 做 RSA-OAEP，不要明文上传

`http` 会在过期前 60 秒静默刷新，401 时再刷新并重放一次。以下路径不能触发刷新，新的同类接口要加进 `AUTH_PATHS`：

`/login`、`/refresh`、`/register`、`/captcha`、`/getSliderCaptcha`、`/verifySliderCaptcha`、`/publicKey`、`/resetPassword`、`/confirmReset`、`/changePassword`、`/logout`

刷新请求必须用独立的 axios 调用，不能用 `http` 实例，否则失败会再次进入拦截器。

刷新失败且当前 token 已失效时，由拦截器 `clearSession()`。不要在页面里再清一遍 token。

## 流式与关页请求

SSE 对话和 TTS 用 `fetch`，不用 axios。步骤跟 `src/api/chat.ts` 一致：

1. `ensureValidToken()` 取 access token，没有则抛 `ChatStreamError(strings().loginRequired)`
2. `fetch(API_BASE + path)`，带 Bearer 和 `credentials: 'include'`
3. 401 时 `refreshAccessToken()`，成功则原请求重试一次；失败则 `clearSession()` 并抛 `strings().sessionExpired`
4. 业务错误读响应里的 `msg`，没有则用 `strings()` 里对应的现成句子

关页时来不及等响应的写入，沿用 `conversation.ts` 的 `fetch` + `keepalive: true`。不要为了这一次请求改 axios 超时。

展示给用户的失败文案从 `strings()` 取，让它跟随当前语言。
