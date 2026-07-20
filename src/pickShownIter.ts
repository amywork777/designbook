import type { Iteration } from './types'

/**
 * Which iteration a CAD/FEA block displays. If the user pinned one (clicked it
 * in history), show that; otherwise show the NEWEST. Defaulting to newest — not
 * the first one marked 'final' — is what makes a freshly generated part appear
 * right after Generate CAD, instead of an older placeholder that was 'final'.
 */
export function pickShownIter(iters: Iteration[], activeIter: number | null): Iteration | undefined {
  if (activeIter != null) {
    const pinned = iters.find((i) => i.version === activeIter)
    if (pinned) return pinned
  }
  return iters[iters.length - 1]
}
