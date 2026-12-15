---
name: wise-forge-ui
description: >-
  约束未来智匠 wise-forge-react 的文案、Ant Design、CSS 变量和昼夜主题。
  在添加界面文字、样式、表单、提示或主题行为时使用（src/i18n、src/style、组件或页面目录下的 css、antd）。
---

# wise-forge-react 界面约定

用户能看见的句子走文案表，颜色走 CSS 变量和 Ant Design token。不要在组件里写死中文或色值。

## 文案

`src/i18n/copy.ts` 里 `zh` 与 `en` 键必须一一对应。`Copy` 是 `typeof zh`，英文对象缺键，类型检查会失败。

- 带插值的句子写成函数：`(name: string) => \`你好，${name}\``，英文同一签名
- 组件里用 `const { t, locale } = useI18n()`
- 校验器、utils、api 等不在渲染路径上的代码用 `strings()`，在调用当时读取当前语言。不要在模块顶层把 `strings()` 的结果存进常量
- Ant Design 的组件语言由 `App.tsx` 的 `ConfigProvider` 跟随 `locale`，不要在单个组件上再设 `locale`
- 语言切换按钮上的「中」「EN」是固定标签，不进文案表

新增一句文案时，中英两条一起加，并接到现有调用点。不要为一种语言单独留 fallback 字符串。

## 组件

表单、按钮、输入、Spin、Tooltip、Tabs、message 用 Ant Design 5。布局和对话区的外观用项目 CSS，不要再用一层组件库。

提示用 `App.useApp()`：

```tsx
const { message: toast } = App.useApp()
toast.success(t.loginSuccess)
```

不要用 `antd` 的静态 `message`，它拿不到 `ConfigProvider`。

图标从 `@ant-design/icons` 引入。按钮写 `type="button"`，分组和开关带上 `t` 里已有的 `aria-label`。

## 样式

全局样式只放 `src/style/`。`main.tsx` 引入 `base.css`，里面是 `--wf-*`、重置、滚动条、启动页和主题过渡。

组件和页面的样式与 tsx 同级，由该文件第一行引入：

```
Button/
├── Button.tsx
├── Button.css
```

```tsx
import './Button.css'
```

class 跟拥有这块界面的组件或页面走，不要再按区域集中到公共目录。

两个页面共用同一套样式时，文件跟主要页面放，另一个页面引入它。重置密码页引入 `../LoginPage/LoginPage.css`，不要复制一份。

别的页面复用某个组件的 class 时，引入那个组件的 css。分享页的消息气泡引入 `MessageItem.css` 和 `MessageList.css`。

对话骨架在路由 fallback 里独立出现，所以 `ChatSkeleton` 自己引入同目录的 `ChatSkeleton.css`。

自定义颜色只用变量：

| 变量 | 用途 |
| --- | --- |
| `--wf-primary` | 主色 |
| `--wf-primary-soft` | 浅色底 |
| `--wf-text` / `--wf-text-2` / `--wf-text-3` | 正文层级 |
| `--wf-border` | 描边 |
| `--wf-bg` / `--wf-sidebar` / `--wf-surface` | 页面、侧栏、卡片 |

白天写在 `:root`，黑夜写在 `html[data-theme='dark']`。类名用现有的短横线写法（`lang-switch`、`is-on`）。

Ant Design 的 token 在 `App.tsx` 的 `THEME` / `DARK_THEME`。主色白天 `#4f6ef7`、黑夜 `#8ea2ff`，与 `--wf-primary` 保持一致。改一边时另一边一起改。

## 主题

主题状态在 `src/utils/theme.ts`。对话页挂载时 `setThemeActive(true)`，离开后页面回到白天，登录页不受影响。

切换用 `setTheme`。不要直接写 `document.documentElement.dataset.theme` 或另建一套主题存储。存储键是 `wise-forge-react:theme`。

## 模型输出

回答正文只通过现有 `react-markdown` 与 `prism-react-renderer` 变成 React 节点。不要用 `dangerouslySetInnerHTML` 或 `innerHTML`。

HTML 代码块预览继续用 sandbox iframe，属性保持 `allow-scripts allow-forms allow-modals allow-popups`，不要加 `allow-same-origin`。
