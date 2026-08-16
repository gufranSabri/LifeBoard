import { Bell, Calendar, LayoutGrid, Sparkles, SettingsIcon } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './Header.module.css'

export function Header(): JSX.Element {
  const activePanel = useUiStore((s) => s.activePanel)
  const togglePanel = useUiStore((s) => s.togglePanel)

  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <div className={styles.logo}>
          <LayoutGrid size={18} strokeWidth={2.25} />
        </div>
        <span className={styles.title}>LifeBoard</span>
      </div>

      <div className={styles.right}>
        <HeaderButton
          label="Calendar"
          active={activePanel === 'calendar'}
          onClick={() => togglePanel('calendar')}
        >
          <Calendar size={17} />
        </HeaderButton>
        <HeaderButton
          label="Notifications"
          active={activePanel === 'notifications'}
          onClick={() => togglePanel('notifications')}
        >
          <Bell size={17} />
        </HeaderButton>
        <HeaderButton
          label="AI Assistant"
          active={activePanel === 'chat'}
          onClick={() => togglePanel('chat')}
        >
          <Sparkles size={17} />
        </HeaderButton>
        <HeaderButton
          label="Settings"
          active={activePanel === 'settings'}
          onClick={() => togglePanel('settings')}
        >
          <SettingsIcon size={17} />
        </HeaderButton>
      </div>
    </header>
  )
}

function HeaderButton({
  children,
  label,
  active,
  onClick
}: {
  children: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      className={`${styles.iconButton} ${active ? styles.iconButtonActive : ''}`}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  )
}
