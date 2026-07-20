# Design: sketchcad engine → designbook (full swap)

**Date:** 2026-07-19
**Status:** Approved (design); pending implementation plan
**Repos:** `designbook` (this repo, `amywork777/designbook`) ← engine from `sketchcad` (`amywork777/sketchcad`, local `/Users/amy/code/sketchcad`)

## Goal

Replace designbook's simulated AI + placeholder geometry with sketchcad's real "intent → CAD → 3D preview" engine, deployed as a live demo. designbook contributes the multi-page notebook/workflow/deck shell; sketchcad contributes the real generation + geometry engine.

## Locked decisions

- **Run target:** deployed live demo — real backend + OpenAI key on designbook's Vercel project (personal scope `amy-zhous-projects`), gated with `ACCESS_CODE`.
- **Code sharing:** engine copied into a self-contained `src/engine/` subtree (+ `/api`), mirroring sketchcad's structure. Interface can be promoted to a shared package later; not now.
- **Scope:** full swap — canvas + generate + 3D preview + real AI (clarify/plan). FEA/CAM stay simulated (no real engine exists in either repo).
- **Access gate:** yes, reuse sketchcad's `_access.js` gate on the public demo.
- **Build order:** phased P0→P4, deploy after each phase so the live demo never breaks.

## Non-goals

- Real FEA / CAM (neither repo has an engine; these blocks stay simulated).
- STEP export (sketchcad has none — occt is import-only for reference geometry). Reference-CAD *import* is optional (P4).
- Re-architecting the engine to Anthropic. Engine stays OpenAI-based as copied. Noted as a possible later swap only.
- A real cross-repo shared package. Deferred until the interface is proven.

---

## 1. The core reframe

designbook's blocks stop being `body: string` stubs and become backed by real engine artifacts.

| designbook block | Today (simulated) | After |
|---|---|---|
| `sketch` | free-form text | embeds sketchcad's `SketchCanvas` (FBD: geometry, forces, supports, dims) |
| `cad` | `CadSvg` placeholder SVG (seeded) | real OpenSCAD → openscad-wasm → STL → `Preview3D` (three.js) |
| clarifying Qs | rule-based `clarify()` | real `interpretBoard()` (interview: intent + tap-to-answer questions) |
| `planningdoc` | rule-based string join | real `planFromBoard()` / `planToText()` |
| `fea`, `cam` | simulated | **stay simulated** |

"Full swap" = real for everything that can be real (sketch capture, clarify, plan, CAD gen, 3D preview, plus visual review & size-repair in P4); simulated where no engine exists (FEA/CAM).

## 2. Module layout

Copy sketchcad's engine ~verbatim into `src/engine/`, mirroring its structure, so a future promote-to-package is a directory move. Glue code stays **outside** the engine, in `src/integration/`.

```
designbook/
  api/
    generate.js         (copied) POST {messages,speed} → {content}
    generate-stream.js  (copied) SSE passthrough
    image.js            (copied, optional / P4) POST {prompt} → {src}
    _access.js          (copied) ACCESS_CODE + per-IP daily cap
  src/engine/           (copied ~verbatim from sketchcad)
    ai/     api.js · generate.js · stream.js · interpret.js · plan.js · review.js · size.js · ambient.js
    scad/   worker.js · useOpenScad.js · measure.js · params.js
    viewer/ Preview3D.jsx · geometry.js · stl.js
    canvas/ SketchCanvas.jsx · draw.js · images.js · screenshot.js · StickyNotes.jsx
    vars/   vars.js
    notes/  lanes.js
    model.js  (toSketchJSON, nextId, element helpers, TOOLS, CONSTRAINT_KINDS)
  src/integration/      (NEW — the real integration work)
    block-data.ts       typed block payloads + guards
    notebook-to-sketch.ts   Notebook → engine sketch JSON + vision images
    notebook-to-notes.ts    Notebook → engine `notes` string
    useAssistantEngine.ts   ambient async watcher + pipeline actions
```

### Engine interfaces to preserve (from the source map)

Server (`/api`, Vercel serverless `handler(req,res)`, dumb OpenAI proxies; all prompts client-side):
- `generate.js`: POST `{ messages(1–4), speed }` → `{ content }`. `speed:'fast'` → `OPENAI_MODEL_FAST`, else `OPENAI_MODEL`. Calls `/v1/chat/completions`, no temperature.
- `generate-stream.js`: same body; `export const config = { supportsResponseStreaming:true }`; pipes OpenAI SSE.
- `image.js`: POST `{ prompt }` → `{ src:'data:image/png;base64,…' }`.
- `_access.js`: `checkAccess(req,{limit}) → {ok}|{ok:false,status,error}`. Header `x-access-code` vs `process.env.ACCESS_CODE`; in-memory per-IP daily cap.

Client engine (key signatures):
- `src/engine/model.js`: `toSketchJSON(elements, canvas, {requirements, reference}) → { meta, elements[] }` (mm, y-down, rounded, pen ≤40 pts, images as markers).
- `src/engine/ai/generate.js`: `SYSTEM_PROMPT`, `REPAIR_PROMPT`, `buildMessages(sketch, notes, images, screenshot)`, `extractScadCode(text)`, `generateScad({sketch,notes,images,screenshot}) → Promise<scad>`, `repairScad({code,expected,measured}) → Promise<scad>`.
- `src/engine/ai/stream.js`: `generateScadStream({...,onDelta}) → Promise<scad>`.
- `src/engine/ai/api.js`: `postJson(path,body)`, `apiHeaders()`, `getAccessCode()/setAccessCode()`, `class AccessError`.
- `src/engine/ai/interpret.js`: `interpretBoard({sketch,images,screenshot,recentActions,askedQuestions,established,directive}) → {intent, elements[], questions[≤6], requirements, considerations}` (fast tier).
- `src/engine/ai/plan.js`: `planFromBoard({sketch,images,screenshot,established}) → plan`, `planToText(plan) → string`.
- `src/engine/ai/review.js`: `reviewPart({planText,intent,code,shots}) → {ok,problems,note}`.
- `src/engine/ai/ambient.js`: `mergeQuestions`, `fillEmptyRequirements`, `dedupeSuggestions`, `diffElements`, `boardKey`, `contentKey` (no model calls).
- `src/engine/scad/useOpenScad.js`: `useOpenScad() → { stl, rendering, error, render(code) }` (STL is an ASCII **string**; worker pool of 2, LRU 40).
- `src/engine/scad/measure.js`: `stlSize(stl)`, `expectedSize(code)`, `sizeMismatch(exp,act)`.
- `src/engine/scad/params.js`: `parseParams(code)`, `applyParam(code,name,value)`, `sliderConfig(value)`.
- `src/engine/viewer/Preview3D.jsx`: default export `Preview3D({ stl, busy, statusText, referenceGeometry, onLoadReference, captureRef })`. Deps `three` + addons. Rotates mesh x = −π/2, built-in STL download.
- `src/engine/canvas/SketchCanvas.jsx`: default export, **fully controlled** — `{ elements, onChange, tool, onToolChange, selectedId, onSelect, snap, … + sticky/interview props }`. Element shapes: `rect{x,y,w,h}`, `circle{cx,cy,r}`, `line{x1,y1,x2,y2}`, `force{x,y,dx,dy,magnitude}`, `constraint{kind,x,y}`, `dimension{x1,y1,x2,y2,value}`, `text{x,y,text}`, `sticky{x,y,text}`, `pen{points}`, `image{x,y,w,h,src,name}`.
- `src/engine/vars/vars.js`: `parseQuantity`, `formatQuantity`, `collectVariables({elements,params})`, `applyVariable(variable,newValue,{elements,code})` — shared namespace between sketch dimension labels and OpenSCAD params.

## 3. Data model changes (`types.ts` + `store.tsx`)

- `Block` gains typed `data?` payload, discriminated by `kind` (defined in `src/integration/block-data.ts`):
  - `SketchData { elements: Element[]; requirements?: Requirements }`
  - `CadData { scad: string; expectedSize?: [number,number,number] }`
  - `PlanData { plan: Plan }`
  - text blocks keep `body: string`.
- `Iteration` carries `scad: string` (real source per version). `seed` retained only for any block still using `CadSvg` (FEA placeholder); CAD iterations use `scad`.
- Reducer stays **pure and synchronous**. The `generate` action gains an optional `data` field carried onto the block/iteration. All async (API calls, wasm compile) lives in components/hooks; they `await` the engine then dispatch `generate` with the finished payload.
- `localStorage`: keep `design-notebook-v1` for the notebook; engine's own keys (`sketchcad_access` etc.) namespaced to `designbook_*` on copy.

## 4. Async shift

- Replace the synchronous `clarify()`-on-every-render with an **ambient async watcher** (`useAssistantEngine.ts`), mirroring sketchcad's `readBoard()`: board/notebook change → debounce → `interpretBoard()` → questions/intent/requirements stored in React state with `pending`/`error` UI. Answered Q&A survives via `mergeQuestions`.
- Pipeline buttons become async: `Generate planning doc` → `planFromBoard`/`planToText`; `Generate CAD` → `notebook-to-sketch` + `notebook-to-notes` → `generateScadStream` (fallback `generateScad`) → store scad as a new iteration → `useOpenScad` compile → `Preview3D`. Spinners + error surfaces on each.
- Approval gate (`planningApproved`) preserved: CAD generation stays gated on an approved plan.

## 5. Integration adapters (`src/integration/`)

- `notebook-to-sketch.ts`: pick the notebook's `sketch` block `data.elements` as the primary sketch; collect all `image` blocks across pages as vision images; produce `toSketchJSON(elements, canvas, {requirements})`. Screenshot: use the sketch block's canvas via a scoped ref (NOT `querySelector('canvas')`).
- `notebook-to-notes.ts`: build the engine `notes` string from approved plan text + intent + answered clarifications (aiqa blocks) + relevant block text across pages. Repurpose existing `extractConstraints`/`summarizeForCad`.
- `block-data.ts`: the typed payload union + type guards; helpers to read/write `block.data`.

## 6. Toolchain alignment

Run the copied engine unmodified:
- React 18.3 → **19** (`react`, `react-dom`, `@types/*`).
- Vite 5.4 → **8** (`vite`, `@vitejs/plugin-react`).
- Add **Tailwind 4**: `tailwindcss` + `@tailwindcss/vite` plugin + a Tailwind entry CSS. Coexists with existing `styles.css` (engine viewer/canvas use Tailwind utilities).
- `vite.config.ts`: `build.chunkSizeWarningLimit: 20000` (openscad-wasm inlines a ~13 MB base64 wasm — no asset path to configure), `optimizeDeps.include: ['pdfjs-dist','occt-import-js']` (occt/pdfjs only if reference import is in P4).
- Add deps: `three`, `openscad-wasm` (P1); `occt-import-js`, `pdfjs-dist` (P4 only).
- Worker URLs (`new Worker(new URL('./worker.js', import.meta.url), {type:'module'})`) work in Vite 8 as-is.

### JS/TS boundary
The engine is JavaScript (`.js`/`.jsx`); designbook is TypeScript (`.ts`/`.tsx`). Copy the engine as JS unchanged. In `tsconfig.json` set `allowJs: true` and **exclude `src/engine` from strict type-checking** (`checkJs: false`, or a path exclude in the `tsc -b` build) so the copied engine isn't blocked by designbook's stricter settings — the build already runs `tsc -b && vite build`. The *typed* surface is `src/integration/*.ts`: it defines TS interfaces describing the engine's element/plan shapes (`Element`, `Requirements`, `Plan`) and is the only place designbook code touches the engine, so the untyped boundary stays contained.

### Copy-time fixes (hazards from the source map)
- `screenshotBoard()` uses `document.querySelector('canvas')` → scope to the board canvas via a passed ref/container (designbook now has a three.js canvas too).
- Unnamespaced `localStorage` keys (`sketchcad_access`, `sketchcad_ai_mode`, doc `SAVE_KEY`) → prefix `designbook_`.
- Placeholder model names `gpt-5.6-sol`/`gpt-5.6-luna`/`gpt-image-1` are env defaults → must be set to real models via Vercel env vars.
- Relative `/api/...` paths are hardcoded → fine, same-origin on Vercel.

## 7. Backend + secrets (deployed live demo)

- Copy the 4 `/api` functions; Vercel auto-detects them as serverless functions for the Vite project.
- **User (Amy) adds env vars** in the designbook Vercel project — the assistant never enters secrets:
  - `OPENAI_API_KEY` (required)
  - `OPENAI_MODEL`, `OPENAI_MODEL_FAST` → real OpenAI model IDs the key can reach (defaults are placeholders)
  - `OPENAI_IMAGE_MODEL` (P4 only)
  - `ACCESS_CODE` (recommended — gates the public demo against open OpenAI spend)
- Add a `.env.example` documenting all of the above (no values).
- Client stores the access code in `localStorage` (`designbook_access`) and sends `x-access-code`; add a small "enter access code" affordance.

## 8. Build order (phased; deploy after each)

- **P0 — Foundation.** Toolchain align (React 19 / Vite 8 / Tailwind 4). Copy `src/engine/` + `/api` verbatim (with copy-time fixes). Add deps. Engine unused. **Gate:** `npm run build` green, deploy still serves the simulated app, `/api/generate` reachable (401 without code, 200 path exercisable).
- **P1 — Real CAD.** `CadData` on blocks + iterations. `Generate CAD` → adapters → `generateScadStream` → new iteration with `scad` → `useOpenScad` + `Preview3D` in `BlockView` (replaces `CadSvg` for `cad`). **Gate:** on the deployed demo, seed notebook → Generate CAD → a real STL renders and downloads.
- **P2 — Real sketch.** `sketch` block hosts `SketchCanvas` controlled by `block.data.elements`; add `sketch` to the palette wiring. Its elements feed P1 generation. **Gate:** draw an FBD in a sketch block → Generate CAD reflects it.
- **P3 — Real clarify + planning.** `useAssistantEngine` ambient watcher; replace `clarify()` → `interpretBoard()`, `generatePlanningDoc()` → `planFromBoard`/`planToText`; aiqa capture via `mergeQuestions`; approval gate preserved. **Gate:** questions come from the model; planning doc is model-synthesized; approve → CAD unlocks.
- **P4 — Optional polish.** `reviewPart` badge on CAD, `repairScad` size-repair loop, shared-variable sliders (`collectVariables`/`applyVariable`/`parseParams`), image-gen block, reference-CAD import (occt). FEA/CAM remain simulated.

## 9. Testing

- Copy sketchcad's vitest engine tests (geometry, serialization, vars) alongside the engine.
- New integration tests for `src/integration/` adapters (`notebook-to-sketch`, `notebook-to-notes`, `block-data` guards) — pure functions, easy to unit test.
- Manual end-to-end verify on the deployed demo per each phase gate above.
- `npm run build` (tsc + vite) green is a hard gate for every phase.

## 10. Risks / open items

- **OpenAI spend** on a public demo → mitigated by `ACCESS_CODE` gate + per-IP cap. Amy sets a real, non-trivial code.
- **React 19 / Vite 8 upgrade** could surface incompatibilities in designbook's existing components → P0 gate catches this before any engine wiring.
- **Model IDs**: `gpt-5.6-sol`/`luna` are placeholders; deploy is inert until Amy sets real model env vars.
- **Multi-page → single-sketch mapping**: CAD generation uses one primary `sketch` block + all image blocks + synthesized notes. If a notebook has multiple sketch blocks, P2 must define "primary" (first sketch block on the earliest `sketch`-stage page; revisit if it feels wrong in use).
- **openscad-wasm first-load weight** (~13 MB) → lazy-load the scad worker so it only loads on first CAD generation, not on app boot.
