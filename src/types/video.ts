export interface VideoScene {
  id: string;
  label: string;
  durationSec: number;
  headline: string;
  subheadline: string;
  voiceText: string;
  imageUrl?: string | null;
}

export interface VideoPlan {
  productId: string;
  title: string;
  caption: string;
  hashtags: string[];
  scenes: VideoScene[];
  totalDurationSec: number;
  providerUsed: string;
}
