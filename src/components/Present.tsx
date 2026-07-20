import { useEffect, useState } from 'react'
import { PAGE_W, PAGE_H, STAGE_LABELS } from '../types'
import { useStore } from '../store'
import { BlockView } from './BlockView'

/** Fullscreen presentation mode — the notebook IS the deck. */
export function Present({ startIndex, onExit }: { startIndex: number; onExit: () => void }) {
  const { nb } = useStore()
  const [i, setI] = useState(Math.max(0, Math.min(startIndex, nb.pages.length - 1)))
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const fit = () => setScale(Math.min((window.innerWidth - 80) / PAGE_W, (window.innerHeight - 120) / PAGE_H))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') setI((x) => Math.min(x + 1, nb.pages.length - 1))
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setI((x) => Math.max(x - 1, 0))
      if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nb.pages.length, onExit])

  const page = nb.pages[i]
  if (!page) return null

  return (
    <div className="present" onClick={() => setI((x) => Math.min(x + 1, nb.pages.length - 1))}>
      <div className="present-page" style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})` }}>
        <span className="stage-badge">{STAGE_LABELS[page.stage]}</span>
        {page.blocks.map((b) => (
          <BlockView key={b.id} block={b} pageId={page.id} scale={scale} selected={false} onSelect={() => {}} readOnly />
        ))}
      </div>
      <div className="present-bar" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setI((x) => Math.max(x - 1, 0))}>‹</button>
        <span>
          {i + 1} / {nb.pages.length} — {page.title}
        </span>
        <button onClick={() => setI((x) => Math.min(x + 1, nb.pages.length - 1))}>›</button>
        <button className="present-exit" onClick={onExit}>Esc to exit</button>
      </div>
    </div>
  )
}
