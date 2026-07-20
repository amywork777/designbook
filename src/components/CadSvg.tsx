// Deterministic placeholder geometry: a stylized isometric L-bracket whose
// proportions vary with `seed`, so each CAD iteration is visibly different.
// `mode="fea"` overlays a stress-color gradient.

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

export function CadSvg({ seed, mode = 'cad' }: { seed: number; mode?: 'cad' | 'fea' }) {
  const r = rng(seed)
  const baseW = 150 + r() * 50 // base plate width
  const baseD = 90 + r() * 30 // depth
  const faceH = 110 + r() * 40 // vertical face height
  const gusset = 30 + r() * 25

  // isometric projection helpers (x right-down, y left-down, z up)
  const ox = 190
  const oy = 210
  const px = (x: number, y: number, _z: number) => ox + (x - y) * 0.87
  const py = (x: number, y: number, z: number) => oy + (x + y) * 0.5 - z

  const P = (x: number, y: number, z: number) => `${px(x, y, z)},${py(x, y, z)}`

  const t = 12 // drawn wall thickness
  const faceFill = mode === 'fea' ? 'url(#feaGrad)' : '#8fb4d9'
  const topFill = mode === 'fea' ? 'url(#feaGradTop)' : '#b8d2ea'
  const sideFill = mode === 'fea' ? 'url(#feaGradSide)' : '#6d94bd'

  // bolt holes on vertical face (NEMA-style square pattern)
  const bc = Math.min(baseW, faceH) * 0.35
  const cx = baseW / 2
  const cz = faceH * 0.55
  const holes = [
    [cx - bc / 2, cz - bc / 2],
    [cx + bc / 2, cz - bc / 2],
    [cx - bc / 2, cz + bc / 2],
    [cx + bc / 2, cz + bc / 2],
  ]

  return (
    <svg viewBox="0 0 380 300" style={{ width: '100%', height: '100%', display: 'block' }}>
      <defs>
        <linearGradient id="feaGrad" x1="0" y1="1" x2="0.6" y2="0">
          <stop offset="0" stopColor="#1547c8" />
          <stop offset="0.45" stopColor="#19b56a" />
          <stop offset="0.75" stopColor="#f5c518" />
          <stop offset="1" stopColor="#e5484d" />
        </linearGradient>
        <linearGradient id="feaGradTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#19b56a" />
          <stop offset="1" stopColor="#1547c8" />
        </linearGradient>
        <linearGradient id="feaGradSide" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#1547c8" />
          <stop offset="1" stopColor="#f5c518" />
        </linearGradient>
      </defs>

      {/* base plate top */}
      <polygon
        points={`${P(0, 0, t)} ${P(baseW, 0, t)} ${P(baseW, baseD, t)} ${P(0, baseD, t)}`}
        fill={topFill} stroke="#33465c" strokeWidth="1.5"
      />
      {/* base plate front-right side */}
      <polygon
        points={`${P(baseW, 0, t)} ${P(baseW, baseD, t)} ${P(baseW, baseD, 0)} ${P(baseW, 0, 0)}`}
        fill={sideFill} stroke="#33465c" strokeWidth="1.5"
      />
      {/* base plate front-left side */}
      <polygon
        points={`${P(0, baseD, t)} ${P(baseW, baseD, t)} ${P(baseW, baseD, 0)} ${P(0, baseD, 0)}`}
        fill={faceFill} stroke="#33465c" strokeWidth="1.5"
      />

      {/* vertical face (motor face) rising from back edge */}
      <polygon
        points={`${P(0, 0, t)} ${P(baseW, 0, t)} ${P(baseW, 0, t + faceH)} ${P(0, 0, t + faceH)}`}
        fill={faceFill} stroke="#33465c" strokeWidth="1.5"
      />
      {/* face top edge */}
      <polygon
        points={`${P(0, 0, t + faceH)} ${P(baseW, 0, t + faceH)} ${P(baseW, t, t + faceH)} ${P(0, t, t + faceH)}`}
        fill={topFill} stroke="#33465c" strokeWidth="1.5"
      />
      {/* face right side */}
      <polygon
        points={`${P(baseW, 0, t)} ${P(baseW, t, t)} ${P(baseW, t, t + faceH)} ${P(baseW, 0, t + faceH)}`}
        fill={sideFill} stroke="#33465c" strokeWidth="1.5"
      />

      {/* gusset */}
      <polygon
        points={`${P(baseW, t, t)} ${P(baseW, t + gusset, t)} ${P(baseW, t, t + gusset * 1.6)}`}
        fill={sideFill} stroke="#33465c" strokeWidth="1.5"
      />

      {/* pilot bore + bolt holes on the face */}
      <ellipse
        cx={px(cx, 0, t + cz)} cy={py(cx, 0, t + cz)}
        rx={bc * 0.45} ry={bc * 0.45 * 0.92}
        fill={mode === 'fea' ? '#0b2f8a' : '#3d5a78'} stroke="#22384e" strokeWidth="1.5"
      />
      {holes.map(([hx, hz], i) => (
        <ellipse
          key={i}
          cx={px(hx, 0, t + hz)} cy={py(hx, 0, t + hz)}
          rx="6" ry="5.5"
          fill={mode === 'fea' ? '#0b2f8a' : '#3d5a78'} stroke="#22384e" strokeWidth="1.2"
        />
      ))}

      {/* slotted base holes */}
      <ellipse cx={px(baseW * 0.25, baseD * 0.6, t)} cy={py(baseW * 0.25, baseD * 0.6, t)} rx="14" ry="6" fill="#3d5a78" stroke="#22384e" />
      <ellipse cx={px(baseW * 0.75, baseD * 0.6, t)} cy={py(baseW * 0.75, baseD * 0.6, t)} rx="14" ry="6" fill="#3d5a78" stroke="#22384e" />

      {mode === 'fea' && (
        <g fontSize="10" fill="#4b5563" fontFamily="ui-monospace, monospace">
          <rect x="330" y="60" width="12" height="160" fill="url(#feaGradSide)" stroke="#94a3b8" strokeWidth="0.5" />
          <text x="326" y="52" textAnchor="start">MPa</text>
          <text x="346" y="68" >96</text>
          <text x="346" y="222">0</text>
        </g>
      )}
    </svg>
  )
}
