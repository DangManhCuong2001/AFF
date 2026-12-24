import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";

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
