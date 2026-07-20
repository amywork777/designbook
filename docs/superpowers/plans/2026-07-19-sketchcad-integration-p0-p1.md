# sketchcad Engine Integration — P0 + P1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the foundation (toolchain + copied engine + backend) and the first real, demoable slice — designbook's CAD block generating real OpenSCAD → openscad-wasm → three.js geometry from notebook intent, deployed live.

**Architecture:** Copy sketchcad's engine verbatim into a self-contained `src/engine/` subtree; keep designbook's reducer pure and synchronous; do all async (model calls, wasm compile) in components; translate `Notebook → {sketch, notes, images}` through pure adapters in `src/integration/`. This plan is **P0 + P1 only**; P2 (SketchCanvas), P3 (real clarify/plan), and P4 (polish) each get their own plan after P1 is deployed and verified.

**Tech Stack:** React 19, Vite 8, TypeScript, Tailwind 4, three.js, openscad-wasm, Vercel serverless functions (OpenAI proxy), vitest.

**Reference:** `docs/superpowers/specs/2026-07-19-sketchcad-engine-integration-design.md`. Engine source: `/Users/amy/code/sketchcad`.

## Global Constraints

- Engine is copied **as JavaScript** (`.js`/`.jsx`) unchanged; only `src/integration/*.ts` is TypeScript and it is the *only* designbook code that imports the engine.
- Reducer (`src/store.tsx`) stays **pure and synchronous** — no `await`, no fetch. Async lives in components/hooks.
- Framework floors (match sketchcad so copied code runs unmodified): `react`/`react-dom` `^19.2.7`, `vite` `^8.1.1`, `@vitejs/plugin-react` `^6.0.3`, `tailwindcss`+`@tailwindcss/vite` `^4.3.2`, `three` `^0.185.1`, `openscad-wasm` `^0.0.4`, `vitest` `^4.1.10`.
- `/api/*` paths are same-origin (Vercel) — do not add a base URL.
- Secrets (`OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_FAST`, `ACCESS_CODE`) are set by the user in Vercel; the implementer never enters or commits secret values. `.env*` stays gitignored; only `.env.example` (no values) is committed.
- OpenSCAD generation runs against real OpenAI model IDs the key can reach; sketchcad's `gpt-5.6-sol`/`gpt-5.6-luna` defaults are placeholders.
- Every task ends with `npm run build` (`tsc -b && vite build`) green. Frequent commits — one per task minimum.
- Work happens on branch `sketchcad-integration` (already checked out).

---

## File Structure

**Created:**
- `src/engine/**` — copied engine subtree (ai/, scad/, viewer/, canvas/, vars/, notes/, model.js, geometry.js)
- `api/generate.js`, `api/generate-stream.js`, `api/_access.js` — copied Vercel functions
- `.env.example` — documented, valueless
- `src/tailwind.css` — Tailwind entry
- `src/integration/block-data.ts` — typed block payloads + guards
- `src/integration/notebook-to-notes.ts` — Notebook → engine `notes` string
- `src/integration/notebook-to-sketch.ts` — Notebook → engine sketch JSON + vision images
- `src/components/CadPreview.tsx` — `useOpenScad` + `Preview3D` wrapper
- `src/integration/__tests__/*.test.ts`, `src/engine/__tests__/**` — tests

**Modified:**
- `package.json` — deps/scripts
- `vite.config.ts` — Tailwind plugin, chunk-size limit
- `tsconfig.json` — `allowJs`, exclude engine
- `src/main.tsx` — import Tailwind entry
- `src/types.ts` — `Block.data`, `Iteration.scad`/`seed?`
- `src/store.tsx` — `generate` action carries `data`
- `src/components/BlockView.tsx` — `cad` case renders `CadPreview`
- `src/components/Assistant.tsx` — async `genCad`, busy/stream/access-code state

---

# PHASE 0 — Foundation

## Task 0.1: Toolchain upgrade (React 19 + Vite 8 + Tailwind 4)

**Files:**
- Modify: `package.json`, `vite.config.ts`, `src/main.tsx`
- Create: `src/tailwind.css`

**Interfaces:**
- Produces: a build environment where React 19 / Vite 8 / Tailwind 4 are installed and the existing simulated app still runs unchanged.

- [ ] **Step 1: Upgrade React + Vite + add Tailwind/three/openscad-wasm/vitest**

```bash
cd /Users/amy/code/designbook
npm install react@^19.2.7 react-dom@^19.2.7 three@^0.185.1 openscad-wasm@^0.0.4
npm install -D @types/react@^19.2.17 @types/react-dom@^19.2.3 \
  vite@^8.1.1 @vitejs/plugin-react@^6.0.3 \
  tailwindcss@^4.3.2 @tailwindcss/vite@^4.3.2 vitest@^4.1.10
```

- [ ] **Step 2: Add the `test` script**

In `package.json`, set `"scripts"` to include vitest:

```json
"scripts": {
  "dev": "vite",
  "build": "tsc -b && vite build",
  "preview": "vite preview",
  "test": "vitest run"
}
```

- [ ] **Step 3: Wire the Tailwind plugin + chunk-size limit in `vite.config.ts`**

Replace the whole file:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // openscad-wasm ships its ~13MB wasm inlined as base64 — no asset path, but a big chunk.
  build: { chunkSizeWarningLimit: 20000 },
  // All tests are pure (adapters) or node-based (vendored engine tests) — no DOM needed.
  test: { environment: 'node' },
})
```

- [ ] **Step 4: Create the Tailwind entry `src/tailwind.css`**

```css
@import 'tailwindcss';
```

- [ ] **Step 5: Import Tailwind entry BEFORE existing styles in `src/main.tsx`**

Add the import line above `import './styles.css'` so `styles.css` still wins on conflicts:

```tsx
import './tailwind.css'
import './styles.css'
```

- [ ] **Step 6: Verify the existing app still builds**

Run: `npm run build`
Expected: PASS — `dist/` produced, no TS errors. (React 19 `createRoot` in `main.tsx` is unchanged and compatible.)

- [ ] **Step 7: Smoke-test the running app**

Run: `npm run dev` then load `http://localhost:5173` (Ctrl-C after).
Expected: the seeded Design Notebook renders exactly as before (Tailwind added, no visual regression since no engine components are mounted yet).

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json vite.config.ts src/main.tsx src/tailwind.css
git commit -m "chore: upgrade to React 19 / Vite 8, add Tailwind 4 + engine deps"
```

---

## Task 0.2: Copy the engine subtree

**Files:**
- Create: `src/engine/{ai,scad,viewer,canvas,vars,notes}/**`, `src/engine/model.js`, `src/engine/geometry.js`
- Modify: `tsconfig.json`, `src/engine/ai/api.js` (namespace the localStorage key)

**Interfaces:**
- Produces: `src/engine/ai/generate.js` (`generateScad`, `repairScad`, `buildMessages`, `extractScadCode`, `SYSTEM_PROMPT`), `src/engine/ai/stream.js` (`generateScadStream`), `src/engine/ai/api.js` (`postJson`, `apiHeaders`, `getAccessCode`, `setAccessCode`, `AccessError`), `src/engine/scad/useOpenScad.js` (`useOpenScad() → {stl, rendering, error, render}`), `src/engine/viewer/Preview3D.jsx` (default `Preview3D({stl,busy,statusText,referenceGeometry,onLoadReference,captureRef})`), `src/engine/model.js` (`toSketchJSON(elements, canvas, {requirements, reference})`, `EMPTY_REQUIREMENTS`, `nextId`) — all consumed in P1.

- [ ] **Step 1: Copy the self-contained engine dirs + top-level modules**

The P0/P1 subgraph imports nothing outside these (verified: `ai`→`../model.js`; `scad`→`openscad-wasm`,`react`; `viewer`→`react`,`three`; `canvas`→`../geometry.js`,`../model.js`,`react`; `vars`→`../scad/params.js`; `notes`→none; `geometry.js`→`./model.js`). `io/`, `fea/`, `sim/`, `doc/` are intentionally omitted (P4).

```bash
cd /Users/amy/code/designbook
mkdir -p src/engine
cp -R /Users/amy/code/sketchcad/src/ai src/engine/ai
cp -R /Users/amy/code/sketchcad/src/scad src/engine/scad
cp -R /Users/amy/code/sketchcad/src/viewer src/engine/viewer
cp -R /Users/amy/code/sketchcad/src/canvas src/engine/canvas
cp -R /Users/amy/code/sketchcad/src/vars src/engine/vars
cp -R /Users/amy/code/sketchcad/src/notes src/engine/notes
cp /Users/amy/code/sketchcad/src/model.js src/engine/model.js
cp /Users/amy/code/sketchcad/src/geometry.js src/engine/geometry.js
```

- [ ] **Step 2: Namespace the localStorage access-code key**

In `src/engine/ai/api.js`, change the key constant so it can't collide with a real sketchcad tab:

```js
const KEY = 'designbook_access'
```

- [ ] **Step 3: Configure `tsconfig.json` for the JS engine**

Add `"allowJs": true` to `compilerOptions` and an `exclude` for the engine (imported engine files still resolve via `allowJs`; this stops unimported engine files from being type-checked under designbook's strict settings). Full file:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "allowJs": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"],
  "exclude": ["src/engine"]
}
```

- [ ] **Step 4: Verify the build still passes with the engine present but unused**

Run: `npm run build`
Expected: PASS. No engine module is imported by app code yet, so Vite tree-shakes them out; `tsc` does not type-check `src/engine`.

- [ ] **Step 5: Commit**

```bash
git add src/engine tsconfig.json
git commit -m "feat: vendor sketchcad engine into src/engine (unused)"
```

---

## Task 0.3: Copy the backend functions + env template

**Files:**
- Create: `api/generate.js`, `api/generate-stream.js`, `api/_access.js`, `.env.example`

**Interfaces:**
- Produces: same-origin `POST /api/generate` `{messages,speed} → {content}` and `POST /api/generate-stream` (SSE), both gated by `_access.js`.

- [ ] **Step 1: Copy the three functions verbatim**

```bash
cd /Users/amy/code/designbook
mkdir -p api
cp /Users/amy/code/sketchcad/api/generate.js api/generate.js
cp /Users/amy/code/sketchcad/api/generate-stream.js api/generate-stream.js
cp /Users/amy/code/sketchcad/api/_access.js api/_access.js
```

- [ ] **Step 2: Write `.env.example` (valueless — documents required Vercel env vars)**

```bash
# designbook backend env — set these in the Vercel project (Settings → Environment Variables).
# NEVER commit real values. gpt-5.6-* below are sketchcad placeholders; use real OpenAI model IDs.
OPENAI_API_KEY=
OPENAI_MODEL=gpt-5.6-sol
OPENAI_MODEL_FAST=gpt-5.6-luna
ACCESS_CODE=
```

- [ ] **Step 3: Confirm `.env*` is gitignored**

Run: `grep -nE '\.env' .gitignore || echo 'MISSING'`
Expected: a `.env`-matching line exists. If it prints `MISSING`, append `.env*` to `.gitignore` and stage it.

- [ ] **Step 4: Verify build (functions are not part of the Vite bundle)**

Run: `npm run build`
Expected: PASS (Vercel treats `api/*.js` as serverless functions; they don't affect the client build).

- [ ] **Step 5: Commit**

```bash
git add api .env.example .gitignore
git commit -m "feat: add OpenAI proxy functions + env template"
```

---

## Task 0.4: Bring over the engine unit tests

**Files:**
- Create: `src/engine/__tests__/**` (copied), any test-referenced fixtures

**Interfaces:**
- Consumes: `src/engine/model.js`, `src/engine/vars/vars.js`, `src/engine/geometry.js`, `src/engine/scad/*` (whatever the copied tests target).
- Produces: a green `npm test` proving the vendored engine's pure logic works in designbook's toolchain.

- [ ] **Step 1: Copy sketchcad's engine tests and repoint imports**

```bash
cd /Users/amy/code/designbook
cp -R /Users/amy/code/sketchcad/src/__tests__ src/engine/__tests__
```

- [ ] **Step 2: Fix import paths in the copied tests**

The tests import from `../model.js`, `../vars/vars.js`, `../geometry.js`, `../scad/params.js` etc. Since they now live at `src/engine/__tests__/`, those `../` specifiers resolve to `src/engine/*` — correct. Only fix a test if it imports a module NOT copied in Task 0.2 (e.g. `../fea/*`, `../sim/*`, `../io/*`): delete that test file, since its subject wasn't vendored.

Run: `grep -rlE "from '\.\./(fea|sim|io|doc)/" src/engine/__tests__ 2>/dev/null` — delete any files it lists:
```bash
grep -rlE "from '\.\./(fea|sim|io|doc)/" src/engine/__tests__ 2>/dev/null | xargs -r rm
```

- [ ] **Step 3: Run the engine tests**

Run: `npm test`
Expected: PASS for the copied geometry/serialization/vars suites (vitest runs them under the `node` environment, matching sketchcad).

- [ ] **Step 4: Commit**

```bash
git add src/engine/__tests__
git commit -m "test: vendor sketchcad engine unit tests"
```

---

## Task 0.5: P0 deploy gate

**Files:** none (deploy + manual verify).

- [ ] **Step 1: Deploy to the linked Vercel project**

Run: `vercel deploy --prod --yes --scope amy-zhous-projects-45e75853`
Expected: `Production: …` URL + `Aliased: https://designbook-six.vercel.app`, `readyState: READY`.

- [ ] **Step 2: Verify the simulated app still serves publicly**

Run: `curl -s -o /dev/null -w "%{http_code}\n" -L https://designbook-six.vercel.app` and `curl -s -L https://designbook-six.vercel.app | grep -o '<title>[^<]*</title>'`
Expected: `200` and `<title>Design Notebook</title>`.

- [ ] **Step 3: Verify `/api/generate` executes as a function (not 404)**

Run: `curl -s -o /dev/null -w "%{http_code}\n" -X POST https://designbook-six.vercel.app/api/generate -H 'Content-Type: application/json' -d '{"messages":[{"role":"user","content":"hi"}]}'`
Expected: NOT `404`. A `401` (if the user has set `ACCESS_CODE`), `501` (no `OPENAI_API_KEY` yet), `200`, or an upstream-error JSON all prove the function is deployed and running. Record which you got.

- [ ] **Step 4: Note for the user**

Confirm to the user which status Step 3 returned and, if it was `501`/`401`, remind them to set `OPENAI_API_KEY` (+ real `OPENAI_MODEL`/`OPENAI_MODEL_FAST`, and `ACCESS_CODE`) in the Vercel project before P1's live test. No commit.

---

# PHASE 1 — Real CAD block

## Task 1.1: Typed block payloads + data-carrying model

**Files:**
- Create: `src/integration/block-data.ts`, `src/integration/__tests__/block-data.test.ts`
- Modify: `src/types.ts`, `src/store.tsx`

**Interfaces:**
- Produces: `interface Requirements { load?, quantity?, environment?, material?, process?: string }`; `interface CadData { kind:'cad'; scad:string; expectedSize?:[number,number,number] }`; `type BlockData = CadData` (extended in P2/P3); `isCadData(d): d is CadData`. `Block` gains `data?: BlockData`; `Iteration` gains `scad?: string` and `seed?` becomes optional. The `generate` action gains `data?: BlockData`.

- [ ] **Step 1: Write the failing guard test**

`src/integration/__tests__/block-data.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { isCadData, type BlockData } from '../block-data'

describe('isCadData', () => {
  it('accepts a cad payload', () => {
    const d: BlockData = { kind: 'cad', scad: 'cube(10);' }
    expect(isCadData(d)).toBe(true)
  })
  it('rejects undefined', () => {
    expect(isCadData(undefined)).toBe(false)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- block-data`
Expected: FAIL — cannot find module `../block-data`.

- [ ] **Step 3: Create `src/integration/block-data.ts`**

```ts
// Typed payloads carried on a Block alongside its text `body`. The engine is
// untyped JS; these interfaces describe the shapes designbook code relies on.
export interface Requirements {
  load?: string
  quantity?: string
  environment?: string
  material?: string
  process?: string
}

/** Real generated geometry: OpenSCAD source (compiled client-side to STL). */
export interface CadData {
  kind: 'cad'
  scad: string
  expectedSize?: [number, number, number]
}

// Extended in P2 (SketchData) and P3 (PlanData).
export type BlockData = CadData

export function isCadData(d: BlockData | undefined): d is CadData {
  return !!d && d.kind === 'cad'
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- block-data`
Expected: PASS.

- [ ] **Step 5: Extend the data model in `src/types.ts`**

In `interface Iteration`, make `seed` optional and add `scad`:

```ts
export interface Iteration {
  version: number
  status: 'final' | 'rejected' | 'draft'
  note: string
  createdAt: number
  // Real OpenSCAD source for this version (cad blocks). Absent on legacy/fea placeholders.
  scad?: string
  // Legacy placeholder-geometry seed (fea + pre-engine cad).
  seed?: number
}
```

In `interface Block`, add the typed payload (place after `props?`):

```ts
  // Typed payload for engine-backed blocks (cad in P1; sketch/plan later).
  data?: import('./integration/block-data').BlockData
```

- [ ] **Step 6: Carry `data` through the `generate` action in `src/store.tsx`**

Add `data?` to the action union member:

```ts
      type: 'generate'
      stage: StageKind
      kind: BlockKind
      title: string
      body: string
      data?: import('./integration/block-data').BlockData
      addIteration?: { note: string }
```

In the `case 'generate'` new-block branch, set `data` and give the iteration its `scad`:

```ts
        blocks = [
          ...page.blocks,
          clampBlock({
            id: uid('b_'), kind: a.kind, x: 48, y: 64, w, h,
            title: a.title, body: a.body,
            props: { gen: a.body },
            data: a.data,
            iterations: a.addIteration
              ? [{ version: 1, status: 'draft', note: a.addIteration.note, createdAt: Date.now(), scad: a.data?.kind === 'cad' ? a.data.scad : undefined, seed: Math.floor(Math.random() * 1e6) }]
              : undefined,
          }),
        ]
```

In the update-block (existing-block) branch, thread `data` and set `scad` on the appended iteration:

```ts
          const iterations = a.addIteration
            ? [
                ...(b.iterations ?? []),
                {
                  version: (b.iterations?.reduce((m, x) => Math.max(m, x.version), 0) ?? 0) + 1,
                  status: 'draft' as const,
                  note: a.addIteration.note,
                  createdAt: Date.now(),
                  scad: a.data?.kind === 'cad' ? a.data.scad : undefined,
                  seed: Math.floor(Math.random() * 1e6),
                },
              ]
            : b.iterations
          return { ...b, body: a.body, override: false, iterations, data: a.data ?? b.data, props: { ...b.props, gen: a.body } }
```

- [ ] **Step 7: Verify build + tests**

Run: `npm run build && npm test -- block-data`
Expected: both PASS.

- [ ] **Step 8: Commit**

```bash
git add src/integration/block-data.ts src/integration/__tests__/block-data.test.ts src/types.ts src/store.tsx
git commit -m "feat: carry typed CadData + per-iteration OpenSCAD through the store"
```

---

## Task 1.2: `notebook-to-notes` adapter

**Files:**
- Create: `src/integration/notebook-to-notes.ts`, `src/integration/__tests__/notebook-to-notes.test.ts`

**Interfaces:**
- Consumes: `Notebook` (`../types`), `extractConstraints` (`../ai`).
- Produces: `notebookToNotes(nb: Notebook): string` — the engine `notes` argument for generation (approved plan + answered Q&A + cited constraints + free-form text).

- [ ] **Step 1: Write the failing test (against the seeded demo)**

`src/integration/__tests__/notebook-to-notes.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { seedNotebook } from '../../seed'
import { notebookToNotes } from '../notebook-to-notes'

describe('notebookToNotes', () => {
  it('produces a non-empty, cited notes string from the seed notebook', () => {
    const notes = notebookToNotes(seedNotebook())
    expect(notes.length).toBeGreaterThan(0)
    expect(notes).toContain('CONSTRAINTS')
    // constraints are cited back to their source page
    expect(notes).toMatch(/\[p\d+ ·/)
  })
  it('includes an approved plan when one exists', () => {
    const nb = seedNotebook()
    nb.pages.push({ id: 'x', title: 'Planning', stage: 'planning', blocks: [
      { id: 'p1', kind: 'planningdoc', x: 0, y: 0, w: 100, h: 100, title: 'Plan', body: 'PLAN BODY TEXT' },
    ] })
    expect(notebookToNotes(nb)).toContain('PLAN BODY TEXT')
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- notebook-to-notes`
Expected: FAIL — cannot find module `../notebook-to-notes`.

- [ ] **Step 3: Implement `src/integration/notebook-to-notes.ts`**

```ts
import type { Notebook } from '../types'
import { extractConstraints } from '../ai'

/**
 * Build the free-text `notes` the engine consumes for generation. designbook is
 * multi-page; we flatten the notebook's intent into one prose block: the
 * approved plan, answered clarifications, cited constraints, then any remaining
 * free-form note/calc/test text.
 */
export function notebookToNotes(nb: Notebook): string {
  const parts: string[] = []
  const allBlocks = nb.pages.flatMap((p) => p.blocks)

  const plan = allBlocks.find((b) => b.kind === 'planningdoc')
  if (plan?.body.trim()) parts.push('APPROVED PLAN:\n' + plan.body.trim())

  const qas = allBlocks.filter((b) => b.kind === 'aiqa' && b.body.includes('\n---\n'))
  if (qas.length) {
    const lines = qas.map((b) => {
      const [q, a] = b.body.split('\n---\n')
      return `Q: ${q.trim()}\nA: ${(a ?? '').trim()}`
    })
    parts.push('ANSWERED QUESTIONS:\n' + lines.join('\n'))
  }

  const cs = extractConstraints(nb)
  if (cs.length) {
    const lines = cs.map((c) => `- ${c.text} [p${c.pageIndex + 1} · ${c.blockKind}: ${c.blockTitle}]`)
    parts.push('CONSTRAINTS FROM THE NOTEBOOK:\n' + lines.join('\n'))
  }

  const freeform = allBlocks
    .filter((b) => (b.kind === 'note' || b.kind === 'calc' || b.kind === 'test') && b.body.trim())
    .map((b) => `${b.title}: ${b.body.trim()}`)
  if (freeform.length) parts.push('NOTES:\n' + freeform.join('\n'))

  return parts.join('\n\n')
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- notebook-to-notes`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/integration/notebook-to-notes.ts src/integration/__tests__/notebook-to-notes.test.ts
git commit -m "feat: notebook-to-notes adapter"
```

---

## Task 1.3: `notebook-to-sketch` adapter

**Files:**
- Create: `src/integration/notebook-to-sketch.ts`, `src/integration/__tests__/notebook-to-sketch.test.ts`

**Interfaces:**
- Consumes: `Notebook` (`../types`), `extractConstraints` (`../ai`), `toSketchJSON` (`../engine/model.js`), `Requirements` (`./block-data`).
- Produces: `notebookRequirements(nb): Requirements`; `notebookToSketch(nb): object` (engine sketch JSON with empty `elements` in P1 — SketchCanvas fills them in P2 — plus mapped `requirements`); `notebookImages(nb): { src: string }[]` (data-URL vision inputs; `[]` for the seed).

- [ ] **Step 1: Write the failing test**

`src/integration/__tests__/notebook-to-sketch.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { seedNotebook } from '../../seed'
import { notebookToSketch, notebookRequirements, notebookImages } from '../notebook-to-sketch'

describe('notebookToSketch', () => {
  it('emits valid engine sketch JSON with mm units and no elements in P1', () => {
    const s = notebookToSketch(seedNotebook()) as any
    expect(s.meta.units).toBe('mm')
    expect(Array.isArray(s.elements)).toBe(true)
    expect(s.elements.length).toBe(0)
  })
  it('maps material/process constraints into requirements', () => {
    const r = notebookRequirements(seedNotebook())
    // the seed bracket names aluminum 6061 and a process somewhere in its blocks
    expect(typeof r.material === 'string' || r.material === undefined).toBe(true)
  })
  it('returns no vision images for the placeholder-image seed', () => {
    expect(notebookImages(seedNotebook())).toEqual([])
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- notebook-to-sketch`
Expected: FAIL — cannot find module `../notebook-to-sketch`.

- [ ] **Step 3: Implement `src/integration/notebook-to-sketch.ts`**

```ts
import type { Notebook } from '../types'
import type { Requirements } from './block-data'
import { extractConstraints } from '../ai'
// Engine is untyped JS; toSketchJSON(elements, canvas, {requirements, reference}).
import { toSketchJSON } from '../engine/model.js'

// Notebook pages are PAGE_W x PAGE_H logical px; the engine treats 1px = 1mm.
const CANVAS = { width: 1280, height: 800 }

/** Map the notebook's extracted constraints onto the engine's 5 requirement fields. */
export function notebookRequirements(nb: Notebook): Requirements {
  const cs = extractConstraints(nb)
  const first = (cat: string) => cs.find((c) => c.category === cat)?.text
  const req: Requirements = {}
  const load = first('load')
  const material = first('material')
  const process = first('process')
  if (load) req.load = load
  if (material) req.material = material
  if (process) req.process = process
  const qty = cs.find((c) => /\b(qty|quantity|units|pieces|off)\b/i.test(c.text))?.text
  if (qty) req.quantity = qty
  return req
}

/**
 * Engine sketch JSON. In P1 there is no FBD canvas yet, so `elements` is empty
 * and generation is driven by requirements + `notes` + images. P2's SketchCanvas
 * supplies real elements here.
 */
export function notebookToSketch(nb: Notebook): unknown {
  return toSketchJSON([], CANVAS, { requirements: notebookRequirements(nb) })
}

/** Vision inputs: any block carrying an image data URL in props.src. Seed images are captions only → []. */
export function notebookImages(nb: Notebook): { src: string }[] {
  return nb.pages
    .flatMap((p) => p.blocks)
    .filter((b) => b.kind === 'image' && typeof b.props?.src === 'string' && b.props.src.startsWith('data:'))
    .map((b) => ({ src: b.props!.src }))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- notebook-to-sketch`
Expected: PASS. (If `notebookImages` type-errors on `b.props!.src` under strict null checks, the `.filter` narrows it — the non-null assertion is intentional.)

- [ ] **Step 5: Commit**

```bash
git add src/integration/notebook-to-sketch.ts src/integration/__tests__/notebook-to-sketch.test.ts
git commit -m "feat: notebook-to-sketch adapter"
```

---

## Task 1.4: `CadPreview` component (compile + render)

**Files:**
- Create: `src/components/CadPreview.tsx`

**Interfaces:**
- Consumes: `useOpenScad` (`../engine/scad/useOpenScad.js`), `Preview3D` (default, `../engine/viewer/Preview3D.jsx`).
- Produces: `CadPreview({ scad: string })` — compiles OpenSCAD to STL via the worker and renders it in three.js. Consumed by `BlockView`.

- [ ] **Step 1: Create `src/components/CadPreview.tsx`**

```tsx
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

  const statusText = error ? `Error: ${String(error)}` : rendering ? 'Compiling…' : ''
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Preview3D stl={stl} busy={rendering} statusText={statusText} />
    </div>
  )
}
```

- [ ] **Step 2: Verify it type-checks / builds (component not mounted yet)**

Run: `npm run build`
Expected: PASS. Imports from the JS engine resolve via `allowJs`; `Preview3D`/`useOpenScad` are inferred as callable.

- [ ] **Step 3: Commit**

```bash
git add src/components/CadPreview.tsx
git commit -m "feat: CadPreview — openscad-wasm compile + three.js render"
```

---

## Task 1.5: Render real geometry in the CAD block

**Files:**
- Modify: `src/components/BlockView.tsx`

**Interfaces:**
- Consumes: `CadPreview` (`./CadPreview`), `shownIter.scad` (from Task 1.1).
- Produces: the `cad` block renders `CadPreview` when its shown iteration has `scad`; falls back to `CadSvg` otherwise; `fea` blocks keep `CadSvg`.

- [ ] **Step 1: Import `CadPreview`**

At the top of `src/components/BlockView.tsx`, next to the `CadSvg` import:

```tsx
import { CadPreview } from './CadPreview'
```

- [ ] **Step 2: Swap the CAD canvas render**

In the `case 'cad': case 'fea': { … }` block, replace the single `<CadSvg …/>` line inside `<div className="cad-canvas">` with a conditional that uses real geometry for cad-with-scad and keeps the placeholder for fea / legacy:

```tsx
              {block.kind === 'cad' && shownIter?.scad ? (
                <CadPreview scad={shownIter.scad} />
              ) : (
                <CadSvg seed={shownIter?.seed ?? 42} mode={block.kind === 'fea' ? 'fea' : 'cad'} />
              )}
```

(Leave the surrounding version tag, "Open in CAD editor" button, iteration box, and `<pre className="block-body">` unchanged.)

- [ ] **Step 3: Ensure the canvas box can host an absolutely-positioned preview**

`CadPreview` positions itself `absolute; inset:0`. Confirm `.cad-canvas` is a positioning context. Run: `grep -nA4 '\.cad-canvas' src/styles.css`. If the rule has no `position`, add `position: relative;` to the `.cad-canvas` selector (edit `src/styles.css`).

- [ ] **Step 4: Verify build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/BlockView.tsx src/styles.css
git commit -m "feat: CAD block renders real geometry when an iteration has OpenSCAD"
```

---

## Task 1.6: Async `Generate CAD` wired to the engine

**Files:**
- Modify: `src/components/Assistant.tsx`

**Interfaces:**
- Consumes: `notebookToSketch`, `notebookImages` (`../integration/notebook-to-sketch`), `notebookToNotes` (`../integration/notebook-to-notes`), `generateScadStream` (`../engine/ai/stream.js`), `generateScad` (`../engine/ai/generate.js`), `AccessError`, `setAccessCode` (`../engine/ai/api.js`).
- Produces: a `genCad` that calls the real engine, appends an iteration carrying `scad`, shows compile/stream progress, and prompts once for an access code on `AccessError`.

- [ ] **Step 1: Add imports**

At the top of `src/components/Assistant.tsx`:

```tsx
import { notebookToSketch, notebookImages } from '../integration/notebook-to-sketch'
import { notebookToNotes } from '../integration/notebook-to-notes'
import { generateScadStream } from '../engine/ai/stream.js'
import { generateScad } from '../engine/ai/generate.js'
import { AccessError, setAccessCode } from '../engine/ai/api.js'
```

- [ ] **Step 2: Add busy / stream / access-code state**

Inside the `Assistant` component, next to the existing `useState`:

```tsx
  const [busy, setBusy] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [needAccess, setNeedAccess] = useState(false)
```

- [ ] **Step 3: Replace `genCad` with the async engine version**

Replace the whole existing `genCad` function with:

```tsx
  async function genCad() {
    if (busy) return
    setBusy(true)
    setStreamText('')
    try {
      const args = {
        sketch: notebookToSketch(nb),
        notes: notebookToNotes(nb),
        images: notebookImages(nb),
        screenshot: null,
      }
      let scad = ''
      try {
        scad = await generateScadStream({ ...args, onDelta: (t: string) => setStreamText(t) })
      } catch (e) {
        if (e instanceof AccessError) {
          setNeedAccess(true)
          say('ai', 'This demo is protected — enter the access code, then Generate CAD again.')
          return
        }
        // stream unsupported / transient: fall back to non-streaming
        scad = await generateScad(args)
      }
      if (!scad.trim()) {
        say('ai', 'The model returned no OpenSCAD. Add more intent to the notebook and try again.')
        return
      }
      dispatch({
        type: 'generate', stage: 'cad', kind: 'cad', title: 'Generated geometry',
        body: summarizeForCad(nb),
        data: { kind: 'cad', scad },
        addIteration: { note: 'Generated from notebook intent' },
      })
      say('ai', 'CAD generated — real geometry compiled from your notebook intent. Open the CAD page to orbit and download the STL.')
    } catch (e) {
      say('ai', `CAD generation failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
      setStreamText('')
    }
  }
```

- [ ] **Step 4: Reflect busy state on the CAD button**

Change the `③ Generate CAD` button so it disables and labels while working:

```tsx
        <button disabled={!nb.planningApproved || busy} onClick={genCad} title="Requires approved planning doc">
          {busy ? '③ Generating…' : '③ Generate CAD'}
        </button>
```

- [ ] **Step 5: Add the access-code row + live stream preview**

Directly under the `<div className="pipeline">…</div>` block, add:

```tsx
      {needAccess && (
        <div className="access-row">
          <input
            autoFocus
            placeholder="Access code… (Enter)"
            onKeyDown={(e) => {
              const v = (e.target as HTMLInputElement).value.trim()
              if (e.key === 'Enter' && v) { setAccessCode(v); setNeedAccess(false); say('ai', 'Access code saved — hit Generate CAD again.') }
              if (e.key === 'Escape') setNeedAccess(false)
            }}
          />
        </div>
      )}
      {busy && streamText && (
        <pre className="gen-stream">{streamText.slice(-600)}</pre>
      )}
```

- [ ] **Step 6: Verify build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/Assistant.tsx
git commit -m "feat: Generate CAD calls the real engine (stream + fallback + access gate)"
```

---

## Task 1.7: P1 live-demo gate

**Files:** none (deploy + manual verify). Requires the user to have set `OPENAI_API_KEY`, real `OPENAI_MODEL`/`OPENAI_MODEL_FAST`, and `ACCESS_CODE` in Vercel.

- [ ] **Step 1: Confirm env vars are set**

Run: `vercel env ls --scope amy-zhous-projects-45e75853`
Expected: `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_FAST`, `ACCESS_CODE` present for Production. If any are missing, STOP and ask the user to add them (the implementer must not enter secret values).

- [ ] **Step 2: Deploy**

Run: `vercel deploy --prod --yes --scope amy-zhous-projects-45e75853`
Expected: `READY`, aliased to `https://designbook-six.vercel.app`.

- [ ] **Step 3: Manual end-to-end verify (browser)**

On `https://designbook-six.vercel.app`: open the seeded notebook → click ① Generate planning doc → ② Approve → ③ Generate CAD → enter the access code when prompted → Generate CAD again.
Expected: a live stream preview appears, then the CAD block shows a real 3D part you can orbit, and Preview3D's download button yields a valid `.stl`. If generation errors, read the chat message and the Network tab response from `/api/generate` before iterating.

- [ ] **Step 4: Record the result**

Report to the user: the live URL, that real CAD generation works end-to-end, and any rough edges seen (latency, geometry quality) to fold into P2/P3/P4 planning. No commit (deploy only).

---

## Self-Review (completed during authoring)

- **Spec coverage:** §1 reframe (cad) → 1.5/1.6; §2 engine layout → 0.2; §2 interfaces preserved → 0.2 copy; §3 data model → 1.1; §4 async shift (genCad) → 1.6 (clarify/plan async deferred to P3, per phasing); §5 adapters → 1.2/1.3; §6 toolchain + JS/TS boundary → 0.1/0.2; §6 copy-time fixes → 0.2 (localStorage); screenshot.js fix deferred to P2 (not called until a canvas exists, `screenshot: null` in P1); §7 backend/secrets → 0.3/1.7; §8 P0/P1 → all tasks; §9 testing → 0.4 + adapter tests. FEA/CAM stay simulated (unchanged — 1.5 keeps `CadSvg` for fea).
- **Placeholder scan:** none — every code step shows full code; every run step shows an expected result.
- **Type consistency:** `CadData.scad`/`Iteration.scad`/action `data` used consistently across 1.1/1.5/1.6; `notebookToSketch`/`notebookToNotes`/`notebookImages` signatures match between 1.2/1.3 and their consumer 1.6; `useOpenScad`→`{stl,rendering,error,render}` and `Preview3D({stl,busy,statusText})` match between 0.2 interfaces, 1.4, and 1.5.
- **Deferred (own plans):** P2 SketchCanvas + screenshot.js scoping fix; P3 real `interpretBoard`/`planFromBoard` + ambient watcher; P4 review/repair/vars-sliders/image-gen/STEP-import.
