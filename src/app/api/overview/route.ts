import { NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { PLANNED_PLATFORMS } from "@/lib/adapters/registry";

export async function GET() {
  try {
    const [
      workspace,
      products,
      channels,
      contents,
      conversations,
      orders,
      adCampaigns,
      adRules,
      adRuleLogs,
    ] = await Promise.all([
      store.getWorkspace(),
      store.listProducts(),
      store.listChannels(),
      store.listContents(),
      store.listConversations(),
      store.listOrders(),
      store.listAdCampaigns(),
      store.listAdRules(),
      store.listAdRuleLogs(),
    ]);

    return NextResponse.json({
      storageMode: store.getStorageMode(),
      aiKeysConfigured: {
        gemini: Boolean(process.env.GEMINI_API_KEY),
        openai: Boolean(process.env.OPENAI_API_KEY),
      },
      workspace,
      channels,
      plannedPlatforms: PLANNED_PLATFORMS,
      stats: {
        productsCount: products.length,
        publishedPostsCount: contents.filter((c) => c.status === "published")
          .length,
        draftPostsCount: contents.filter((c) => c.status !== "published")
          .length,
        openConversationsCount: conversations.filter((c) => c.status === "open")
          .length,
        ordersCount: orders.length,
        draftOrdersCount: orders.filter((o) => o.status === "draft").length,
        activeCampaignsCount: adCampaigns.filter((c) => c.status === "active")
          .length,
        totalAdSpend: adCampaigns.reduce((acc, c) => acc + c.spend, 0),
        activeRulesCount: adRules.filter((r) => r.isActive).length,
      },
      recentContents: contents.slice(0, 5),
      recentOrders: orders.slice(0, 5),
      recentAdLogs: adRuleLogs.slice(0, 5),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
