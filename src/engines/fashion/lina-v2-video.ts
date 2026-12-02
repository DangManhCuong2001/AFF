import {canGenerateFashionVideo, type FashionOutfitReview} from './fashion-outfit-review'
import {planLinaFashionMotion, planLinaOutfitImage, type FashionProductKind, type LinaShot, type SellerView} from './lina-v2'

export interface ReviewedFashionOutfit {
  imageUrl: string
  shot: LinaShot
  planSignature: string
  review: FashionOutfitReview
}

export interface FashionVideoIngredient {
  role: 'approved_outfit' | 'seller_product' | 'lina_identity'
  image: string
}

export interface FashionClipPlan {
  id: 'hero' | 'detail'
  durationSec: 8
  ingredients: FashionVideoIngredient[]
  prompt: string
}

export interface FashionVideoPlan {
  ready: boolean
  issues: string[]
  durationSec: 16
  clips: FashionClipPlan[]
}

const actions: Record<FashionProductKind, {hero: Parameters<typeof planLinaFashionMotion>[0]['action']; detail: Parameters<typeof planLinaFashionMotion>[0]['action']}> = {
  apparel: {hero: 'two_steps', detail: 'small_weight_shift'},
  bag: {hero: 'small_weight_shift', detail: 'hold_pose'},
  jewelry: {hero: 'hold_pose', detail: 'small_head_turn'},
  watch: {hero: 'hold_pose', detail: 'hold_pose'},
  eyewear: {hero: 'hold_pose', detail: 'small_head_turn'},
  shoes: {hero: 'two_steps', detail: 'hold_pose'},
  hair_accessory: {hero: 'hold_pose', detail: 'small_head_turn'},
}

const validImage = (value: string) => /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/u.test(value) || /^\/lina-v2-character-pack\/anchors\/[a-z0-9-]+\.jpg$/u.test(value)

export function planLinaFashionVideo(input: {
  productKind: FashionProductKind
  sellerViews: SellerView[]
  sellerProductImage: string
  hero: ReviewedFashionOutfit
  detail: ReviewedFashionOutfit
  verifiedVisibleDetails?: string[]
}): FashionVideoPlan {
  const issues: string[] = []
  if (!validImage(input.sellerProductImage)) issues.push('INVALID_SELLER_INGREDIENT')
  const validHeroShots: LinaShot[] = ['full_body_front', 'full_body_3q_left', 'half_body_front']
  const validDetailShots: LinaShot[] = ['full_body_front', 'full_body_3q_left', 'half_body_front', 'face_detail', 'hand_detail']
  if (!validHeroShots.includes(input.hero.shot)) issues.push('HERO_SHOT_MUST_BE_FULL_BODY_FRONT')
  if (!validDetailShots.includes(input.detail.shot)) issues.push('DETAIL_SHOT_UNSUPPORTED')

  const sources = [{id: 'hero' as const, value: input.hero}, {id: 'detail' as const, value: input.detail}]
  for (const source of sources) {
    if (!validImage(source.value.imageUrl) || !/^[a-f0-9]{64}$/u.test(source.value.planSignature)) issues.push(`${source.id.toUpperCase()}_SOURCE_INVALID`)
    if (!canGenerateFashionVideo(source.value.review)) issues.push(`${source.id.toUpperCase()}_OUTFIT_NOT_APPROVED`)
  }
  if (issues.length) return {ready: false, issues: [...new Set(issues)], durationSec: 16, clips: []}

  const clips: FashionClipPlan[] = []
  for (const source of sources) {
    const imagePlan = planLinaOutfitImage({shot: source.value.shot, productKind: input.productKind, sellerViews: input.sellerViews})
    if (!imagePlan.ready) {
      issues.push(...imagePlan.issues.map(issue => `${source.id.toUpperCase()}:${issue}`))
      continue
    }
    const isFullBodyDetail = source.id === 'detail' && (source.value.shot === 'full_body_front' || source.value.shot === 'full_body_3q_left')
    const action = isFullBodyDetail
      ? (input.productKind === 'apparel' ? 'small_weight_shift' : 'hold_pose')
      : (actions[input.productKind]?.[source.id] || (source.id === 'hero' ? 'two_steps' : 'small_weight_shift'))

    const motion = planLinaFashionMotion({
      action,
      productKind: input.productKind,
      sellerViews: input.sellerViews,
      shot: source.value.shot,
      verifiedVisibleDetails: input.verifiedVisibleDetails,
    })
    if (!motion.ready) {
      issues.push(...motion.issues.map(issue => `${source.id.toUpperCase()}:${issue}`))
      continue
    }
    const identity = imagePlan.anchors.identity[0]
    const ingredients: FashionVideoIngredient[] = [
      {role: 'approved_outfit', image: source.value.imageUrl},
      {role: 'seller_product', image: input.sellerProductImage},
      ...(identity ? [{role: 'lina_identity' as const, image: identity}] : []),
    ]
    const roleText = ingredients.map((ingredient, index) => {
      if (index === 0 || ingredient.role === 'approved_outfit') {
        return `Ingredient image ${index} is the exact first-frame and primary composition source.`
      }
      if (ingredient.role === 'seller_product') {
        const itemType = input.productKind === 'apparel' ? 'garment' : 'product'
        return `Ingredient image ${index} only verifies ${itemType} fidelity.`
      }
      return `Ingredient image ${index} only verifies Lina face identity.`
    }).join(' ')
    clips.push({
      id: source.id,
      durationSec: 8,
      ingredients,
      prompt: `${roleText} Keep one coherent Lina and one coherent product; do not collage, crossfade or transform between ingredient images.\n\n${motion.prompt}`,
    })
  }
  if (issues.length || clips.length !== 2) return {ready: false, issues: [...new Set(issues)], durationSec: 16, clips: []}
  return {ready: true, issues: [], durationSec: 16, clips}
}
