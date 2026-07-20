# Design Notebook

A slide-based mechanical engineering design tool where **the work IS the presentation**. One source, multiple outputs.

Engineers work in messy ways — photos of parts with rulers for scale, datasheets, napkin sketches, calcs, test results, McMaster references. CAD tools expect clean inputs, so the context and the *why* get lost. Design Notebook is a notebook of bounded pages (like Keynote slides) where you build up context and intent as modular blocks; AI reads everything across all pages, asks clarifying questions, and synthesizes a planning doc and CAD from it. The notebook itself is the spec, the design-review deck, and the manufacturing handoff.

## Running it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

The app loads a seeded demo notebook (a NEMA 23 motor mount bracket walked through the full pipeline). Your edits persist in `localStorage`; **Reset demo** restores the seed.

## What's implemented

- **Pages = stages** — bounded canvases that flow sequentially (Context → Requirements → Sketch → Planning Doc → CAD → FEA → CAM). Left sidebar shows live layout thumbnails; drag to reorder, click to jump, rename inline.
- **Blocks = modular content** — 13 kinds (note, image, datasheet, sketch, calc, test result, reference design, supplier link, AI Q&A, planning doc, CAD, FEA, CAM). Drag from the palette onto the page or click to add; move, resize, edit (double-click), comment, delete.
- **AI assistant panel** (right) — reads the current page *plus all previous pages*, extracts constraint-shaped statements with their sources, and asks clarifying questions (missing load? material? process? conflicting wall thicknesses?). Answers are captured as AI Q&A blocks on the Requirements page, so decisions stay traceable.
- **Explicit checkpoints** — ① Generate planning doc (synthesized from every block, each line cited `[pN · block]`) → ② Approve → ③ Generate CAD (gated on approval) → ④ Run FEA → ⑤ Generate CAM. Editing upstream pages after generation flags the planning doc **stale** so you regenerate — parametric, but driven by intent.
- **Iterations** — CAD regeneration appends versions (v1, v2, v3 …) instead of overwriting. Collapse to show just the final for stakeholders; expand for full history with rejection notes.
- **Overrides** — hand-editing a generated block (planning doc / CAD / FEA / CAM) flags it `override`, so deviations from the spec are visible.
- **Present mode** — the notebook IS the deck. Fullscreen, arrow keys/click to advance, Esc to exit.
- **Outputs** — stubbed export menu describing the one-source/multiple-outputs targets (drawing + STEP + BOM for manufacturing, spec sheet for suppliers, deck for stakeholders).

## What's simulated (and how to make it real)

There is no model behind the assistant yet. `src/ai.ts` is a rule-based stand-in that genuinely parses every block on every page (units, requirement keywords, categories, conflicts) so the product flow is real end-to-end. It exposes exactly the surface a model integration needs — `clarify()`, `generatePlanningDoc()`, `summarizeForCad()`, `interpretFea()` — swap those bodies for API calls and the rest of the app is unchanged. Likewise the CAD/FEA previews are deterministic placeholder geometry (`src/components/CadSvg.tsx`), standing in for a real geometry kernel; the "Open in CAD editor" drill-in is a stub for the two-mode (notebook ↔ editor) architecture.

## Code map

| Path | What it is |
| --- | --- |
| `src/types.ts` | Data model: Notebook → Pages → Blocks, iterations, comments, chat |
| `src/store.tsx` | Reducer + React context, `localStorage` persistence, the `generate` upsert action |
| `src/ai.ts` | Simulated assistant: constraint extraction, clarifying questions, synthesis |
| `src/seed.ts` | Demo notebook (motor mount bracket, full pipeline) |
| `src/App.tsx` | Layout: top bar, sidebar, canvas + palette, assistant, present mode |
| `src/components/PageCanvas.tsx` | Bounded page canvas — scale-to-fit, palette drops, selection, delete key |
| `src/components/BlockView.tsx` | All block kinds, drag/resize, inline editing, iterations UI, comments |
| `src/components/Sidebar.tsx` | Page list with live thumbnails, drag-reorder, add/rename/delete |
| `src/components/Assistant.tsx` | AI panel: scope, pipeline buttons, question queue, chat |
| `src/components/Present.tsx` | Fullscreen presentation mode |
| `src/components/CadSvg.tsx` | Deterministic placeholder geometry / FEA overlay |
