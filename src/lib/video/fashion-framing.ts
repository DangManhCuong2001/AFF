export const FASHION_CROP_OPTIONS = [0, 4, 6, 8, 12, 16, 20] as const;
export const DEFAULT_FASHION_CROP = 6;

export function fashionCropPercent(value: number): number {
  return FASHION_CROP_OPTIONS.some((option) => option === value)
    ? value
    : DEFAULT_FASHION_CROP;
}

export function fashionBottomMargin(cropPercent: number): string {
  if (!cropPercent) return "Leave only a narrow natural margin at the bottom.";
  return `Keep the main subject and all garment details above the bottom ${cropPercent + 3}% of the frame. Leave that lower area as uninterrupted floor or background for the final crop.`;
}
