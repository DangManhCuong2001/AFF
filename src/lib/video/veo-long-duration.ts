/**
 * Adapts a validated 8-second single-beat Veo interaction prompt into a lively,
 * multi-beat commercial product demo for longer Google Vids clips (12–20s).
 *
 * Keeps GLOBAL FIDELITY, REFERENCE CONTINUITY, CAMERA/CONTEXT, PAYOFF, and
 * NEGATIVE CONSTRAINTS intact while replacing the 8s single-action pacing with
 * continuous, engaging hands-on usage beats applicable to any product.
 */
export function expandPromptForLongDuration(prompt: string, durationSec?: number): string {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec < 12) {
    return prompt
  }
  const sec = Math.round(durationSec)
  const beat1End = Math.round(sec * 0.25 * 10) / 10
  const beat2End = Math.round(sec * 0.55 * 10) / 10
  const beat3End = Math.round(sec * 0.84 * 10) / 10

  const multiBeatTiming = [
    `0–${beat1End}s: begin promptly with the primary hands-on interaction using crisp, natural movement.`,
    `${beat1End}–${beat2End}s: continue with active, varied everyday usage — operate visible moving parts (such as lids, doors, latches, buttons, hooks, or compartments) and place, insert, arrange, or use 2–3 distinct appropriate everyday items in natural sequence to clearly showcase capacity and real utility.`,
    `${beat2End}–${beat3End}s: complete a clean follow-up hands-on beat (such as tidying an additional item, closing/securing the product smoothly, or finishing the practical use) with brisk, engaging hand pacing and zero idle pauses.`,
    `${beat3End}–${sec}s: hands withdraw cleanly and settle into the final payoff state.`,
    `MULTI-BEAT PACING: Keep lively, continuous, practical hands-on product interaction throughout 0.5–${beat3End}s rather than stretching one slow action across ${sec} seconds. Never repeat the exact same dull micro-motion slowly; show varied, realistic everyday interactions with the visible product while keeping exact product identity, natural physics, and zero morphing.`,
  ].join(' ')

  return String(prompt || '')
    .replace(/\b8-second\b/gi, `${sec}-second`)
    .replace(/\b8 seconds\b/gi, `${sec} seconds`)
    .replace(
      /0–0\.[58]s:[^\n]+?(?:6\.2–8s|5\.5–8s):[^\n]+/i,
      multiBeatTiming,
    )
    .replace(
      /Begin promptly and keep the product-use movement easy to see; avoid a long static lead-in\. Complete the action at a natural pace, without adding another action just to fill time\./gi,
      'Begin immediately with energetic, natural commercial-demo pacing; keep hands actively interacting with the product across multiple realistic usage beats.',
    )
    .replace(
      /Complete the action at a natural pace, without adding another action just to fill time\./gi,
      'Keep energetic, varied hands-on product interaction throughout the demo without long static pauses.',
    )
}
