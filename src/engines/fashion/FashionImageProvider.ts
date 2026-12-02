export interface FashionReferenceImage {
  role: 'seller_product' | 'lina_identity' | 'lina_pose' | 'background'
  bytes: Buffer
  mimeType: 'image/jpeg'
}

export interface FashionImageProviderRequest {
  prompt: string
  references: FashionReferenceImage[]
  width: 1080
  height: 1920
}

export interface FashionImageProviderResult {
  bytes: Buffer
  provider: 'cloudflare'
  model: string
}

export interface FashionImageProvider {
  generate(request: FashionImageProviderRequest): Promise<FashionImageProviderResult>
}
