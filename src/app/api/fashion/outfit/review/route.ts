import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createFashionReviewAttestation } from "@/engines/fashion/fashion-attestation";
import { planLinaOutfitImage } from "@/engines/fashion/lina-v2";
import { reviewFashionOutfit } from "@/lib/ai/fashion-outfit-review";

export const runtime = "nodejs";
export const maxDuration = 30;

const image = z
  .string()
  .max(7_000_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/u);
const schema = z
  .object({
    productKind: z.enum([
      "apparel",
      "bag",
      "jewelry",
      "watch",
      "eyewear",
      "shoes",
      "hair_accessory",
    ]),
    shot: z.enum([
      "full_body_front",
      "full_body_3q_left",
      "side_left",
      "back",
      "half_body_front",
      "face_detail",
      "hand_detail",
    ]),
    sellerViews: z
      .array(
        z.enum(["front", "three_quarter", "side", "back", "detail", "pair"]),
      )
      .min(1)
      .max(6),
    verifiedVisibleDetails: z
      .array(z.string().min(1).max(180))
      .max(12)
      .default([]),
    sellerReference: image,
    outfitCandidate: image,
    planSignature: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict();

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host") || request.nextUrl.host;
  return origin === `${request.nextUrl.protocol}//${host}`;
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request))
      return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success)
      return NextResponse.json(
        { error: "INVALID_FASHION_REVIEW_REQUEST" },
        { status: 400 },
      );
    const { sellerReference, outfitCandidate, planSignature, ...input } =
      parsed.data;
    const plan = planLinaOutfitImage({ ...input, background: "studio" });
    if (!plan.ready)
      return NextResponse.json(
        { error: "FASHION_PLAN_BLOCKED", issues: plan.issues },
        { status: 422 },
      );
    const report = await reviewFashionOutfit(
      plan,
      sellerReference,
      outfitCandidate,
      planSignature,
    );
    const attestation =
      report.verdict === "pass"
        ? createFashionReviewAttestation({
            candidateImageUrl: outfitCandidate,
            planSignature,
            verdict: "pass",
          })
        : null;
    return NextResponse.json(
      { report, attestation },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code =
      error instanceof Error && /^[A-Z][A-Z0-9_]{1,70}$/u.test(error.message)
        ? error.message
        : "FASHION_REVIEW_FAILED";
    return NextResponse.json({ error: code }, { status: 400 });
  }
}
