import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/db/store";

const BUCKET = "marketall-videos";

export async function POST(req: NextRequest) {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        {
          error: "Chưa cấu hình Supabase Storage",
          storageUnavailable: true,
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const ext = body.ext === "webm" ? "webm" : "mp4";
    const productId = String(body.productId || "general").replace(
      /[^a-zA-Z0-9_-]/g,
      ""
    );
    const filePath = `${productId}/${Date.now()}.${ext}`;

    // Ensure public bucket exists (idempotent)
    const { data: buckets } = await sb.storage.listBuckets();
    if (!buckets?.some((b) => b.name === BUCKET)) {
      await sb.storage.createBucket(BUCKET, {
        public: true,
        fileSizeLimit: 52_428_800,
        allowedMimeTypes: ["video/mp4", "video/webm"],
      });
    }

    const { data, error } = await sb.storage
      .from(BUCKET)
      .createSignedUploadUrl(filePath);

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Không tạo được Signed Upload URL" },
        { status: 500 }
      );
    }

    const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(filePath);

    return NextResponse.json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: filePath,
      publicUrl: pub.publicUrl,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cấp Signed URL" },
      { status: 500 }
    );
  }
}
