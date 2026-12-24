import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";

const CreateProductSchema = z.object({
  action: z.literal("create").optional(),
  name: z.string().min(2),
  category: z.string().default("Chưa phân loại"),
  source: z
    .enum(["tiktokshop", "shopee", "facebook", "website", "manual"])
    .default("manual"),
  price: z.coerce.number().int().min(0).default(0),
  compareAtPrice: z.coerce.number().int().min(0).optional().nullable(),
  description: z.string().default(""),
  usp: z.array(z.string()).default([]),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  shippingPolicy: z.string().default(""),
  productUrl: z.string().optional().nullable(),
  images: z.array(z.string()).default([]),
  affiliateUrl: z.string().optional().nullable(),
  stockQty: z.coerce.number().int().min(0).default(0),
});

export async function GET() {
  try {
    const products = await store.listProducts();
    return NextResponse.json({ products });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải sản phẩm" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body?.action === "seed") {
      const seeded = await store.seedSampleProducts();
      return NextResponse.json({ products: seeded }, { status: 201 });
    }

    const parsed = CreateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu sản phẩm không hợp lệ", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const product = await store.createProduct({
      name: parsed.data.name,
      category: parsed.data.category || "Chưa phân loại",
      source: parsed.data.source,
      price: parsed.data.price,
      compareAtPrice: parsed.data.compareAtPrice ?? null,
      description: parsed.data.description,
      usp: parsed.data.usp.filter(Boolean),
      faq: parsed.data.faq.filter((f) => f.q && f.a),
      shippingPolicy: parsed.data.shippingPolicy,
      productUrl: parsed.data.productUrl ?? null,
      images: parsed.data.images.filter(Boolean),
      affiliateUrl: parsed.data.affiliateUrl ?? null,
      stockQty: parsed.data.stockQty,
      isActive: true,
    });

    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo sản phẩm" },
      { status: 500 }
    );
  }
}
