---
name: wise-forge-frontend
description: >-
  约束未来智匠 wise-forge-react 的目录、TypeScript 和路由写法。
  在新增或修改页面、组件、hooks、路由、类型或样式文件位置时使用（src/pages、src/router、src/components、src/style）。
---

# wise-forge-react 结构约定

技术栈已经定死：React 19、TypeScript（strict）、Vite 6、Ant Design 5、React Router 7、Zustand、axios。不要引入新的 UI 库、状态库、CSS 方案或路由方案。

开发服务端口 `5174`，`/aicg` 代理到 `http://127.0.0.1:5002`。验证码的 session cookie 依赖这条同源代理，不要改成跨域直连。

## 文件放哪

| 改动 | 位置 |
| --- | --- |
| 页面 | `src/pages/<Name>Page/<Name>Page.tsx`，默认导出。样式是同目录 `<Name>Page.css` |
| 对话相关组件 | `src/components/chat/<Name>/<Name>.tsx`，样式同目录 `<Name>.css` |
| 跨页面组件 | `src/components/<Name>/<Name>.tsx`。没有样式的可以保持单文件，例如 `RequireAuth.tsx` |
| 接口 | `src/api/<domain>.ts`，对象导出（`authApi`、`shareApi`） |
| 有状态流程 | `src/hooks/use<Name>.ts` |
| 无界面纯函数 | `src/utils/<name>.ts` |
| 跨模块领域类型 | `src/types/index.ts` |
| 只被一个接口文件使用的请求/响应类型 | 留在该 `src/api` 文件里 |
| 全局样式 | `src/style/`，只放变量、重置和全站规则 |

有样式的页面和组件放进同名目录，tsx 与 css 同级，由 tsx 第一行引入：

```
Button/
├── Button.tsx
├── Button.css
```

```tsx
import './Button.css'
```

路径别名只有 `@/` → `src/`。跨目录用 `@/`，同一目录用相对路径（`./http`、`./copy`、`./Button.css`）。

页面和路由级组件用 `export default function`。hooks、utils、api、store 用具名导出。组件 props 用文件内 `interface`，不要用 `React.FC`。

## 路由

跳转只使用 `src/router/paths.ts` 的 `paths`，不要在组件里写 `'/chat'` 这类字符串。

新增页面只改 `src/router/index.tsx`：

- `lazy(() => import('@/pages/<Name>Page/<Name>Page'))`，外包在现有 `Suspense` 里
- 需要登录的页面作为 `paths.chat` 的子路由。父级已是 `RequireAuth`，子路由自动继承
- 已登录不可进入的页面挂在 `GuestOnly` 下（目前只有登录页）
- 公开页（重置密码、分享）与登录守卫平级

未知路径走现有 `*` 重定向。不要另做 404 页，除非用户明确要求。

## TypeScript 与注释

`strict`、`noUnusedLocals`、`noUnusedParameters` 都开着。未使用的导入和参数不要留下。

注释用中文，只写非显而易见的原因（为什么刷新不能走 `http` 实例、为什么用户信息不落盘）。不要给显而易见的代码配注释。

风格跟周围文件：无分号、单引号、2 空格、多行末尾逗号。仓库没有 ESLint / Prettier，不要为了格式化单独加配置。

## 不要做的事

- 不要用 `dangerouslySetInnerHTML` 或 `innerHTML` 渲染模型输出。Markdown 走现有 `react-markdown`。
- 不要把登录用户写入 zustand persist。头像可能是大段 base64，进页时用 `/getUser` 重拉。
- 登录页保持白天。主题只在对话页通过 `setThemeActive` 生效，不要自己改 `document.documentElement.dataset.theme`。
- 改完跑 `npm run typecheck`。改了用户能看到的界面时，在浏览器里把对应流程点一遍。

界面文案、样式、主题见 [wise-forge-ui](../wise-forge-ui/SKILL.md)。接口、登录态、流式请求见 [wise-forge-api](../wise-forge-api/SKILL.md)。
