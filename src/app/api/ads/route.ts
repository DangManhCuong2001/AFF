import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import { evaluateAdRules } from "@/lib/rules/ads-engine";

const CreateRuleSchema = z.object({
  name: z.string().min(2),
  platform: z.enum(["facebook", "threads", "tiktok", "shopee"]).default("facebook"),
  metric: z.enum(["spend", "cpl", "ctr"]),
  operator: z.enum([">", "<", ">=", "<="]),
  threshold: z.coerce.number().min(0),
  requireZeroLeads: z.boolean().default(false),
  ruleAction: z.enum(["pause_campaign", "increase_budget_20", "alert_only"]),
});

export async function GET() {
  try {
    const [campaigns, rules, logs] = await Promise.all([
      store.listAdCampaigns(),
      store.listAdRules(),
      store.listAdRuleLogs(),
    ]);
    return NextResponse.json({ campaigns, rules, logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải dữ liệu Ads" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // 1. Evaluate all active rules against active campaigns
    if (body.action === "evaluate_rules") {
      const result = await evaluateAdRules();
      const [campaigns, logs] = await Promise.all([
        store.listAdCampaigns(),
        store.listAdRuleLogs(),
      ]);
      return NextResponse.json({ result, campaigns, logs });
    }

    // 2. Simulate 1 hour of Facebook Ads traffic
    if (body.action === "simulate_hour") {
      const campaigns = await store.listAdCampaigns();
      for (const c of campaigns) {
        if (c.status !== "active") continue;
        const addedSpend = Math.floor(Math.random() * 65000) + 35000;
        const addedImpressions = Math.floor(Math.random() * 2500) + 1200;
        const addedClicks = Math.floor(
          addedImpressions * (0.01 + Math.random() * 0.025)
        );
        const addedLeads =
          c.leads === 0 && Math.random() < 0.65
            ? 0
            : Math.floor(Math.random() * 5);

        await store.updateAdCampaign(c.id, {
          spend: c.spend + addedSpend,
          impressions: c.impressions + addedImpressions,
          clicks: c.clicks + addedClicks,
          leads: c.leads + addedLeads,
        });
      }
      const updated = await store.listAdCampaigns();
      return NextResponse.json({ campaigns: updated });
    }

    // 3. Toggle campaign active/paused
    if (body.action === "toggle_campaign") {
      const updated = await store.updateAdCampaign(body.campaignId, {
        status: body.status === "active" ? "active" : "paused",
      });
      return NextResponse.json({ campaign: updated });
    }

    // 4. Create a new automation rule
    if (body.action === "create_rule") {
      const parsed = CreateRuleSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Rule không hợp lệ", details: parsed.error.issues },
          { status: 400 }
        );
      }
      const rule = await store.createAdRule({
        name: parsed.data.name,
        platform: parsed.data.platform,
        metric: parsed.data.metric,
        operator: parsed.data.operator,
        threshold: parsed.data.threshold,
        requireZeroLeads: parsed.data.requireZeroLeads,
        action: parsed.data.ruleAction,
        isActive: true,
      });
      return NextResponse.json({ rule }, { status: 201 });
    }

    return NextResponse.json({ error: "Action không hợp lệ" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý Ads" },
      { status: 500 }
    );
  }
}
