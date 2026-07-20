# sketchcad Integration — P2 (FBD Sketch Editor) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make designbook's `sketch` block a real free-body-diagram: a read-only preview in the block, an "Edit sketch ⤢" button that opens the vendored `SketchCanvas` fullscreen, and those drawn elements fed into CAD generation (replacing P1's empty-elements placeholder).

**Architecture:** The sketch block stores its FBD as typed `SketchData` on `block.data`. A read-only `SketchPreview` renders the elements to a `<canvas>` via the engine's `drawElement`. A fullscreen `SketchEditor` modal (mirroring `Present.tsx`) owns `elements`/`tool`/`selectedId` state, renders a toolbar from the engine's `TOOLS`, mounts `SketchCanvas`, and on **Done** saves elements back to `block.data` via `update-block`. Because `SketchCanvas` registers global keydown/paste listeners (self-cleaning in `useEffect`), it is mounted **only while the modal is open**, so it never fights designbook's own shortcuts.

**Tech Stack:** React 19, TypeScript, the vendored JS engine (`src/engine/canvas/SketchCanvas.jsx`, `draw.js`, `model.js`), Vercel, vitest.

**Reference:** design spec `docs/superpowers/specs/2026-07-19-sketchcad-engine-integration-design.md` (§1, §8 P2); P0+P1 plan `docs/superpowers/plans/2026-07-19-sketchcad-integration-p0-p1.md` (this builds on it — `CadData`, `notebook-to-sketch`, `BlockView`).

## Global Constraints

- Engine is untyped JS; only `src/integration/*.ts` and the new `.tsx` components are TypeScript. Import engine modules with their `.js`/`.jsx` extensions.
- Repo style: 2-space indent, NO semicolons in TS/TSX.
- Reducer stays pure/synchronous; the existing `update-block` action already spreads `patch` (so `patch: { data }` persists) — do NOT add a new action.
- **`SketchCanvas` minimal working props** (verified): real state `elements`/`onChange`, `tool`/`onToolChange`, `selectedId`/`onSelect`; **`onCursor={() => {}}` is mandatory** (fired on every pointermove, not optional-chained). Omit `snap`, `onViewport`, `onReferenceFile`, and all sticky/suggestion/fea props (defaulted).
- `SketchCanvas` renders NO toolbar — the host renders tool buttons from `TOOLS` (`src/engine/model.js`: `[{id,label,key}]`, ids: select, pen, rect, circle, line, force, fixed, pinned, roller, dimension, text).
- The modal must NOT bind Escape (the canvas's own window Escape handler clears draft/selection and resets the tool, and does not `stopPropagation`); close via explicit Done/Cancel buttons only.
- `drawElement(ctx, el)` is the whole preview contract — no viewport arg; the caller sets the `ctx` transform (element coords are world space, 1px=1mm, y-down). Image elements render a gray placeholder if no `images` map is passed (fine for P2).
- Every task ends with `npm run build` (`tsc -b && vite build`) green and `npm test` green for touched tests.
- Work on branch `sketchcad-integration` off `main` (or a fresh `p2-sketch-editor` branch off `main`).

## File Structure

**Created:**
- `src/components/SketchPreview.tsx` — read-only canvas render of an elements array (+ a `boundsOf` helper)
- `src/components/SketchEditor.tsx` — fullscreen modal: toolbar + `SketchCanvas` + Done/Cancel
- `src/integration/__tests__/sketch-preview.test.ts` — `boundsOf` unit tests

**Modified:**
- `src/integration/block-data.ts` — `SketchElement`, `SketchData`, extend `BlockData`, add `isSketchData`
- `src/components/BlockView.tsx` — `case 'sketch'` renders `SketchPreview` + Edit button; owns modal state
- `src/integration/notebook-to-sketch.ts` — feed the primary sketch block's elements into `toSketchJSON`
- `src/integration/__tests__/notebook-to-sketch.test.ts` — add the populated-sketch case
- `src/styles.css` — `.sketch-editor*` + tool-button styles

---

## Task 2.1: SketchData type + guards

**Files:**
- Modify: `src/integration/block-data.ts`
- Test: `src/integration/__tests__/block-data.test.ts` (extend)

**Interfaces:**
- Consumes: existing `CadData`, `isCadData`.
- Produces: `SketchElement` (discriminated union, `type` tag), `SketchData { kind:'sketch'; elements: SketchElement[] }`, `BlockData = CadData | SketchData`, `isSketchData(d): d is SketchData`.

- [ ] **Step 1: Write the failing guard test** — append to `src/integration/__tests__/block-data.test.ts`:

```ts
import { isSketchData } from '../block-data'

describe('isSketchData', () => {
  it('accepts a sketch payload', () => {
    expect(isSketchData({ kind: 'sketch', elements: [] })).toBe(true)
  })
  it('rejects a cad payload and undefined', () => {
    expect(isSketchData({ kind: 'cad', scad: 'cube(1);' })).toBe(false)
    expect(isSketchData(undefined)).toBe(false)
  })
})
```

- [ ] **Step 2: Run it — verify it fails**

Run: `npm test -- block-data`
Expected: FAIL — `isSketchData` is not exported.

- [ ] **Step 3: Extend `src/integration/block-data.ts`** — add above the `BlockData` type:

```ts
/** One FBD element. Full per-variant field shapes live in the untyped engine
 *  (src/engine/canvas/SketchCanvas.jsx / model.js); designbook only relies on
 *  the `id` + `type` discriminant and passes the array through verbatim. */
export type SketchElement =
  | { id: string; type: 'rect'; x: number; y: number; w: number; h: number }
  | { id: string; type: 'circle'; cx: number; cy: number; r: number }
  | { id: string; type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { id: string; type: 'force'; x: number; y: number; dx: number; dy: number; magnitude: string }
  | { id: string; type: 'constraint'; kind: 'fixed' | 'pinned' | 'roller'; x: number; y: number }
  | { id: string; type: 'dimension'; x1: number; y1: number; x2: number; y2: number; value: string }
  | { id: string; type: 'text'; x: number; y: number; text: string }
  | { id: string; type: 'sticky'; x: number; y: number; text: string }
  | { id: string; type: 'pen'; points: [number, number][] }
  | { id: string; type: 'image'; name: string; x: number; y: number; w: number; h: number; src: string }

/** A free-body diagram captured in the sketch block. */
export interface SketchData {
  kind: 'sketch'
  elements: SketchElement[]
}
```

Change the `BlockData` line to:

```ts
// Extended per phase: CadData (P1), SketchData (P2), PlanData (P3).
export type BlockData = CadData | SketchData
```

Add the guard next to `isCadData`:

```ts
export function isSketchData(d: BlockData | undefined): d is SketchData {
  return !!d && d.kind === 'sketch'
}
```

- [ ] **Step 4: Run tests — verify pass**

Run: `npm test -- block-data`
Expected: PASS (all guard tests, cad + sketch).

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: PASS. (Note: `isCadData` in `store.tsx` narrows on a wider union now — `d.kind === 'cad'` still narrows correctly.)

- [ ] **Step 6: Commit**

```bash
git add src/integration/block-data.ts src/integration/__tests__/block-data.test.ts
git commit -m "feat: SketchData/SketchElement types + isSketchData guard"
```

---

## Task 2.2: Read-only SketchPreview

**Files:**
- Create: `src/components/SketchPreview.tsx`, `src/integration/__tests__/sketch-preview.test.ts`

**Interfaces:**
- Consumes: `drawElement` (`../engine/canvas/draw.js`), `SketchElement` (`../integration/block-data`).
- Produces: `SketchPreview({ elements }: { elements: SketchElement[] })` — a `<canvas>` that fit-renders the elements read-only; and an exported pure `boundsOf(elements): { minX, minY, maxX, maxY } | null` used to fit.

- [ ] **Step 1: Write the failing `boundsOf` test** — `src/integration/__tests__/sketch-preview.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { boundsOf } from '../../components/SketchPreview'
import type { SketchElement } from '../block-data'

describe('boundsOf', () => {
  it('returns null for no elements', () => {
    expect(boundsOf([])).toBeNull()
  })
  it('spans a rect and a circle', () => {
    const els: SketchElement[] = [
      { id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', type: 'circle', cx: 200, cy: 50, r: 10 },
    ]
    expect(boundsOf(els)).toEqual({ minX: 0, minY: 0, maxX: 210, maxY: 60 })
  })
  it('spans pen points and a line', () => {
    const els: SketchElement[] = [
      { id: 'c', type: 'line', x1: -20, y1: 5, x2: 30, y2: 5 },
      { id: 'd', type: 'pen', points: [[-40, -10], [10, 80]] },
    ]
    expect(boundsOf(els)).toEqual({ minX: -40, minY: -10, maxX: 30, maxY: 80 })
  })
})
```

- [ ] **Step 2: Run it — verify it fails**

Run: `npm test -- sketch-preview`
Expected: FAIL — cannot find module `SketchPreview`.

- [ ] **Step 3: Create `src/components/SketchPreview.tsx`**

```tsx
import { useEffect, useRef } from 'react'
import type { SketchElement } from '../integration/block-data'
// Engine (untyped JS): drawElement(ctx, el) — element coords are world space.
import { drawElement } from '../engine/canvas/draw.js'

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** Axis-aligned world bounds over all elements, or null if there are none. */
export function boundsOf(elements: SketchElement[]): Bounds | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const add = (x: number, y: number) => {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  for (const el of elements) {
    switch (el.type) {
      case 'rect': case 'image': add(el.x, el.y); add(el.x + el.w, el.y + el.h); break
      case 'circle': add(el.cx - el.r, el.cy - el.r); add(el.cx + el.r, el.cy + el.r); break
      case 'line': case 'dimension': add(el.x1, el.y1); add(el.x2, el.y2); break
      case 'force': add(el.x, el.y); add(el.x + el.dx, el.y + el.dy); break
      case 'constraint': case 'text': case 'sticky': add(el.x, el.y); add(el.x + 20, el.y + 20); break
      case 'pen': for (const [px, py] of el.points) add(px, py); break
    }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY }
}

/** Read-only render of an FBD elements array, fit into the preview box. */
export function SketchPreview({ elements }: { elements: SketchElement[] }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    const cssW = Math.max(1, rect.width), cssH = Math.max(1, rect.height)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssW, cssH)

    const b = boundsOf(elements)
    if (!b) return
    const pad = 16
    const w = Math.max(1, b.maxX - b.minX), h = Math.max(1, b.maxY - b.minY)
    const s = Math.min((cssW - pad * 2) / w, (cssH - pad * 2) / h, 4)
    const tx = (cssW - w * s) / 2 - b.minX * s
    const ty = (cssH - h * s) / 2 - b.minY * s
    ctx.save()
    ctx.setTransform(s * dpr, 0, 0, s * dpr, tx * dpr, ty * dpr)
    for (const el of elements) drawElement(ctx, el)
    ctx.restore()
  }, [elements])

  return <canvas ref={ref} className="sketch-preview-canvas" />
}
```

- [ ] **Step 4: Run test — verify pass**

Run: `npm test -- sketch-preview`
Expected: PASS (boundsOf cases). The component itself is exercised by the build + the manual gate.

- [ ] **Step 5: Add preview canvas CSS** — append to `src/styles.css`:

```css
.sketch-preview-canvas { width: 100%; height: 100%; display: block; background: #fbfbfd; }
```

- [ ] **Step 6: Build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/SketchPreview.tsx src/integration/__tests__/sketch-preview.test.ts src/styles.css
git commit -m "feat: read-only SketchPreview (fit-render FBD elements via engine drawElement)"
```

---

## Task 2.3: Fullscreen SketchEditor modal

**Files:**
- Create: `src/components/SketchEditor.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `SketchCanvas` (default, `../engine/canvas/SketchCanvas.jsx`), `TOOLS` (`../engine/model.js`), `SketchElement` (`../integration/block-data`).
- Produces: `SketchEditor({ initialElements, title, onSave, onClose }: { initialElements: SketchElement[]; title: string; onSave: (els: SketchElement[]) => void; onClose: () => void })` — a fullscreen editor; **Done** calls `onSave(elements)`, **Cancel** calls `onClose()`.

- [ ] **Step 1: Create `src/components/SketchEditor.tsx`**

```tsx
import { useState } from 'react'
import type { SketchElement } from '../integration/block-data'
// Engine (untyped JS): default SketchCanvas; TOOLS = [{id,label,key}].
import SketchCanvas from '../engine/canvas/SketchCanvas.jsx'
import { TOOLS } from '../engine/model.js'

type Tool = { id: string; label: string; key: string }

/**
 * Fullscreen FBD editor. Owns elements/tool/selectedId while open; SketchCanvas
 * is controlled. We do NOT bind Escape here — the canvas's own window handler
 * clears draft/selection and resets the tool. Close via the explicit buttons.
 */
export function SketchEditor({
  initialElements, title, onSave, onClose,
}: {
  initialElements: SketchElement[]
  title: string
  onSave: (els: SketchElement[]) => void
  onClose: () => void
}) {
  const [elements, setElements] = useState<SketchElement[]>(initialElements)
  const [tool, setTool] = useState('pen')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  return (
    <div className="sketch-editor">
      <div className="sketch-editor-bar">
        <span className="sketch-editor-title">✏️ {title}</span>
        <div className="sketch-tools">
          {(TOOLS as Tool[]).map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? 'active' : ''}
              title={`${t.label} (${t.key})`}
              onClick={() => setTool(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sketch-editor-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onSave(elements)}>Done</button>
        </div>
      </div>
      <div className="sketch-editor-canvas">
        <SketchCanvas
          elements={elements}
          onChange={setElements}
          tool={tool}
          onToolChange={setTool}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onCursor={() => {}}
        />
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add editor CSS** — append to `src/styles.css`:

```css
.sketch-editor { position: fixed; inset: 0; z-index: 50; background: #f4f4f6; display: flex; flex-direction: column; }
.sketch-editor-bar { display: flex; align-items: center; gap: 14px; padding: 8px 14px; background: var(--panel); border-bottom: 1px solid var(--border); }
.sketch-editor-title { font-weight: 700; font-size: 13px; white-space: nowrap; }
.sketch-tools { display: flex; gap: 4px; flex-wrap: wrap; flex: 1; }
.sketch-tools button { border: 1px solid var(--border); background: #fff; border-radius: 6px; padding: 5px 9px; font-size: 12px; }
.sketch-tools button.active { border-color: var(--accent); color: var(--accent); background: #eef4ff; font-weight: 600; }
.sketch-editor-actions { display: flex; gap: 8px; }
.sketch-editor-canvas { position: relative; flex: 1; min-height: 0; }
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: PASS. `SketchCanvas`'s `h-full w-full` fills `.sketch-editor-canvas` (flex:1, min-height:0, position:relative).

- [ ] **Step 4: Commit**

```bash
git add src/components/SketchEditor.tsx src/styles.css
git commit -m "feat: fullscreen SketchEditor modal (toolbar + SketchCanvas)"
```

---

## Task 2.4: Wire the sketch block

**Files:**
- Modify: `src/components/BlockView.tsx`

**Interfaces:**
- Consumes: `SketchPreview` (`./SketchPreview`), `SketchEditor` (`./SketchEditor`), `isSketchData` (`../integration/block-data`), the existing `update-block` action.
- Produces: the `sketch` block renders `SketchPreview` (from `block.data` elements) + an "Edit sketch ⤢" button (hidden in `readOnly`) that opens `SketchEditor`; Done persists elements via `update-block`.

- [ ] **Step 1: Add imports** at the top of `src/components/BlockView.tsx`:

```tsx
import { SketchPreview } from './SketchPreview'
import { SketchEditor } from './SketchEditor'
import { isSketchData, type SketchElement } from '../integration/block-data'
```

- [ ] **Step 2: Add editor open-state** — alongside the component's other `useState` (e.g. near `showHistory`):

```tsx
  const [editingSketch, setEditingSketch] = useState(false)
```

- [ ] **Step 3: Replace the `case 'sketch':` render** — replace the whole existing `case 'sketch':` block (the placeholder `<div className="sketch-ph">…</div>` return) with:

```tsx
      case 'sketch': {
        const els: SketchElement[] = isSketchData(block.data) ? block.data.elements : []
        return (
          <div className="sketch-block">
            {els.length ? (
              <SketchPreview elements={els} />
            ) : (
              <div className="sketch-empty">{block.body || 'No FBD yet'}</div>
            )}
            {!readOnly && (
              <button className="sketch-edit" onClick={() => setEditingSketch(true)}>
                Edit sketch ⤢
              </button>
            )}
            {editingSketch && (
              <SketchEditor
                initialElements={els}
                title={block.title}
                onClose={() => setEditingSketch(false)}
                onSave={(next) => {
                  dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { data: { kind: 'sketch', elements: next } } })
                  setEditingSketch(false)
                }}
              />
            )}
          </div>
        )
      }
```

- [ ] **Step 4: Add block CSS** — append to `src/styles.css`:

```css
.sketch-block { position: relative; width: 100%; height: 100%; }
.sketch-empty { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--ink-2); font-size: 12px; }
.sketch-edit { position: absolute; right: 8px; bottom: 8px; border: 1px solid var(--border); background: rgba(255,255,255,0.9); border-radius: 6px; padding: 4px 9px; font-size: 11px; font-weight: 600; }
.sketch-edit:hover { border-color: var(--accent); color: var(--accent); }
```

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: PASS. (The old `.sketch-ph`/`.sketch-svg`/`.sketch-cap` CSS becomes unused — leave it; removing dead CSS is out of scope.)

- [ ] **Step 6: Commit**

```bash
git add src/components/BlockView.tsx src/styles.css
git commit -m "feat: sketch block shows FBD preview + opens fullscreen editor"
```

---

## Task 2.5: Feed sketch elements into CAD generation

**Files:**
- Modify: `src/integration/notebook-to-sketch.ts`, `src/integration/__tests__/notebook-to-sketch.test.ts`

**Interfaces:**
- Consumes: `isSketchData`/`SketchElement` (`./block-data`), existing `toSketchJSON`.
- Produces: `primarySketchElements(nb): SketchElement[]`; `notebookToSketch` now passes those elements (was `[]`) to `toSketchJSON`.

- [ ] **Step 1: Add the failing populated-sketch test** — append to `src/integration/__tests__/notebook-to-sketch.test.ts`:

```ts
import { primarySketchElements } from '../notebook-to-sketch'
import type { SketchElement } from '../block-data'

describe('primary sketch elements feed generation', () => {
  const rect: SketchElement = { id: 'r1', type: 'rect', x: 0, y: 0, w: 50, h: 20 }
  it('picks the first sketch block that has elements', () => {
    const nb = seedNotebook()
    nb.pages[0].blocks.push({ id: 's1', kind: 'sketch', x: 0, y: 0, w: 100, h: 100, title: 'FBD', body: '', data: { kind: 'sketch', elements: [rect] } })
    expect(primarySketchElements(nb)).toHaveLength(1)
    const s = notebookToSketch(nb) as any
    expect(s.elements).toHaveLength(1)
    expect(s.elements[0].type).toBe('rect')
  })
  it('returns [] when no sketch block has data', () => {
    expect(primarySketchElements(seedNotebook())).toEqual([])
  })
})
```

- [ ] **Step 2: Run — verify the new suite fails**

Run: `npm test -- notebook-to-sketch`
Expected: FAIL — `primarySketchElements` is not exported.

- [ ] **Step 3: Update `src/integration/notebook-to-sketch.ts`** — add the import and helper, and use it in `notebookToSketch`:

Add to imports:

```ts
import { isSketchData, type SketchElement } from './block-data'
```

Add the helper (above `notebookToSketch`):

```ts
/** The first sketch block (across pages) that has drawn elements — the primary FBD. */
export function primarySketchElements(nb: Notebook): SketchElement[] {
  for (const p of nb.pages) {
    for (const b of p.blocks) {
      if (b.kind === 'sketch' && isSketchData(b.data) && b.data.elements.length) return b.data.elements
    }
  }
  return []
}
```

Change `notebookToSketch` to pass them:

```ts
export function notebookToSketch(nb: Notebook): unknown {
  return toSketchJSON(primarySketchElements(nb), CANVAS, { requirements: notebookRequirements(nb) })
}
```

- [ ] **Step 4: Run tests — verify pass**

Run: `npm test -- notebook-to-sketch`
Expected: PASS. The pre-existing "no elements" test still passes (seed has no sketch `data`); the new populated case passes (rect mapped through `toSketchJSON`).

- [ ] **Step 5: Build + full test suite**

Run: `npm run build && npm test`
Expected: both PASS.

- [ ] **Step 6: Commit**

```bash
git add src/integration/notebook-to-sketch.ts src/integration/__tests__/notebook-to-sketch.test.ts
git commit -m "feat: feed the primary sketch block's FBD elements into CAD generation"
```

---

## Task 2.6: P2 deploy gate

**Files:** none (deploy + manual verify).

- [ ] **Step 1: Deploy**

Run: `vercel deploy --prod --yes --scope amy-zhous-projects-45e75853`
Expected: `READY`, aliased to `https://designbook-six.vercel.app`.

- [ ] **Step 2: App serves**

Run: `curl -s -o /dev/null -w "%{http_code}\n" -L https://designbook-six.vercel.app`
Expected: `200`.

- [ ] **Step 3: Manual verify (browser)**

On the live app (or `npm run dev`): open a page with a `sketch` block → click **Edit sketch ⤢** → the fullscreen editor opens → pick tools (Rect/Circle/Force/Dim…) and draw → **Done** → the block shows a preview of what you drew; reopening shows it persisted (localStorage). Then, if the OpenAI key is set, ③ Generate CAD reflects the sketch. Confirm: designbook's own shortcuts (delete block, etc.) are NOT hijacked while NOT editing, and the canvas keys (Delete/Escape/Space) work while editing.

- [ ] **Step 4: Report** the result to the user (editor works, elements persist, and — key permitting — flow into generation). No commit.

---

## Self-Review (completed during authoring)

- **Spec coverage:** spec §8 P2 "sketch block hosts SketchCanvas … elements feed P1 generation" → Tasks 2.3/2.4 (editor) + 2.5 (feed generation); the two-mode notebook↔editor architecture (§1) → fullscreen modal (2.3). Global-listener hazard → mounted only while modal open (2.3/2.4), Escape not bound by the modal (constraint + 2.3).
- **Placeholder scan:** none — every code step is complete; every run step has an expected result.
- **Type consistency:** `SketchElement`/`SketchData`/`isSketchData` defined in 2.1 and consumed in 2.2 (`boundsOf`), 2.4 (`isSketchData`), 2.5 (`primarySketchElements`); `SketchEditor` prop names (`initialElements/title/onSave/onClose`) match between 2.3 and its caller 2.4; `SketchCanvas` prop set matches the verified host contract (real `elements/onChange/tool/onToolChange/selectedId/onSelect` + `onCursor` no-op).
- **Deferred:** P3 (real interpret/plan + ambient), P4 (sticky notes, reference-STL drop via `onReferenceFile`, image paste, snap toggle, tool letter-shortcuts, lazy-load three). Image elements preview as gray placeholders until P4.
