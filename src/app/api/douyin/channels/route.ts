import { NextRequest, NextResponse } from "next/server";
import {
  deleteDouyinChannel,
  listDouyinChannels,
  markDouyinVideoRemixed,
} from "@/lib/douyin-store";

export async function GET() {
  try {
    const channels = await listDouyinChannels();
    return NextResponse.json({ channels });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi đọc danh sách kênh Douyin." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      secUserId?: string;
      awemeId?: string;
      contentId?: string | null;
      videoUrl?: string | null;
    };
    if (!body.secUserId || !body.awemeId) {
      return NextResponse.json(
        { error: "Thiếu secUserId hoặc awemeId." },
        { status: 400 },
      );
    }
    const channel = await markDouyinVideoRemixed({
      secUserId: body.secUserId,
      awemeId: body.awemeId,
      contentId: body.contentId ?? null,
      videoUrl: body.videoUrl ?? null,
    });
    if (!channel) {
      return NextResponse.json({ error: "Không tìm thấy kênh." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, channel });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật trạng thái video." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const secUserId = req.nextUrl.searchParams.get("secUserId")?.trim() || "";
  if (!secUserId) {
    return NextResponse.json({ error: "Thiếu secUserId." }, { status: 400 });
  }
  const deleted = await deleteDouyinChannel(secUserId);
  return NextResponse.json({ ok: deleted });
}
