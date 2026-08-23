import { ItemToolbar } from './ItemToolbar'
import { ConnectorToolbar } from './ConnectorToolbar'
import { HistoryToolbar } from './HistoryToolbar'
import styles from './CanvasToolbars.module.css'

interface Props {
  boardId: string
}

export function CanvasToolbars({ boardId }: Props): JSX.Element {
  return (
    <>
      <div className={styles.topLeftStack}>
        <ItemToolbar />
        <ConnectorToolbar />
      </div>
      <div className={styles.topRight}>
        <HistoryToolbar boardId={boardId} />
      </div>
    </>
  )
}
