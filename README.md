# 未来智匠 Wise Forge · React 版

基于 **React 19 + TypeScript + Ant Design 5 + Vite 6** 的 AI 对话页面，接口全部复用 `ai-core`（Express）项目。

## 功能

- **登录 / 注册**：账号密码走 RSA-OAEP 加密；注册带图形验证码与头像上传；登录支持 30 天免登录。
- **登录守卫**：未登录访问 `/chat` 自动跳转 `/login`；登录后进入对话页。
- **AI 对话**：对接 `ai-core` 的 `POST /aicg/deepseekMoudle` SSE 接口。
- **增量渲染**：流式分片用 `fetch + ReadableStream` 逐段消费，按约 30 帧/秒节流刷新；Markdown 按顶层块切分，已完成的块 memo 命中、只重渲染正在增长的最后一块。
- **不使用 HTML 直接渲染**：正文全程 `react-markdown` 输出 React 元素，没有 `dangerouslySetInnerHTML` / `innerHTML`。
- **代码高亮**：代码块由 `prism-react-renderer` 按语言渲染成 React token 元素（同样不注入 HTML），内置 TypeScript / JavaScript / TSX / HTML / CSS / Python / Go / Rust / SQL / JSON 等常见语言，未识别的语言降级为纯文本。
- **用户提问**：支持一键复制；支持编辑后从该条消息重新生成（自动截断后续对话）。
- **AI 回答**：支持复制、朗读、重新生成。
  - 朗读调用 `POST /aicg/tts`（`format: 'pcm'`），前端用 `fetch` 流式接收 24kHz / 16bit / 单声道 PCM，通过 Web Audio API 分片排期、边接收边播放，重复朗读复用缓存。
  - 重新生成会移除该条回答及其后的消息，用上文重新请求。
- **输入区工具**：深度思考开关放在输入框区域。
- **深度思考**：请求体带 `thinking`，推理过程（`reasoning_content`）在可折叠面板中同步增量展示。
- **HTML 沙箱预览**：回答中的 `html` 代码块可点击「预览」，在 `sandbox="allow-scripts allow-forms allow-modals allow-popups"`（不含 `allow-same-origin`）的 iframe 中运行，无法读取本站登录态与数据。
- **其他**：停止生成、复制代码、对话历史（本地按用户隔离）、重命名 / 删除对话、自动滚动到底、移动端抽屉侧栏。

## 接口映射（ai-core）

| 前端调用 | 后端接口 | 说明 |
| --- | --- | --- |
| `GET /aicg/publicKey` | `router/auth.js` | 获取 RSA 公钥 |
| `POST /aicg/login` | `router/auth.js` | 账号 / 密码（RSA-OAEP） |
| `GET /aicg/captcha` | `router/auth.js` | SVG 验证码（依赖 session cookie） |
| `POST /aicg/register` | `router/auth.js` | 注册 |
| `GET /aicg/getUser` | `router/auth.js` | 恢复登录用户信息 |
| `POST /aicg/refresh` | `router/auth.js` | refresh token 轮换（HttpOnly Cookie） |
| `POST /aicg/logout` | `router/auth.js` | 退出登录 |
| `POST /aicg/deepseekMoudle` | `router/ai.js` | SSE 流式对话 |
| `POST /aicg/tts` | `router/ai.js` | 语音合成，`format: 'pcm'` 流式朗读 |

## 目录结构

```
src/
├── api/            # axios 实例、token 刷新、auth / chat(SSE) 接口
├── components/
│   ├── chat/       # 侧栏、消息、Markdown、输入框、欢迎页（组件与样式同目录）
│   ├── BrandMark/
│   ├── LanguageSwitch/
│   └── RequireAuth.tsx
├── hooks/
│   ├── useConversations.ts   # 对话历史（localStorage，按用户隔离）
│   ├── useChatStream.ts      # SSE 消费、节流刷新、停止生成
│   └── useSpeech.ts          # TTS 流式 PCM + Web Audio 边收边播
├── pages/          # 每个页面一个目录，tsx 与页面样式同级
├── store/          # zustand 登录态（persist）
├── style/          # 全局样式（变量、重置、主题过渡）
├── types/
└── utils/          # RSA、Markdown 分块、朗读文本清洗、存储、ID
```

## 本地运行

1. 启动 `ai-core` 后端（默认 `http://127.0.0.1:5002`，需配置好 MySQL 与 `.env.development`）：

   ```bash
   cd ../ai-core
   npm run dev
   ```

2. 启动前端（默认 `http://localhost:5174`，`/aicg` 已代理到后端）：

   ```bash
   npm install
   npm run dev
   ```

> 开发环境通过 Vite 代理保持同源，验证码的 session cookie 与 SSE 都能正常工作；
> 后端 `CORS_ORIGIN` 无需改成 5174。

## 构建

```bash
npm run build
npm run preview
```

生产环境默认使用同源 `/aicg/`，可在 `.env.production` 中通过 `VITE_API_BASE` 覆盖。
