import { useEffect } from 'react'
// Engine (untyped JS): useOpenScad() → { stl, rendering, error, render(code) }; Preview3D default export.
import { useOpenScad } from '../engine/scad/useOpenScad.js'
import Preview3D from '../engine/viewer/Preview3D.jsx'

/** Compile a block's OpenSCAD source to STL and render it. */
export function CadPreview({ scad }: { scad: string }) {
  const { stl, rendering, error, render } = useOpenScad()

  // Recompile whenever the source changes. `render` is stable across renders.
  useEffect(() => {
    if (scad) render(scad)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scad])

  const statusText = error ? `Error: ${error}` : rendering ? 'Compiling…' : ''
  // Preview3D only surfaces statusText while `busy`; useOpenScad sets rendering=false
  // when it reports an error, so include `error` in busy or the failure is silent.
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Preview3D stl={stl} busy={rendering || !!error} statusText={statusText} referenceGeometry={undefined} onLoadReference={() => {}} captureRef={undefined} />
    </div>
  )
}
