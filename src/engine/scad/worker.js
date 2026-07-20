// OpenSCAD compile worker. Instances are single-use (Emscripten main() runs
// once), so a small pool is kept warm — a render should never wait on the
// 13MB module decode. Refills happen AFTER a result posts, never before.
// Live slider drags flood this worker, so only the newest waiting job
// survives, and finished geometry is cached: dragging back over a value
// you've already seen is instant.
import { createOpenSCAD } from 'openscad-wasm'

const pool = [createOpenSCAD(), createOpenSCAD()]
const take = () => pool.shift() ?? createOpenSCAD()
const refill = () => {
  while (pool.length < 2) pool.push(createOpenSCAD())
}

const cache = new Map() // code -> stl, LRU
function cacheGet(code) {
  if (!cache.has(code)) return null
  const v = cache.get(code)
  cache.delete(code)
  cache.set(code, v)
  return v
}
function cachePut(code, stl) {
  cache.set(code, stl)
  if (cache.size > 40) cache.delete(cache.keys().next().value)
}

let running = false
let queued = null // newest wins; intermediate drag frames are dropped

async function run(job) {
  running = true
  try {
    const scad = await take()
    try {
      const stl = await scad.renderToStl(job.code)
      cachePut(job.code, stl)
      self.postMessage({ id: job.id, stl })
    } catch (err) {
      self.postMessage({ id: job.id, error: String(err?.message || err) })
    } finally {
      refill()
    }
  } finally {
    running = false
    if (queued) {
      const next = queued
      queued = null
      run(next)
    }
  }
}

self.onmessage = (e) => {
  const job = e.data
  const hit = cacheGet(job.code)
  if (hit) {
    self.postMessage({ id: job.id, stl: hit })
    return
  }
  if (running) {
    queued = job
    return
  }
  run(job)
}
