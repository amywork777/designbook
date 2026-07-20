import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'

export default function Preview3D({ stl, busy, statusText, referenceGeometry, onLoadReference, captureRef }) {
  const mountRef = useRef(null)
  const sceneRef = useRef(null)
  const fileRef = useRef(null)

  // scene setup, once
  useEffect(() => {
    const mount = mountRef.current
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#151920')

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000)
    camera.position.set(120, 90, 120)

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    mount.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true

    scene.add(new THREE.HemisphereLight(0xdde3ec, 0x1a1f28, 1.1))
    const key = new THREE.DirectionalLight(0xffffff, 1.4)
    key.position.set(80, 140, 60)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0x6fc3df, 0.3)
    fill.position.set(-90, 40, -70)
    scene.add(fill)

    const grid = new THREE.GridHelper(400, 40, 0x2c3440, 0x1d232d)
    scene.add(grid)

    let raf
    const tick = () => {
      raf = requestAnimationFrame(tick)
      controls.update()
      renderer.render(scene, camera)
    }
    tick()

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth
      const h = mount.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    })
    ro.observe(mount)

    sceneRef.current = { scene, camera, controls, renderer, mesh: null, refMesh: null }
    return () => {
      if (captureRef) captureRef.current = null
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
      sceneRef.current = null
    }
  }, [])

  // load generated STL when it changes
  useEffect(() => {
    const ctx = sceneRef.current
    if (!ctx || !stl) return
    const buffer = new TextEncoder().encode(stl).buffer
    let geometry
    try {
      geometry = new STLLoader().parse(buffer)
    } catch (err) {
      console.error('STL parse failed:', err)
      return
    }
    geometry.computeVertexNormals()
    geometry.center()
    geometry.computeBoundingSphere()
    const radius = geometry.boundingSphere?.radius || 50

    if (ctx.mesh) {
      ctx.scene.remove(ctx.mesh)
      ctx.mesh.geometry.dispose()
      ctx.mesh.material.dispose()
    }
    const material = new THREE.MeshStandardMaterial({
      color: 0x9fb2c8,
      metalness: 0.15,
      roughness: 0.7,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(geometry, material)
    // CAD is z-up, the viewer is y-up: lay the part down the way it was
    // modeled (a plate lies flat, an enclosure opens upward), then rest it
    // on the grid using its rotated extent.
    geometry.computeBoundingBox()
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = -geometry.boundingBox.min.z
    ctx.scene.add(mesh)
    ctx.mesh = mesh

    // frame the camera on it
    const d = radius * 2.4
    ctx.camera.position.set(d, d * 0.75, d)
    ctx.controls.target.set(0, radius * 0.4, 0)
    ctx.controls.update()

    // let the app photograph the part (two three-quarter views) for the
    // AI's own review — renders explicitly so the buffer is never stale
    if (captureRef) {
      captureRef.current = () => {
        const { renderer, scene, camera, controls } = ctx
        if (!renderer.domElement.width || renderer.domElement.width < 50) return null
        const saved = camera.position.clone()
        const shots = []
        for (const [x, z] of [[d, d], [-d, -d]]) {
          camera.position.set(x, d * 0.75, z)
          camera.lookAt(controls.target)
          renderer.render(scene, camera)
          shots.push(renderer.domElement.toDataURL('image/jpeg', 0.85))
        }
        camera.position.copy(saved)
        camera.lookAt(controls.target)
        renderer.render(scene, camera)
        return shots
      }
    }
  }, [stl])

  // ghost mesh for uploaded reference geometry
  useEffect(() => {
    const ctx = sceneRef.current
    if (!ctx) return
    if (ctx.refMesh) {
      ctx.scene.remove(ctx.refMesh)
      ctx.refMesh.geometry.dispose()
      ctx.refMesh.material.dispose()
      ctx.refMesh = null
    }
    if (!referenceGeometry) return
    const geometry = referenceGeometry.clone()
    geometry.userData = referenceGeometry.userData
    if (!referenceGeometry.userData?.pointCloud) geometry.computeVertexNormals()
    geometry.center()
    geometry.computeBoundingBox()
    const isCloud = referenceGeometry.userData?.pointCloud
    const material = isCloud
      ? new THREE.PointsMaterial({ color: 0xe2c178, size: 1.2, transparent: true, opacity: 0.55 })
      : new THREE.MeshStandardMaterial({
          color: 0xe2c178,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          flatShading: true,
        })
    const mesh = isCloud ? new THREE.Points(geometry, material) : new THREE.Mesh(geometry, material)
    mesh.rotation.x = -Math.PI / 2 // CAD z-up → viewer y-up, same as the part
    mesh.position.y = -geometry.boundingBox.min.z
    // park it beside the origin so it reads as "the thing to interface with"
    const width = geometry.boundingBox.max.x - geometry.boundingBox.min.x
    mesh.position.x = -width * 0.75
    ctx.scene.add(mesh)
    ctx.refMesh = mesh
  }, [referenceGeometry])

  function downloadStl() {
    const blob = new Blob([stl], { type: 'model/stl' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sketchcad.stl'
    a.click()
    URL.revokeObjectURL(url)
  }

  const chip = {
    background: 'rgba(16, 19, 24, 0.75)',
    border: '1px solid var(--edge)',
    color: 'var(--ink-muted)',
    fontFamily: 'var(--sans)',
    fontSize: 11,
  }

  return (
    <div ref={mountRef} className="relative h-full w-full overflow-hidden">
      {!stl && !busy && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p style={{ color: 'var(--ink-faint)' }}>Describe or sketch a part, then Make it.</p>
        </div>
      )}
      {busy && (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <span
            className="inline-block h-2 w-2 animate-pulse rounded-full"
            style={{ background: 'var(--force)' }}
          />
          <span style={{ color: 'var(--ink-muted)', fontFamily: 'var(--sans)', fontSize: 11 }}>
            {statusText}
          </span>
        </div>
      )}
      <div className="absolute right-3 top-3 flex gap-2">
        <button className="rounded px-2 py-1" style={chip} onClick={() => fileRef.current?.click()}>
          reference cad
        </button>
        {stl && (
          <button className="rounded px-2 py-1" style={chip} onClick={downloadStl}>
            stl ⤓
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".stl,.step,.stp,.iges,.igs,.ply,.obj"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onLoadReference(file)
          e.target.value = ''
        }}
      />
    </div>
  )
}
