import './BrandMark.css'
interface BrandMarkProps {
  size?: number
  className?: string
}

/**
 * 品牌标识：开口方框取自「匠」的外廓，框内一粒火花。
 * 用图形而不是单字，小尺寸下也保持清晰。
 */
export default function BrandMark({ size = 40, className }: BrandMarkProps) {
  const icon = Math.round(size * 0.66)

  return (
    <span
      className={className ? `brand-mark ${className}` : 'brand-mark'}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor">
        <path d="M5.4 5h10.2c.9 0 1.6.6 1.6 1.6V7.6H6.8v8.8h10.4v1c0 1-.7 1.6-1.6 1.6H5.4c-.9 0-1.6-.6-1.6-1.6V6.6c0-1 .7-1.6 1.6-1.6z" />
        <path d="M12.2 8.2 13.05 11.35 16.15 12.05 13.05 12.75 12.2 15.9 11.35 12.75 8.25 12.05 11.35 11.35z" />
      </svg>
    </span>
  )
}
