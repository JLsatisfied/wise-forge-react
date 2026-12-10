import type { ReactNode } from 'react'
import {
  BulbOutlined,
  CodeOutlined,
  EditOutlined,
  ReadOutlined
} from '@ant-design/icons'
import BrandMark from '@/components/BrandMark'

interface Suggestion {
  icon: ReactNode
  title: string
  desc: string
  prompt: string
}

const SUGGESTIONS: Suggestion[] = [
  {
    icon: <EditOutlined />,
    title: '润色文字',
    desc: '让表达更专业、更简洁',
    prompt: '帮我润色下面这段话，让它更专业、更简洁：\n\n'
  },
  {
    icon: <CodeOutlined />,
    title: '解读代码',
    desc: '解释逻辑并指出潜在问题',
    prompt: '请解释下面这段代码的作用，并指出潜在问题：\n\n```ts\n\n```'
  },
  {
    icon: <ReadOutlined />,
    title: '制定计划',
    desc: '把目标拆成可执行的步骤',
    prompt: '帮我制定一份为期 7 天的 TypeScript 学习计划，每天安排 1 小时，从基础到进阶。'
  },
  {
    icon: <BulbOutlined />,
    title: '头脑风暴',
    desc: '一起想点子、找方向',
    prompt: '我准备做一个 AI 效率工具，请帮我头脑风暴 10 个有差异化的产品方向，并简要说明每个方向的用户价值。'
  }
]

interface WelcomeProps {
  userName?: string
  onPick: (prompt: string) => void
}

export default function Welcome({ userName, onPick }: WelcomeProps) {
  const name = userName?.trim() || '朋友'

  return (
    <div className="welcome">
      <div className="welcome-hero">
        <div className="welcome-orb">
          <BrandMark size={56} />
        </div>
        <h1>
          你好，{name}
          <br />
          今天想聊点什么？
        </h1>
        <p>我可以陪你写作、编程、分析问题。点下面的例子会先填进输入框。</p>
      </div>

      <div className="welcome-grid">
        {SUGGESTIONS.map((item) => (
          <button
            key={item.title}
            type="button"
            className="welcome-card"
            onClick={() => onPick(item.prompt)}
          >
            <span className="welcome-card-icon">{item.icon}</span>
            <span className="welcome-card-text">
              <strong>{item.title}</strong>
              <small>{item.desc}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
