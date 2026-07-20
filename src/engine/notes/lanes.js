// The Notes board's lanes: every AI note belongs to one, derived from its
// state — never stored. Answering a question moves it to DECIDED; parking
// moves it to LATER; the AI's own observations sit in NOTED.
export const LANES = [
  { id: 'ask', label: 'ASK ME', color: '#e9b6c0', hint: 'open questions — tap an answer' },
  { id: 'later', label: 'LATER', color: '#c9bd90', hint: 'parked — no rush' },
  { id: 'decided', label: 'DECIDED', color: '#b7d9a4', hint: 'settled — the plan builds on these' },
  { id: 'noted', label: 'NOTED', color: '#a9d2e6', hint: "the AI's read of the board" },
]

export function laneOf(note, parked) {
  const isParked = parked ? !!parked[note.key] : !!note.parked
  const askable = note.kind === 'question' || note.kind === 'offer'
  if (askable && note.answer) return 'decided' // an answer beats a park
  if (isParked) return 'later'
  if (askable) return 'ask'
  return 'noted'
}
