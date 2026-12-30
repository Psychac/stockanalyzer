import { useRef, useState, type PointerEvent, type ReactNode } from 'react'

/** Below this many pixels it is still a tap; from the second on, letting go removes. */
const STARTS = 10
const REMOVES = 96

/** Swipe a row left with a finger to remove it. Up and down still scrolls the page. A mouse uses the star on the stock's page. */
export function SwipeRow({ onRemove, children }: { onRemove: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0)
  const from = useRef<number | null>(null)
  const swiped = useRef(false)
  const end = (e: PointerEvent, remove: boolean) => {
    if (from.current === null) return
    const far = from.current - e.clientX >= REMOVES
    from.current = null
    setDx(0)
    if (remove && swiped.current && far) onRemove()
  }
  return (
    <div className="relative -mx-[18px] overflow-hidden">
      {dx < 0 && <span aria-hidden className={`absolute inset-0 flex items-center justify-end px-[18px] text-sm font-semibold ${dx <= -REMOVES ? 'bg-down text-panel' : 'bg-soft text-mute'}`}>Remove</span>}
      <div
        className={`relative touch-pan-y bg-panel px-[18px] ${dx === 0 ? 'transition-transform' : ''}`} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={e => { swiped.current = false; from.current = e.pointerType === 'touch' ? e.clientX : null }}
        onPointerMove={e => {
          if (from.current === null) return
          const d = e.clientX - from.current
          if (!swiped.current && Math.abs(d) < STARTS) return
          if (!swiped.current) e.currentTarget.setPointerCapture(e.pointerId)
          swiped.current = true
          setDx(Math.min(0, d))
        }}
        onPointerUp={e => end(e, true)} onPointerCancel={e => end(e, false)}
        // The end of a swipe must not open the stock.
        onClickCapture={e => { if (swiped.current) { swiped.current = false; e.stopPropagation(); e.preventDefault() } }}
      >{children}</div>
    </div>
  )
}
