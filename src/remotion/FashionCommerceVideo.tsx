import React from 'react'
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion'
import { Audio, Video } from '@remotion/media'

export interface FashionCommerceVideoProps {
  heroClipUrl?: string
  detailClipUrl?: string
  heroImageUrl?: string
  detailImageUrl?: string
  hookHeadline?: string
  scene1Narration?: string
  scene2Narration?: string
  productName?: string
  price?: string
  originalPrice?: string
  ctaText?: string
  bgmAudioUrl?: string
  bgmVolume?: number
  fps?: number
}

function resolveMediaSrc(src?: string): string | undefined {
  if (!src) return undefined
  if (
    src.startsWith('http://') ||
    src.startsWith('https://') ||
    src.startsWith('data:') ||
    src.startsWith('blob:')
  ) {
    return src
  }
  try {
    const clean = src.startsWith('/') ? src.slice(1) : src
    return staticFile(clean)
  } catch {
    return src
  }
}

export const FashionCommerceVideo: React.FC<FashionCommerceVideoProps> = ({
  heroClipUrl,
  detailClipUrl,
  heroImageUrl,
  detailImageUrl,
  hookHeadline = 'Bí kíp hack dáng cho nàng',
  scene1Narration = 'Thiết kế chuẩn phom tôn dáng cực kỳ, che khuyết điểm khéo léo.',
  scene2Narration = 'Chất vải mềm mát 2 lớp, đang có ưu đãi voucher cực hời.',
  productName = 'Sản phẩm thời trang nữ',
  price,
  originalPrice,
  ctaText = 'Bấm giỏ hàng góc trái nhận deal hời 🛍️',
  bgmAudioUrl = '/music/lofi-beat.mp3',
  bgmVolume = 0.15,
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const resolvedBgm = resolveMediaSrc(bgmAudioUrl)
  const resolvedHeroClip = resolveMediaSrc(heroClipUrl)
  const resolvedDetailClip = resolveMediaSrc(detailClipUrl)

  // Spring animation for Hook banner (frames 0 to 110)
  const hookSpring = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 120 },
  })

  // Hook banner opacity fade out after 3.5s (frame 105)
  const hookOpacity = interpolate(frame, [0, 10, 95, 110], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  // CTA basket animation (starts at frame 210)
  const ctaFrame = Math.max(0, frame - 210)
  const ctaScale = spring({
    frame: ctaFrame,
    fps,
    config: { damping: 10, stiffness: 140 },
  })

  // Pulsing animation for shopping basket badge
  const pulse = Math.sin((frame / fps) * 4) * 0.05 + 1

  return (
    <AbsoluteFill style={{ backgroundColor: '#050505', color: '#ffffff', fontFamily: 'system-ui, sans-serif' }}>
      {/* 1. BGM Audio */}
      {resolvedBgm && <Audio src={resolvedBgm} volume={bgmVolume} />}

      {/* 2. Visual Clip Sequence: Scene 1 Hero (0s - 8s: 240 frames) */}
      <Sequence from={0} durationInFrames={240} name="Scene 1: Hero (8s)">
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          {resolvedHeroClip ? (
            <Video
              src={resolvedHeroClip}
              muted
              playbackRate={1}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : heroImageUrl ? (
            <Img
              src={heroImageUrl}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: '#171717' }} />
          )}
        </AbsoluteFill>
      </Sequence>

      {/* 3. Visual Clip Sequence: Scene 2 Detail (8s - 16s: 240 frames) */}
      <Sequence from={240} durationInFrames={240} name="Scene 2: Detail (8s)">
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          {resolvedDetailClip ? (
            <Video
              src={resolvedDetailClip}
              muted
              playbackRate={1}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : detailImageUrl ? (
            <Img
              src={detailImageUrl}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: '#1c1917' }} />
          )}
        </AbsoluteFill>
      </Sequence>

      {/* 4. Top Gradient Overlay for readability */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 380,
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 5. Bottom Gradient Overlay for subtitles and TikTok basket */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 520,
          background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 6. Hook Headline Overlay (Frames 0 - 110) */}
      {frame <= 110 && hookHeadline && (
        <div
          style={{
            position: 'absolute',
            top: 180,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            opacity: hookOpacity,
            transform: `scale(${hookSpring})`,
            padding: '0 40px',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #e11d48 0%, #f59e0b 100%)',
              padding: '16px 36px',
              borderRadius: 36,
              boxShadow: '0 12px 32px rgba(225, 29, 72, 0.45)',
              border: '3px solid #ffffff',
              textAlign: 'center',
            }}
          >
            <span
              style={{
                fontSize: 44,
                fontWeight: 900,
                color: '#ffffff',
                textTransform: 'uppercase',
                letterSpacing: 1.2,
                textShadow: '0 3px 10px rgba(0,0,0,0.7)',
                lineHeight: 1.25,
                display: 'block',
              }}
            >
              {hookHeadline}
            </span>
          </div>
        </div>
      )}

      {/* 7. Subtitles / Spoken Narration Display */}
      <div
        style={{
          position: 'absolute',
          bottom: 300,
          left: 50,
          right: 50,
          display: 'flex',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            padding: '12px 28px',
            borderRadius: 20,
            border: '1.5px solid rgba(255, 255, 255, 0.2)',
            maxWidth: 960,
          }}
        >
          <p
            style={{
              fontSize: 34,
              fontWeight: 700,
              color: frame < 240 ? '#fef08a' : '#ffffff',
              lineHeight: 1.35,
              margin: 0,
              textShadow: '0 2px 8px rgba(0,0,0,0.8)',
            }}
          >
            {frame < 240 ? scene1Narration : scene2Narration}
          </p>
        </div>
      </div>

      {/* 8. TikTok Affiliate Basket & CTA Badge (Starts at frame 210: 7s - 16s) */}
      {frame >= 210 && (
        <div
          style={{
            position: 'absolute',
            bottom: 140,
            left: 50,
            right: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            transform: `scale(${ctaScale * pulse})`,
            background: '#fbbf24',
            padding: '16px 24px',
            borderRadius: 24,
            boxShadow: '0 8px 30px rgba(251, 191, 36, 0.45)',
            border: '2px solid #ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontSize: 44 }}>🛒</span>
            <div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  color: '#78350f',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                }}
              >
                Giỏ hàng màu vàng
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#92400e' }}>
                {ctaText}
              </div>
            </div>
          </div>

          {price && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              {originalPrice && (
                <span
                  style={{
                    fontSize: 22,
                    color: '#92400e',
                    textDecoration: 'line-through',
                    fontWeight: 600,
                  }}
                >
                  {originalPrice}đ
                </span>
              )}
              <span
                style={{
                  background: '#dc2626',
                  color: '#ffffff',
                  padding: '8px 18px',
                  borderRadius: 14,
                  fontSize: 32,
                  fontWeight: 900,
                  letterSpacing: 0.5,
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.35)',
                }}
              >
                {price}đ
              </span>
            </div>
          )}
        </div>
      )}

      {/* 9. Product Name Watermark at Top Left */}
      <div
        style={{
          position: 'absolute',
          top: 60,
          left: 50,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: 'rgba(0, 0, 0, 0.5)',
          padding: '8px 18px',
          borderRadius: 20,
          border: '1px solid rgba(255, 255, 255, 0.15)',
        }}
      >
        <span style={{ fontSize: 20 }}>👗</span>
        <span style={{ fontSize: 20, fontWeight: 700, color: '#f3f4f6' }}>
          {productName}
        </span>
      </div>
    </AbsoluteFill>
  )
}

