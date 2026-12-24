export type ProductAssetRole =
  | "primary"
  | "detail"
  | "demo"
  | "packaging"
  | "lifestyle";

export type ProductAssetType =
  | "image"
  | "video"
  | "PRODUCT_IMAGE"
  | "PRODUCT_VIDEO"
  | "DEMO_VIDEO"
  | "DETAIL_IMAGE";

export interface ProductAsset {
  id: string;
  url: string;
  name?: string;
  type: ProductAssetType;
  role?: ProductAssetRole;
  size?: number;
  width?: number;
  height?: number;
  durationSec?: number;
  isPrimary?: boolean;
}

export interface ProductInput {
  id?: string;
  name: string;
  category?: string;
  price?: number | string;
  originalPrice?: number | string;
  description?: string;
  benefits?: string[];
  usp?: string[];
  productUrl?: string;
  sourceUrl?: string;
  shopProductId?: string;
  images?: string[];
  assets?: ProductAsset[];
  [key: string]: unknown;
}
