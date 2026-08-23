import { Minus, CornerDownRight, Spline } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './Toolbar.module.css'

const STYLES = [
  { style: 'straight' as const, label: 'Straight Line', icon: Minus },
  { style: 'elbow' as const, label: 'Elbow Connector', icon: CornerDownRight },
  { style: 'curved' as const, label: 'Curved Line', icon: Spline }
]

export function ConnectorToolbar(): JSX.Element {
  const armedTool = useUiStore((s) => s.armedTool)
  const setArmedTool = useUiStore((s) => s.setArmedTool)

  return (
    <div className={styles.toolbar}>
      {STYLES.map(({ style, label, icon: Icon }) => {
        const isActive = armedTool?.kind === 'connector' && armedTool.style === style
        return (
          <button
            key={style}
            className={`${styles.toolButton} ${isActive ? styles.toolButtonActive : ''}`}
            onClick={() => setArmedTool(isActive ? null : { kind: 'connector', style })}
            title={label}
            aria-label={label}
          >
            <Icon size={16} />
          </button>
        )
      })}
    </div>
  )
}
