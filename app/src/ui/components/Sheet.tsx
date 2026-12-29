import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './bits'

/** A panel over the page: from the bottom on a phone, in the middle on a desktop. Escape, a tap outside and the button close it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  // The browser keeps the focus inside and gives it back afterwards.
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close() }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === ref.current) onClose() }}
      className="rise mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[18px] bg-panel text-ink backdrop:bg-black/60 wide:m-auto wide:max-w-md wide:rounded-[18px]">
      <div className="safe-b px-[18px] pt-3">
        <header className="flex items-center justify-between"><h2 className="card-title">{title}</h2><button type="button" className="icon-btn -mr-2.5" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  )
}
