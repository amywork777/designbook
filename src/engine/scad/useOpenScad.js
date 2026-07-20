import { useCallback, useEffect, useRef, useState } from 'react'

// Wraps the compile worker: render(code) -> STL string. Only the latest
// request wins; stale results are dropped.
export function useOpenScad() {
  const workerRef = useRef(null)
  const seqRef = useRef(0)
  const [stl, setStl] = useState(null)
  const [rendering, setRendering] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const { id, stl: result, error: err } = e.data
      if (id !== seqRef.current) return // stale
      setRendering(false)
      if (err) {
        setError(err)
      } else {
        setError(null)
        setStl(result)
      }
    }
    workerRef.current = worker
    return () => worker.terminate()
  }, [])

  const render = useCallback((code) => {
    if (!code?.trim() || !workerRef.current) return
    seqRef.current += 1
    setRendering(true)
    setError(null)
    workerRef.current.postMessage({ id: seqRef.current, code })
  }, [])

  return { stl, rendering, error, render }
}
