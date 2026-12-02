import {z} from 'zod'

const issueSchema = z.object({
  kind: z.enum(['identity', 'shape', 'color', 'count', 'branding', 'anatomy', 'contact', 'view', 'visibility']),
  detail: z.string().trim().min(1).max(240),
}).strict()

const reviewSchema = z.object({
  verdict: z.enum(['pass', 'review', 'reject']),
  confidence: z.enum(['high', 'low']),
  identity: z.enum(['match', 'drift', 'unclear']),
  product: z.enum(['match', 'mismatch', 'unclear']),
  anatomy: z.enum(['valid', 'invalid', 'unclear']),
  view: z.enum(['supported', 'unsupported', 'unclear']),
  issues: z.array(issueSchema).max(10),
}).strict()

export type FashionOutfitReview = z.infer<typeof reviewSchema>

export function parseFashionOutfitReview(value: unknown): FashionOutfitReview {
  const report = reviewSchema.parse(value)
  if (report.identity === 'drift' || report.product === 'mismatch' || report.anatomy === 'invalid' || report.view === 'unsupported') {
    report.verdict = 'reject'
  } else if (
    report.confidence === 'low'
    || report.identity === 'unclear'
    || report.product === 'unclear'
    || report.anatomy === 'unclear'
    || report.view === 'unclear'
    || report.issues.length > 0
  ) {
    report.verdict = 'review'
  }
  if (report.verdict === 'reject' && report.issues.length === 0) report.verdict = 'review'
  return report
}

export const canGenerateFashionVideo = (review?: FashionOutfitReview): boolean => review?.verdict === 'pass'
