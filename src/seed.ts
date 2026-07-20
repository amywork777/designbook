// Demo notebook: a motor mount bracket, showing the full pipeline
// context -> requirements -> sketch -> planning -> CAD -> FEA -> CAM.

import type { Notebook } from './types'
import { uid } from './types'

export function seedNotebook(): Notebook {
  const now = Date.now()
  return {
    id: uid('nb_'),
    title: 'Motor Mount Bracket — NEMA 23 gantry',
    planningApproved: true,
    chat: [
      {
        id: uid('m_'),
        role: 'ai',
        text: 'Welcome back. I re-read all pages — the planning doc is approved and CAD v3 is marked final. Change anything upstream and I’ll flag what needs regeneration.',
        createdAt: now,
      },
    ],
    pages: [
      {
        id: uid('pg_'),
        title: 'Context',
        stage: 'context',
        blocks: [
          {
            id: uid('b_'),
            kind: 'image',
            x: 48, y: 72, w: 360, h: 260,
            title: 'Photo: existing gantry plate',
            body: 'Part photographed with ruler for scale.\nMounting face is the anodized plate, left side.',
          },
          {
            id: uid('b_'),
            kind: 'datasheet',
            x: 448, y: 72, w: 380, h: 300,
            title: 'Datasheet: NEMA 23 stepper (57BYGH)',
            body: 'Frame: NEMA 23\nBody diameter: 57 mm\nPilot boss: 38.1 mm dia × 1.6 mm\nBolt circle: 47.14 mm, 4× M5\nShaft: 8 mm dia × 21 mm\nMass: 1.05 kg\nHolding torque: 1.9 Nm',
          },
          {
            id: uid('b_'),
            kind: 'reference',
            x: 868, y: 72, w: 360, h: 200,
            title: 'Reference: McMaster 8961T21 bracket',
            body: 'Close but wrong bolt pattern for our plate.\nGood wall/gusset proportions to copy.\nSteel, 3 mm wall.',
          },
          {
            id: uid('b_'),
            kind: 'note',
            x: 448, y: 420, w: 380, h: 160,
            title: 'Why we’re redesigning',
            body: 'Old printed mount cracked at the top bolt hole after ~3 weeks.\nSuspect resonance + undersized wall. See test result on Requirements page.',
          },
          {
            id: uid('b_'),
            kind: 'supplier',
            x: 868, y: 320, w: 360, h: 140,
            title: 'Supplier: Misumi HBLFSN6 (rail side)',
            body: 'Mating extrusion bracket — our part must clear its 20 mm flange.',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'Requirements',
        stage: 'requirements',
        blocks: [
          {
            id: uid('b_'),
            kind: 'note',
            x: 48, y: 72, w: 380, h: 220,
            title: 'Requirements',
            body: '• Must hold 10 kg payload at 120 mm cantilever\n• Must fit NEMA 23 bolt circle 47.14 mm, 4× M5\n• Wall thickness at least 2 mm\n• Envelope max 80 × 80 × 60 mm\n• Factor of safety ≥ 2.5\n• Quantity: 4 units (one per gantry corner)',
          },
          {
            id: uid('b_'),
            kind: 'test',
            x: 468, y: 72, w: 380, h: 200,
            title: 'Test: old mount failure',
            body: 'Cyclic load test, 8 kg at 100 mm.\nFailed at 41k cycles — crack initiated at top bolt hole.\nConclusion: need fillets ≥ 3 mm at bolt bosses.',
          },
          {
            id: uid('b_'),
            kind: 'aiqa',
            x: 48, y: 332, w: 380, h: 170,
            title: 'AI asked: material?',
            body: 'What material are you planning? It changes wall thickness and FEA assumptions.\n---\nAluminum 6061-T6, CNC milled. We have plate stock.',
          },
          {
            id: uid('b_'),
            kind: 'aiqa',
            x: 468, y: 332, w: 380, h: 170,
            title: 'AI asked: load direction?',
            body: 'Is the 10 kg load static or does it see the rapid-move accelerations?\n---\nAdd 2g vertical acceleration during rapids, so design to 30 kg-equivalent (≈ 300 N).',
          },
          {
            id: uid('b_'),
            kind: 'calc',
            x: 888, y: 72, w: 340, h: 260,
            title: 'Calc: bending at root',
            body: 'M = 300 N × 0.12 m = 36 Nm\nZ required = M / (σ_yield/FOS)\n  = 36 / (276e6/2.5) = 326 mm³\n3 mm wall box section gives Z ≈ 410 mm³ ✓\n→ wall thickness 3 mm (min 2 mm satisfied)',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'Sketch',
        stage: 'sketch',
        blocks: [
          {
            id: uid('b_'),
            kind: 'sketch',
            x: 48, y: 72, w: 640, h: 460,
            title: 'FBD + rough geometry',
            body: 'L-bracket, motor on vertical face.\n300 N down at 120 mm → 36 Nm moment at root.\nGussets both sides, 3 mm.\nKeep 20 mm clearance to Misumi flange (see Context).',
          },
          {
            id: uid('b_'),
            kind: 'note',
            x: 728, y: 72, w: 500, h: 200,
            title: 'Decisions on this sketch',
            body: '• Gussets outside, so the motor face stays flat\n• Slotted base holes (±2 mm belt-tension adjust)\n• Fillet 3 mm minimum everywhere (from test result, p2)',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'Planning Doc',
        stage: 'planning',
        blocks: [
          {
            id: uid('b_'),
            kind: 'planningdoc',
            x: 48, y: 60, w: 780, h: 620,
            title: 'Planning doc (approved)',
            body: 'PLANNING DOC — Motor Mount Bracket\n\nLOADS & STRUCTURAL\n• 300 N equivalent at 120 mm cantilever (10 kg × 2g + static)   [p2 · AI Q&A + Requirements]\n• Factor of safety ≥ 2.5   [p2 · Requirements]\n• Fillets ≥ 3 mm at bolt bosses   [p2 · Test Result]\n\nGEOMETRY & ENVELOPE\n• Envelope max 80 × 80 × 60 mm   [p2 · Requirements]\n• Wall thickness 3 mm (calc-driven; ≥ 2 mm required)   [p2 · Calculation]\n• Clear 20 mm Misumi flange   [p1 · Supplier Link]\n\nINTERFACES\n• NEMA 23: bolt circle 47.14 mm 4× M5, pilot 38.1 mm   [p1 · Datasheet]\n• Slotted base holes ±2 mm   [p3 · Note]\n\nMATERIAL & PROCESS\n• Al 6061-T6, CNC milled, qty 4   [p2 · AI Q&A]',
          },
          {
            id: uid('b_'),
            kind: 'note',
            x: 868, y: 60, w: 360, h: 180,
            title: 'Approval',
            body: 'Reviewed 2026-07-14. Approved for CAD generation.\n— Amy',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'CAD',
        stage: 'cad',
        blocks: [
          {
            id: uid('b_'),
            kind: 'cad',
            x: 48, y: 72, w: 720, h: 520,
            title: 'Bracket geometry',
            body: 'Derived from planning doc.\nL-bracket, 3 mm wall, twin gussets, NEMA 23 pattern.',
            iterations: [
              { version: 1, status: 'rejected', note: 'Wall came out 2 mm — below calc. Rejected.', createdAt: now - 86400e3 * 4, seed: 11 },
              { version: 2, status: 'rejected', note: 'Didn’t clear the Misumi flange (p1). Rejected.', createdAt: now - 86400e3 * 2, seed: 27 },
              { version: 3, status: 'final', note: 'Meets all constraints. Final.', createdAt: now - 86400e3, seed: 42 },
            ],
          },
          {
            id: uid('b_'),
            kind: 'note',
            x: 808, y: 72, w: 420, h: 220,
            title: 'Why 3 mm wall?',
            body: 'Traceability example: flip to p2 — the calc block derives 3 mm from the 300 N load and FOS 2.5; the test result explains the 3 mm fillets. Nothing here is arbitrary.',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'FEA',
        stage: 'fea',
        blocks: [
          {
            id: uid('b_'),
            kind: 'fea',
            x: 48, y: 72, w: 640, h: 440,
            title: 'Static study — 300 N @ 120 mm',
            body: 'FEA INTERPRETATION (simulated)\nApplied: 300 N at 120 mm cantilever [p2]\nMaterial: Al 6061-T6 [p2]\nPeak von Mises 96 MPa at inner fillet → FOS 2.9 ✓\nMax deflection 0.14 mm at motor face.',
          },
        ],
      },
      {
        id: uid('pg_'),
        title: 'CAM',
        stage: 'cam',
        blocks: [
          {
            id: uid('b_'),
            kind: 'cam',
            x: 48, y: 72, w: 640, h: 380,
            title: '3-axis milling plan',
            body: 'Stock: 80 × 80 × 65 mm Al 6061 plate\nOp1: face + adaptive clear, 10 mm 3FL, 12k rpm\nOp2: bores + bolt circle, 5 mm 2FL\nOp3: flip, back face + slots\nEst. cycle: 34 min/part × 4 parts',
          },
          {
            id: uid('b_'),
            kind: 'note',
            x: 728, y: 72, w: 500, h: 200,
            title: 'Outputs',
            body: 'For manufacturing: STEP + 2D drawing (GD&T) + this page.\nFor supplier: spec sheet + notebook link (“here’s why”).\nFor stakeholders: hit Present ▶ — the notebook IS the deck.',
          },
        ],
      },
    ],
  }
}
