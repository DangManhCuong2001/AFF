import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { PLATFORM_FORMATS } from "@/lib/adapters/registry";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const [products, allContents, channels] = await Promise.all([
      store.listProducts(),
      store.listContents(),
      store.listChannels(),
    ]);

    const product = products.find((p) => p.id === id);
    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm" },
        { status: 404 }
      );
    }

    const contents = allContents.filter((c) => c.productId === id);
    return NextResponse.json({
      product,
      contents,
      channels,
      platformFormats: PLATFORM_FORMATS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải chi tiết sản phẩm" },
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
    await store.deleteProduct(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xóa sản phẩm" },
      { status: 500 }
    );
  }
}
