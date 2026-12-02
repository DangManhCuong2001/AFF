import {createHash, createHmac, timingSafeEqual} from 'node:crypto'

export interface FashionReviewAttestationPayload {
  candidateHash: string
  planSignature: string
  verdict: 'pass'
  issuedAt: number
}

function getSecret(): string {
  return (
    process.env.FASHION_ATTESTATION_SECRET?.trim() ||
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    'vipee-fashion-isolated-attestation-secret-2026'
  )
}

export function hashCandidateImage(dataUrl: string): string {
  return createHash('sha256').update(dataUrl.trim()).digest('hex')
}

export function createFashionReviewAttestation(input: {
  candidateImageUrl: string
  planSignature: string
  verdict: 'pass'
}): string {
  if (input.verdict !== 'pass') {
    throw new Error('ATTESTATION_ONLY_FOR_PASS')
  }
  if (!/^[a-f0-9]{64}$/u.test(input.planSignature)) {
    throw new Error('INVALID_PLAN_SIGNATURE')
  }

  const payload: FashionReviewAttestationPayload = {
    candidateHash: hashCandidateImage(input.candidateImageUrl),
    planSignature: input.planSignature,
    verdict: 'pass',
    issuedAt: Date.now(),
  }

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', getSecret()).update(payloadB64).digest('base64url')
  return `${payloadB64}.${signature}`
}

export function verifyFashionReviewAttestation(input: {
  candidateImageUrl: string
  planSignature: string
  attestation: string
  maxAgeMs?: number
}): boolean {
  try {
    if (typeof input.attestation !== 'string' || !input.attestation.includes('.')) return false
    const [payloadB64, providedSignature] = input.attestation.split('.')
    if (!payloadB64 || !providedSignature) return false

    const expectedSignature = createHmac('sha256', getSecret()).update(payloadB64).digest('base64url')
    const sigA = Buffer.from(providedSignature)
    const sigB = Buffer.from(expectedSignature)
    if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) {
      return false
    }

    const payload: FashionReviewAttestationPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    )

    if (payload.verdict !== 'pass') return false
    if (payload.planSignature !== input.planSignature) return false

    const expectedCandidateHash = hashCandidateImage(input.candidateImageUrl)
    if (payload.candidateHash !== expectedCandidateHash) return false

    const maxAge = input.maxAgeMs ?? 24 * 60 * 60 * 1000 // default 24 hours
    const now = Date.now()
    if (now - payload.issuedAt > maxAge || payload.issuedAt > now + 60_000) {
      return false
    }

    return true
  } catch {
    return false
  }
}

