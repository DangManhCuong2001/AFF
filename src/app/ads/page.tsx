"use client";

import { useEffect, useState } from "react";
import { Pause, Play, Plus, ShieldAlert, Zap } from "lucide-react";
import type {
  AdCampaign,
  AdRule,
  AdRuleAction,
  AdRuleLog,
  AdRuleMetric,
  AdRuleOperator,
} from "@/types/domain";

export default function AdsPage() {
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [rules, setRules] = useState<AdRule[]>([]);
  const [logs, setLogs] = useState<AdRuleLog[]>([]);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const [ruleName, setRuleName] = useState("");
  const [metric, setMetric] = useState<AdRuleMetric>("spend");
  const [operator, setOperator] = useState<AdRuleOperator>(">");
  const [threshold, setThreshold] = useState("200000");
  const [requireZeroLeads, setRequireZeroLeads] = useState(true);
  const [action, setAction] = useState<AdRuleAction>("pause_campaign");

  async function loadData() {
    const res = await fetch("/api/ads");
    const data = await res.json();
    setCampaigns(data.campaigns || []);
    setRules(data.rules || []);
    setLogs(data.logs || []);
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleSimulateHour() {
    setBusy(true);
    setBanner(null);
    await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "simulate_hour" }),
    });
    setBanner("Đã mô phỏng thêm 1 giờ chạy Facebook Ads cho các chiến dịch đang bật.");
    await loadData();
    setBusy(false);
  }

  async function handleEvaluateRules() {
    setBusy(true);
    setBanner(null);
    const res = await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "evaluate_rules" }),
    });
    const data = await res.json();
    const count = data.result?.triggeredCount ?? 0;
    setBanner(
      count > 0
        ? `Rule Engine đã kích hoạt ${count} hành động tự động! Xem chi tiết ở bảng Lịch sử bên dưới.`
        : "Đã quét toàn bộ campaign: chưa có chiến dịch nào vượt ngưỡng rule."
    );
    await loadData();
    setBusy(false);
  }

  async function handleToggleCampaign(c: AdCampaign) {
    await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_campaign",
        campaignId: c.id,
        status: c.status === "active" ? "paused" : "active",
      }),
    });
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Facebook Ads Automation & Rule Engine
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Kiểm thử logic tự động cắt lỗ / tăng ngân sách Facebook Ads trước khi nối Meta Marketing API thật.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleSimulateHour}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 text-pink-400" />
            Mô phỏng +1 giờ chạy Ads
          </button>
          <button
            onClick={handleEvaluateRules}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-medium shadow-lg shadow-pink-600/20 disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            Chạy kiểm tra Rule ngay
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-lg bg-pink-500/10 border border-pink-500/30 px-4 py-3 text-xs text-pink-200">
          {banner}
        </div>
      )}

      {/* Campaigns Table */}
      <div className="bg-[#111116] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 font-semibold text-sm text-white">
          Chiến dịch Facebook Ads ({campaigns.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="px-5 py-3 font-medium">Chiến dịch</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Ngân sách/ngày</th>
                <th className="px-4 py-3 font-medium">Đã chi</th>
                <th className="px-4 py-3 font-medium">CTR</th>
                <th className="px-4 py-3 font-medium">Tin nhắn (Leads)</th>
                <th className="px-4 py-3 font-medium">Giá Mess (CPL)</th>
                <th className="px-4 py-3 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80 text-zinc-200">
              {campaigns.map((c) => {
                const ctr =
                  c.impressions > 0
                    ? ((c.clicks / c.impressions) * 100).toFixed(2)
                    : "0.00";
                const cpl =
                  c.leads > 0 ? Math.round(c.spend / c.leads) : null;
                return (
                  <tr key={c.id} className="hover:bg-zinc-900/60">
                    <td className="px-5 py-3.5 font-medium text-white">
                      {c.name}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          c.status === "active"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {c.status === "active" ? "Đang chạy" : "Đã tạm dừng"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {c.dailyBudget.toLocaleString("vi-VN")}đ
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-pink-300">
                      {c.spend.toLocaleString("vi-VN")}đ
                    </td>
                    <td className="px-4 py-3.5">{ctr}%</td>
                    <td className="px-4 py-3.5">{c.leads}</td>
                    <td className="px-4 py-3.5">
                      {cpl !== null ? (
                        `${cpl.toLocaleString("vi-VN")}đ`
                      ) : (
                        <span className="text-rose-400 font-medium">
                          Chưa có mess
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        onClick={() => handleToggleCampaign(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-700 hover:border-pink-500/40 hover:bg-zinc-800 text-zinc-200"
                      >
                        {c.status === "active" ? (
                          <>
                            <Pause className="w-3 h-3" /> Tắt
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 text-pink-400" /> Bật lại
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rules + Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-sm text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-pink-400" />
            Luật tự động đang hoạt động ({rules.length})
          </h2>

          <div className="space-y-2.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs"
              >
                <div className="font-semibold text-white">{r.name}</div>
                <div className="text-zinc-400 mt-1">
                  Điều kiện:{" "}
                  <code className="bg-zinc-900 text-pink-300 px-1.5 py-0.5 rounded border border-zinc-800">
                    {r.metric.toUpperCase()} {r.operator}{" "}
                    {r.threshold.toLocaleString("vi-VN")}
                    {r.requireZeroLeads ? " AND leads == 0" : ""}
                  </code>{" "}
                  → <strong className="text-pink-400">{r.action}</strong>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ruleName.trim()) return;
              setBusy(true);
              await fetch("/api/ads", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "create_rule",
                  name: ruleName,
                  platform: "facebook",
                  metric,
                  operator,
                  threshold: Number(threshold),
                  requireZeroLeads,
                  ruleAction: action,
                }),
              });
              setRuleName("");
              await loadData();
              setBusy(false);
            }}
            className="pt-4 border-t border-zinc-800 space-y-3"
          >
            <div className="text-xs font-semibold text-zinc-200">
              Thêm Rule mới
            </div>
            <input
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="VD: Cắt lỗ khi CPL > 35.000đ"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white placeholder:text-zinc-600"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as AdRuleMetric)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-2 text-xs text-white"
              >
                <option value="spend">Chi tiêu (Spend)</option>
                <option value="cpl">Giá Mess (CPL)</option>
                <option value="ctr">CTR (%)</option>
              </select>
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value as AdRuleOperator)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-2 text-xs text-white"
              >
                <option value=">">&gt;</option>
                <option value=">=">&gt;=</option>
                <option value="<">&lt;</option>
                <option value="<=">&lt;=</option>
              </select>
              <input
                type="number"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-2 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={requireZeroLeads}
                  onChange={(e) => setRequireZeroLeads(e.target.checked)}
                  className="accent-pink-500"
                />
                Chỉ áp dụng khi 0 tin nhắn
              </label>

              <select
                value={action}
                onChange={(e) => setAction(e.target.value as AdRuleAction)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-xs text-white"
              >
                <option value="pause_campaign">Tắt Campaign</option>
                <option value="increase_budget_20">Tăng ngân sách +20%</option>
                <option value="alert_only">Chỉ cảnh báo</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busy || !ruleName.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-medium disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Lưu Rule
            </button>
          </form>
        </div>

        {/* Execution Logs */}
        <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-3">
          <h2 className="font-semibold text-sm text-white">
            Lịch sử thực thi Rule ({logs.length})
          </h2>
          {logs.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Chưa có log nào. Hãy bấm <strong className="text-pink-400">Chạy kiểm tra Rule ngay</strong> ở góc trên để test cắt lỗ chiến dịch 0 tin nhắn!
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {l.campaignName}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-pink-500/15 text-pink-300 border border-pink-500/30 font-medium shrink-0">
                      {l.actionTaken}
                    </span>
                  </div>
                  <div className="text-zinc-300">{l.message}</div>
                  <div className="text-[11px] text-zinc-500">
                    Rule: {l.ruleName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
