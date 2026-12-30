import { NextResponse } from "next/server";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Private-Network": "true",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  try {
    const bgmDir = path.join(process.cwd(), "public", "bgm");
    if (!existsSync(bgmDir)) {
      return NextResponse.json({ tracks: [] }, { headers: CORS_HEADERS });
    }
    const entries = await readdir(bgmDir);
    const tracks = entries
      .filter((f) => /\.(mp3|m4a|mp4|wav|aac|ogg)$/i.test(f) && !f.startsWith("."))
      .sort((a, b) => a.localeCompare(b, "vi"));
    return NextResponse.json({ tracks }, { headers: CORS_HEADERS });
  } catch {
    return NextResponse.json({ tracks: [] }, { headers: CORS_HEADERS });
  }
}
