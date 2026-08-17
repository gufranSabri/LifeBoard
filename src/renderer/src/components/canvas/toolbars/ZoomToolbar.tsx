import { Minus, Plus } from 'lucide-react'
import styles from './ZoomToolbar.module.css'

interface Props {
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onReset: () => void
}

export function ZoomToolbar({ scale, onZoomIn, onZoomOut, onReset }: Props): JSX.Element {
  return (
    <div className={styles.toolbar}>
      <button className={styles.iconButton} onClick={onZoomOut} title="Zoom out" aria-label="Zoom out">
        <Minus size={14} />
      </button>
      <button
        className={styles.readout}
        onClick={onReset}
        title="Reset zoom to 100%"
        aria-label="Reset zoom to 100%"
      >
        {Math.round(scale * 100)}%
      </button>
      <button className={styles.iconButton} onClick={onZoomIn} title="Zoom in" aria-label="Zoom in">
        <Plus size={14} />
      </button>
    </div>
  )
}
