"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Save } from "lucide-react";
import type { AIProviderType, ChannelConnection, ChannelMode } from "@/types/domain";

export default function SettingsPage() {
  const [storageMode, setStorageMode] = useState<string>("local-sandbox");
  const [aiKeys, setAiKeys] = useState({ gemini: false, openai: false });
  const [workspaceName, setWorkspaceName] = useState("Marketall Workspace");
  const [aiProvider, setAiProvider] = useState<AIProviderType>("auto");
  const [fbMode, setFbMode] = useState<ChannelMode>("sandbox");
  const [accountName, setAccountName] = useState("FB Page Test (Sandbox)");
  const [pageId, setPageId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [adAccountId, setAdAccountId] = useState("");
  const [verifyToken, setVerifyToken] = useState("automkt_verify_token");
  const [tiktokMode, setTiktokMode] = useState<ChannelMode>("sandbox");
  const [tiktokAccountName, setTiktokAccountName] = useState("TikTok Shop Test");
  const [tiktokRefreshToken, setTiktokRefreshToken] = useState("");
  const [tiktokOAuth, setTiktokOAuth] = useState<{
    connected: boolean;
    openId?: string;
    scope?: string;
  }>({ connected: false });
  const [plannedPlatforms, setPlannedPlatforms] = useState<
    { id: string; name: string; status: string; note: string }[]
  >([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingFb, setTestingFb] = useState(false);
  const [fbTestResult, setFbTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        setStorageMode(data.storageMode);
        setAiKeys(data.aiKeysConfigured || { gemini: false, openai: false });
        setWorkspaceName(data.workspace?.name || "Marketall Workspace");
        setAiProvider(data.workspace?.aiProvider || "auto");
        setPlannedPlatforms(data.plannedPlatforms || []);

        const fb = (data.channels || []).find(
          (c: ChannelConnection) => c.platform === "facebook"
        );
        if (fb) {
          setFbMode(fb.mode);
          setAccountName(fb.accountName);
          setPageId(fb.credentials?.pageId || "");
          setAccessToken(fb.credentials?.accessToken || "");
          setAdAccountId(fb.credentials?.adAccountId || "");
          setVerifyToken(fb.credentials?.verifyToken || "automkt_verify_token");
        }
        const tt = (data.channels || []).find(
          (c: ChannelConnection) => c.platform === "tiktok"
        );
        if (tt) {
          setTiktokMode(tt.mode);
          setTiktokAccountName(tt.accountName);
          setTiktokRefreshToken(tt.credentials?.accessToken || "");
        }
      });
    fetch("/api/tiktok/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) {
          setTiktokOAuth({
            connected: Boolean(s.connected),
            openId: s.openId,
            scope: s.scope,
          });
        }
      })
      .catch(() => {});
  }, []);

  async function handleTestFacebook() {
    setTestingFb(true);
    setFbTestResult(null);
    try {
      const res = await fetch("/api/facebook/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId, accessToken }),
      });
      const data = await res.json();
      if (data.ok && data.page) {
        setPageId(data.page.id);
        setAccountName(data.page.name);
        setFbMode("live");
        setFbTestResult({
          ok: true,
          text: `${data.message} Đã tự điền Page ID & chuyển sang chế độ Live — nhớ bấm "Lưu cài đặt" bên phải.`,
        });
      } else {
        setFbTestResult({
          ok: false,
          text: data.error || "Kết nối Facebook thất bại.",
        });
      }
    } finally {
      setTestingFb(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspace: { name: workspaceName, aiProvider },
        facebookChannel: {
          mode: fbMode,
          accountName,
          pageId,
          accessToken,
          adAccountId,
          verifyToken,
        },
        tiktokChannel: {
          mode: tiktokMode,
          accountName: tiktokAccountName,
          refreshToken: tiktokRefreshToken,
        },
      }),
    });
    if (res.ok) {
      setSavedMsg("Đã lưu cấu hình thành công!");
    }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Kênh kết nối & Cài đặt hệ thống
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Chuyển đổi linh hoạt giữa chế độ <strong className="text-zinc-200">Sandbox</strong> và{" "}
          <strong className="text-pink-400">Facebook Live API</strong>, cấu hình AI Provider và quản lý kiến trúc mở rộng kênh.
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {savedMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm text-white">
              Cấu hình Facebook Adapter
            </h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-300 border border-pink-500/30">
              Kênh chính MVP
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFbMode("sandbox")}
              className={`p-3 rounded-lg border text-left text-xs transition-colors ${
                fbMode === "sandbox"
                  ? "border-pink-500/60 bg-pink-500/10"
                  : "border-zinc-800 bg-zinc-950"
              }`}
            >
              <div className="font-semibold text-white">Sandbox (Giả lập)</div>
              <div className="text-zinc-400 mt-0.5">
                Test toàn bộ luồng không cần Page Token.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFbMode("live")}
              className={`p-3 rounded-lg border text-left text-xs transition-colors ${
                fbMode === "live"
                  ? "border-pink-500/60 bg-pink-500/10"
                  : "border-zinc-800 bg-zinc-950"
              }`}
            >
              <div className="font-semibold text-white">Live (Graph API)</div>
              <div className="text-zinc-400 mt-0.5">
                Đăng bài & gửi Messenger thật qua Meta API.
              </div>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Tên Page hiển thị
            </label>
            <input
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Facebook Page ID (dùng khi chạy Live)
            </label>
            <input
              value={pageId}
              onChange={(e) => setPageId(e.target.value)}
              placeholder="VD: 109876543210987"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white font-mono placeholder:text-zinc-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Page Access Token (dùng khi chạy Live)
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="EAA..."
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white font-mono placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={handleTestFacebook}
                disabled={testingFb}
                className="px-3.5 py-2 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/40 text-pink-200 text-xs font-semibold shrink-0 disabled:opacity-50"
              >
                {testingFb ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
              </button>
            </div>
            {fbTestResult && (
              <p
                className={`mt-2 text-xs rounded-lg px-3 py-2 border ${
                  fbTestResult.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                {fbTestResult.text}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Ad Account ID
              </label>
              <input
                value={adAccountId}
                onChange={(e) => setAdAccountId(e.target.value)}
                placeholder="act_123456"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Webhook Verify Token
              </label>
              <input
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white font-mono"
              />
            </div>
          </div>

          <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-xs text-zinc-400">
            <strong className="text-zinc-200">Messenger Webhook URL:</strong>{" "}
            <code className="text-pink-400">/api/webhooks/facebook</code>
            <p className="mt-1 text-[11px] text-zinc-500">
              Khi deploy lên Vercel hoặc chạy ngrok, dán URL này vào Meta Developer App cùng Verify Token phía trên để nhận tin nhắn thật.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-sm text-white">
              Workspace & AI Engine
            </h2>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Tên Workspace
              </label>
              <input
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                AI Provider
              </label>
              <select
                value={aiProvider}
                onChange={(e) =>
                  setAiProvider(e.target.value as AIProviderType)
                }
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white"
              >
                <option value="auto">
                  Tự động (Ưu tiên Gemini → OpenAI → Smart Mock)
                </option>
                <option value="gemini">Google Gemini API</option>
                <option value="openai">OpenAI API</option>
                <option value="mock">Smart Mock AI (Không tốn phí API)</option>
              </select>
              <div className="mt-2 flex gap-2 text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded ${
                    aiKeys.gemini
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                  }`}
                >
                  GEMINI_API_KEY: {aiKeys.gemini ? "Đã gắn" : "Chưa có"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded ${
                    aiKeys.openai
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                  }`}
                >
                  OPENAI_API_KEY: {aiKeys.openai ? "Đã gắn" : "Chưa có"}
                </span>
              </div>
            </div>

            <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-xs text-zinc-400">
              <strong className="text-zinc-200">Trạng thái Database:</strong>{" "}
              {storageMode === "supabase"
                ? "Đang kết nối Supabase PostgreSQL"
                : "Đang chạy Local Sandbox (.data/sandbox-db.json). Thêm NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY vào .env.local để chuyển sang Supabase."}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-sm font-medium shadow-lg shadow-pink-600/20 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "Đang lưu..." : "Lưu cài đặt"}
            </button>
          </div>

          <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm text-white">
                Cấu hình TikTok OAuth & Posting API
              </h2>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                  tiktokOAuth.connected
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-pink-500/15 text-pink-300 border-pink-500/30"
                }`}
              >
                {tiktokOAuth.connected ? "Đã kết nối OAuth" : "Chưa login OAuth"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTiktokMode("sandbox")}
                className={`p-3 rounded-lg border text-left text-xs ${
                  tiktokMode === "sandbox"
                    ? "border-pink-500/60 bg-pink-500/10"
                    : "border-zinc-800 bg-zinc-950"
                }`}
              >
                <div className="font-semibold text-white">Sandbox</div>
                <div className="text-zinc-400 mt-0.5">Giả lập đăng video</div>
              </button>
              <button
                type="button"
                onClick={() => setTiktokMode("live")}
                className={`p-3 rounded-lg border text-left text-xs ${
                  tiktokMode === "live"
                    ? "border-pink-500/60 bg-pink-500/10"
                    : "border-zinc-800 bg-zinc-950"
                }`}
              >
                <div className="font-semibold text-white">Live (TikTok API)</div>
                <div className="text-zinc-400 mt-0.5">Đẩy MP4 thật lên TikTok</div>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/tiktok/auth?returnTo=/settings"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg btn-pink-glow text-white text-xs font-semibold"
              >
                Kết nối TikTok OAuth
              </a>
              {tiktokOAuth.connected && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/tiktok/status", { method: "DELETE" });
                    setTiktokOAuth({ connected: false });
                  }}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-300 hover:text-white"
                >
                  Ngắt kết nối
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                TikTok Refresh Token (tùy chọn để đăng Live từ localhost)
              </label>
              <input
                type="password"
                value={tiktokRefreshToken}
                onChange={(e) => setTiktokRefreshToken(e.target.value)}
                placeholder="rft...."
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600"
              />
            </div>
          </div>

          <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-3">
            <h2 className="font-semibold text-sm text-white">
              Lộ trình mở rộng kênh (Adapter Registry)
            </h2>
            {plannedPlatforms.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between text-xs py-2 border-b last:border-b-0 border-zinc-800/80"
              >
                <div>
                  <div className="font-medium text-zinc-100">{p.name}</div>
                  <div className="text-zinc-500">{p.note}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full font-medium shrink-0 ${
                    p.status === "active"
                      ? "bg-pink-500/15 text-pink-300 border border-pink-500/30"
                      : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {p.status === "active" ? "Active" : "Planned"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
