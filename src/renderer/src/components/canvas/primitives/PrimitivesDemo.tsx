import { useState } from 'react'
import { Text } from 'react-konva'
import { BaseObject } from './BaseObject'
import { LineShape, type LineStyle } from './LineShape'

interface Box {
  id: string
  x: number
  y: number
  w: number
  h: number
  label: string
}

const INITIAL_BOXES: Box[] = [
  { id: 'a', x: 80, y: 80, w: 160, h: 100, label: 'Box A' },
  { id: 'b', x: 420, y: 260, w: 160, h: 100, label: 'Box B' },
  { id: 'c', x: 200, y: 420, w: 160, h: 100, label: 'Box C' }
]

const CONNECTIONS: { from: string; to: string; style: LineStyle }[] = [
  { from: 'a', to: 'b', style: 'straight' },
  { from: 'b', to: 'c', style: 'elbow' },
  { from: 'a', to: 'c', style: 'curved' }
]

// TEMPORARY: proves BaseObject (drag/resize/border) and LineShape
// (straight/curved/elbow, auto-anchored to live object rects) work
// together before real item types are built on top. Remove once verified.
export function PrimitivesDemo(): JSX.Element {
  const [boxes, setBoxes] = useState<Box[]>(INITIAL_BOXES)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  function updateBox(id: string, patch: Partial<Box>): void {
    setBoxes((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  }

  return (
    <>
      {CONNECTIONS.map((c) => (
        <LineShape
          key={`${c.from}-${c.to}`}
          from={{ objectId: c.from }}
          to={{ objectId: c.to }}
          style={c.style}
        />
      ))}

      {boxes.map((box) => (
        <BaseObject
          key={box.id}
          id={box.id}
          x={box.x}
          y={box.y}
          w={box.w}
          h={box.h}
          selected={selectedId === box.id}
          fill="rgba(0, 122, 204, 0.08)"
          onSelect={() => setSelectedId(box.id)}
          onDragEnd={(x, y) => updateBox(box.id, { x, y })}
          onResize={(x, y, w, h) => updateBox(box.id, { x, y, w, h })}
        >
          <Text
            text={box.label}
            width={box.w}
            height={box.h}
            align="center"
            verticalAlign="middle"
            fill="#969696"
            fontSize={13}
            listening={false}
          />
        </BaseObject>
      ))}
    </>
  )
}
