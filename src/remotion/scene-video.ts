import type {SceneVideoClip} from '../lib/video/vids-plan'

/** Play once at natural speed; never cut narration or stretch footage to fill speech. */
export function sceneVideoFrames(clip: SceneVideoClip, sceneDurationSec: number, fps: number): number {
  if (!Number.isFinite(clip.durationSec) || clip.durationSec <= 0 || !Number.isFinite(sceneDurationSec) || sceneDurationSec <= 0 || !Number.isFinite(fps) || fps <= 0) return 0
  return Math.max(1, Math.floor(Math.min(clip.durationSec, sceneDurationSec) * fps))
}

/** Play the complete source clip once, limited only by the finished video's length. */
export function hybridIntroFrames(clip: SceneVideoClip | undefined, totalFrames: number, fps: number): number {
  if (!clip?.src || !Number.isFinite(clip.durationSec) || clip.durationSec <= 0 || !Number.isFinite(fps) || fps <= 0 || !Number.isFinite(totalFrames) || totalFrames <= 0) return 0
  return Math.max(0, Math.min(totalFrames, Math.floor(clip.durationSec * fps)))
}
