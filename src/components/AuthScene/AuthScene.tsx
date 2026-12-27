import './AuthScene.css'

export default function AuthScene() {
  return (
    <div className="auth-scene" aria-hidden="true">
      <svg className="auth-mesh" viewBox="0 0 560 280" fill="none">
        <circle className="auth-ring auth-ring-a" cx="280" cy="140" r="52" />
        <circle className="auth-ring auth-ring-b" cx="280" cy="140" r="92" />
        <circle className="auth-ring auth-ring-c" cx="280" cy="140" r="128" />

        <path className="auth-wire" d="M280 140 L118 62" />
        <path className="auth-wire" d="M280 140 L442 54" />
        <path className="auth-wire" d="M280 140 L78 186" />
        <path className="auth-wire" d="M280 140 L482 196" />
        <path className="auth-wire" d="M280 140 L188 246" />
        <path className="auth-wire" d="M280 140 L392 238" />
        <path className="auth-wire" d="M118 62 L78 186" />
        <path className="auth-wire" d="M442 54 L482 196" />

        <path className="auth-flow auth-flow-a" d="M118 62 L280 140 L482 196" />
        <path className="auth-flow auth-flow-b" d="M442 54 L280 140 L188 246" />
        <path className="auth-flow auth-flow-c" d="M78 186 L280 140 L392 238" />

        <circle className="auth-node auth-node-1" cx="118" cy="62" r="4.5" />
        <circle className="auth-node auth-node-2" cx="442" cy="54" r="4.5" />
        <circle className="auth-node auth-node-3" cx="78" cy="186" r="4.5" />
        <circle className="auth-node auth-node-4" cx="482" cy="196" r="4.5" />
        <circle className="auth-node auth-node-5" cx="188" cy="246" r="4.5" />
        <circle className="auth-node auth-node-6" cx="392" cy="238" r="4.5" />
        <circle className="auth-halo" cx="280" cy="140" r="16" />
        <circle className="auth-core" cx="280" cy="140" r="6" />
      </svg>

      <div className="auth-chip auth-chip-think">
        <i />
        <i />
        <i />
      </div>

      <div className="auth-chip auth-chip-stream">
        <span className="auth-bar is-prompt" />
        <span className="auth-bar is-reply" />
        <span className="auth-bar is-reply is-mid" />
        <span className="auth-bar is-reply is-short" />
        <span className="auth-caret" />
      </div>
    </div>
  )
}
