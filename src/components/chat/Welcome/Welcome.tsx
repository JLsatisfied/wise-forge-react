import './Welcome.css'
import type { ReactNode } from 'react'
import {
  BulbOutlined,
  CodeOutlined,
  EditOutlined,
  ReadOutlined
} from '@ant-design/icons'
import BrandMark from '@/components/BrandMark/BrandMark'
import { useI18n } from '@/i18n/useI18n'
import type { Copy } from '@/i18n/copy'

interface Suggestion {
  icon: ReactNode
  title: string
  desc: string
  prompt: string
}

function suggestionsOf(t: Copy): Suggestion[] {
  return [
    {
      icon: <EditOutlined />,
      title: t.suggestPolish,
      desc: t.suggestPolishDesc,
      prompt: t.suggestPolishPrompt
    },
    {
      icon: <CodeOutlined />,
      title: t.suggestCode,
      desc: t.suggestCodeDesc,
      prompt: t.suggestCodePrompt
    },
    {
      icon: <ReadOutlined />,
      title: t.suggestPlan,
      desc: t.suggestPlanDesc,
      prompt: t.suggestPlanPrompt
    },
    {
      icon: <BulbOutlined />,
      title: t.suggestIdeas,
      desc: t.suggestIdeasDesc,
      prompt: t.suggestIdeasPrompt
    }
  ]
}

interface WelcomeProps {
  userName?: string
  onPick: (prompt: string) => void
}

export default function Welcome({ userName, onPick }: WelcomeProps) {
  const { t } = useI18n()
  const name = userName?.trim() || t.friend

  return (
    <div className="welcome">
      <div className="welcome-hero">
        <div className="welcome-orb">
          <BrandMark size={56} />
        </div>
        <h1>
          {t.welcomeHello(name)}
          <br />
          {t.welcomeAsk}
        </h1>
        <p>{t.welcomeLead}</p>
      </div>

      <div className="welcome-grid">
        {suggestionsOf(t).map((item) => (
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
