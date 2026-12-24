import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const patch: Record<string, unknown> = {};
    if (body.productId !== undefined) {
      const nextProductId =
        typeof body.productId === "string" && body.productId.trim()
          ? body.productId.trim()
          : null;
      patch.productId = nextProductId;
      if (nextProductId) {
        const products = await store.listProducts();
        const prod = products.find((p) => p.id === nextProductId);
        if (prod?.images?.[0]) {
          patch.thumbnailUrl = prod.images[0];
        }
      } else {
        patch.thumbnailUrl = null;
      }
    }
    if (typeof body.title === "string") patch.title = body.title;
    if (typeof body.body === "string") patch.body = body.body;

    const updated = await store.updateContent(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy nội dung" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, content: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật nội dung" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await store.deleteContent(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xóa nội dung" },
      { status: 500 }
    );
  }
}
