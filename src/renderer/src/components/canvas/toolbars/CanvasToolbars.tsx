import { ItemToolbar } from './ItemToolbar'
import { ConnectorToolbar } from './ConnectorToolbar'
import { HistoryToolbar } from './HistoryToolbar'
import styles from './CanvasToolbars.module.css'

interface Props {
  sectionId: string
}

export function CanvasToolbars({ sectionId }: Props): JSX.Element {
  return (
    <>
      <div className={styles.topLeftStack}>
        <ItemToolbar />
        <ConnectorToolbar />
      </div>
      <div className={styles.topRight}>
        <HistoryToolbar sectionId={sectionId} />
      </div>
    </>
  )
}
