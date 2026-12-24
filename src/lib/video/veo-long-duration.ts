/**
 * Preserves clean, natural Google Vids (Omni) prompts without injecting noisy ALL-CAPS headers
 * that can confuse Omni. Only appends a minimal natural sentence if missing key framing cues.
 */
export function expandPromptForLongDuration(
  prompt: string,
  durationSec?: number
): string {
  const base = String(prompt || "").trim();
  if (!base) return base;

  const sec =
    typeof durationSec === "number" && Number.isFinite(durationSec)
      ? Math.round(durationSec)
      : 8;

  const normalized =
    sec >= 12
      ? base
          .replace(/\b8-second\b/gi, `${sec}-second`)
          .replace(/\b8 seconds\b/gi, `${sec} seconds`)
      : base;

  // If the prompt already uses our proven clean template, pass it straight through cleanly!
  if (/vertical video \(9:16/i.test(normalized) || /without revealing their face/i.test(normalized)) {
    return normalized.length > 1050 ? `${normalized.slice(0, 1047)}...` : normalized;
  }

  const suffix =
    " Leave 20% of the space at the bottom of the frame empty. The video should feature only one person using the product, without revealing their face. All actions must be realistic and accurately reflect the product's features.";
  const out = `${normalized}${suffix}`;
  return out.length > 1050 ? `${out.slice(0, 1047)}...` : out;
}
