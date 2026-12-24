import type {
  AdCampaign,
  AdRule,
  AdRuleLog,
  ChannelConnection,
} from "@/types/domain";
import { getChannelAdapter } from "@/lib/adapters/registry";
import { store } from "@/lib/db/store";

export function computeCampaignMetrics(c: AdCampaign) {
  const ctr = c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0;
  const cpl = c.leads > 0 ? Math.round(c.spend / c.leads) : null;
  return {
    ctr: Number(ctr.toFixed(2)),
    cpl,
  };
}

function compare(value: number, op: AdRule["operator"], threshold: number): boolean {
  switch (op) {
    case ">":
      return value > threshold;
    case ">=":
      return value >= threshold;
    case "<":
      return value < threshold;
    case "<=":
      return value <= threshold;
  }
}

export function doesRuleMatchCampaign(rule: AdRule, campaign: AdCampaign): boolean {
  if (!rule.isActive) return false;
  if (campaign.status !== "active") return false;
  if (rule.platform !== campaign.platform) return false;
  if (rule.requireZeroLeads && campaign.leads > 0) return false;

  const { ctr, cpl } = computeCampaignMetrics(campaign);

  if (rule.metric === "spend") {
    return compare(campaign.spend, rule.operator, rule.threshold);
  }
  if (rule.metric === "ctr") {
    return compare(ctr, rule.operator, rule.threshold);
  }
  if (rule.metric === "cpl") {
    if (cpl === null) return false;
    return compare(cpl, rule.operator, rule.threshold);
  }
  return false;
}

export async function evaluateAdRules(): Promise<{
  evaluatedCampaigns: number;
  triggeredCount: number;
  logs: AdRuleLog[];
}> {
  const [campaigns, rules, channels] = await Promise.all([
    store.listAdCampaigns(),
    store.listAdRules(),
    store.listChannels(),
  ]);

  const channelMap = new Map<string, ChannelConnection>(
    channels.map((c) => [c.platform, c])
  );

  const createdLogs: AdRuleLog[] = [];

  for (const campaign of campaigns) {
    if (campaign.status !== "active") continue;
    const connection = channelMap.get(campaign.platform);
    if (!connection) continue;

    for (const rule of rules) {
      if (!doesRuleMatchCampaign(rule, campaign)) continue;

      const adapter = getChannelAdapter(campaign.platform);
      let actionLog = "";

      if (rule.action === "pause_campaign") {
        const res = await adapter.pauseCampaign(campaign, connection);
        if (res.ok) {
          await store.updateAdCampaign(campaign.id, { status: "paused" });
          campaign.status = "paused";
        }
        actionLog = res.log;
      } else if (rule.action === "increase_budget_20") {
        const newBudget = Math.round(campaign.dailyBudget * 1.2);
        const res = await adapter.updateCampaignBudget(
          campaign,
          newBudget,
          connection
        );
        if (res.ok) {
          await store.updateAdCampaign(campaign.id, { dailyBudget: newBudget });
          campaign.dailyBudget = newBudget;
        }
        actionLog = res.log;
      } else {
        actionLog = `[ALERT] Chiến dịch "${campaign.name}" khớp rule "${rule.name}".`;
      }

      const log = await store.addAdRuleLog({
        ruleId: rule.id,
        campaignId: campaign.id,
        ruleName: rule.name,
        campaignName: campaign.name,
        actionTaken: rule.action,
        message: actionLog,
      });
      createdLogs.push(log);

      // If campaign was paused, stop evaluating further rules on it
      if (rule.action === "pause_campaign") break;
    }
  }

  return {
    evaluatedCampaigns: campaigns.length,
    triggeredCount: createdLogs.length,
    logs: createdLogs,
  };
}
