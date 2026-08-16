import { CanvasStage } from './CanvasStage'
import { PrimitivesDemo } from './primitives/PrimitivesDemo'
import styles from './CanvasView.module.css'

interface Props {
  sectionId: string
  isActive?: boolean
}

// Bare pannable/zoomable canvas for a section, plus a temporary primitives
// demo (BaseObject + LineShape) to verify drag/resize/line-anchoring before
// real item types are built on top. See project memory for context.
export function CanvasView({ sectionId: _sectionId, isActive = true }: Props): JSX.Element {
  return (
    <div className={styles.canvasView}>
      <CanvasStage isActive={isActive}>
        <PrimitivesDemo />
      </CanvasStage>
    </div>
  )
}
