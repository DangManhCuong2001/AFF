import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AdCampaign,
  AdRule,
  AdRuleLog,
  ChannelConnection,
  ChatMessage,
  ContentItem,
  Conversation,
  Order,
  PlatformId,
  Product,
  SandboxDatabase,
  WorkspaceSettings,
} from "@/types/domain";
import {
  createInitialSandboxDatabase,
  createSampleProducts,
  DEFAULT_WORKSPACE_ID,
} from "./seed";

const DATA_DIR = process.env.VERCEL
  ? "/tmp/.vipee-data"
  : path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "sandbox-db.json");

let supabaseClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );
  }
  return supabaseClient;
}

function newId(prefix: string): string {
  if (isSupabaseConfigured()) return crypto.randomUUID();
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

async function readLocalDb(): Promise<SandboxDatabase> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf-8");
    return JSON.parse(raw) as SandboxDatabase;
  } catch {
    const initial = createInitialSandboxDatabase();
    await writeLocalDb(initial);
    return initial;
  }
}

async function writeLocalDb(db: SandboxDatabase): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(db, null, 2), "utf-8");
}

/**
 * Unified Data Store:
 * - Uses Supabase PostgreSQL when NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
 * - Falls back seamlessly to local JSON Sandbox DB (.data/sandbox-db.json) for instant zero-config testing.
 */
export const store = {
  getStorageMode(): "supabase" | "local-sandbox" {
    return isSupabaseConfigured() ? "supabase" : "local-sandbox";
  },

  async getWorkspace(): Promise<WorkspaceSettings> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data } = await sb
        .from("workspaces")
        .select("*")
        .eq("id", DEFAULT_WORKSPACE_ID)
        .single();
      if (data) {
        return {
          id: data.id,
          name: data.name,
          aiProvider: data.ai_provider,
          telegramChatId: data.telegram_chat_id,
        };
      }
    }
    const db = await readLocalDb();
    return db.workspace;
  },

  async updateWorkspace(
    patch: Partial<Omit<WorkspaceSettings, "id">>
  ): Promise<WorkspaceSettings> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("workspaces")
        .update({
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.aiProvider !== undefined
            ? { ai_provider: patch.aiProvider }
            : {}),
          ...(patch.telegramChatId !== undefined
            ? { telegram_chat_id: patch.telegramChatId }
            : {}),
        })
        .eq("id", DEFAULT_WORKSPACE_ID)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        name: data.name,
        aiProvider: data.ai_provider,
        telegramChatId: data.telegram_chat_id,
      };
    }
    const db = await readLocalDb();
    db.workspace = { ...db.workspace, ...patch };
    await writeLocalDb(db);
    return db.workspace;
  },

  // ---------------- PRODUCTS ----------------
  async listProducts(): Promise<Product[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("products")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        category: r.category,
        source: r.source || "manual",
        price: r.price,
        compareAtPrice: r.compare_at_price,
        description: r.description,
        usp: r.usp || [],
        faq: r.faq || [],
        shippingPolicy: r.shipping_policy,
        productUrl: r.product_url,
        images: r.images || [],
        affiliateUrl: r.affiliate_url,
        stockQty: r.stock_qty,
        isActive: r.is_active,
        createdAt: r.created_at,
      }));
    }
    const db = await readLocalDb();
    return db.products;
  },

  async createProduct(
    input: Omit<Product, "id" | "workspaceId" | "createdAt">
  ): Promise<Product> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("products")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          name: input.name,
          category: input.category,
          source: input.source || "manual",
          price: input.price,
          compare_at_price: input.compareAtPrice ?? null,
          description: input.description,
          usp: input.usp,
          faq: input.faq,
          shipping_policy: input.shippingPolicy,
          product_url: input.productUrl ?? null,
          images: input.images || [],
          affiliate_url: input.affiliateUrl ?? null,
          stock_qty: input.stockQty,
          is_active: input.isActive,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        name: data.name,
        category: data.category,
        source: data.source || "manual",
        price: data.price,
        compareAtPrice: data.compare_at_price,
        description: data.description,
        usp: data.usp || [],
        faq: data.faq || [],
        shippingPolicy: data.shipping_policy,
        productUrl: data.product_url,
        images: data.images || [],
        affiliateUrl: data.affiliate_url,
        stockQty: data.stock_qty,
        isActive: data.is_active,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const product: Product = {
      ...input,
      id: newId("prod"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now,
    };
    db.products.unshift(product);
    await writeLocalDb(db);
    return product;
  },

  async deleteProduct(id: string): Promise<void> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { error } = await sb.from("products").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return;
    }
    const db = await readLocalDb();
    db.products = db.products.filter((p) => p.id !== id);
    await writeLocalDb(db);
  },

  async seedSampleProducts(): Promise<Product[]> {
    const samples = createSampleProducts(DEFAULT_WORKSPACE_ID);
    const created: Product[] = [];
    for (const s of samples) {
      created.push(
        await this.createProduct({
          name: s.name,
          category: s.category,
          price: s.price,
          compareAtPrice: s.compareAtPrice,
          description: s.description,
          usp: s.usp,
          faq: s.faq,
          shippingPolicy: s.shippingPolicy,
          affiliateUrl: s.affiliateUrl,
          stockQty: s.stockQty,
          isActive: s.isActive,
        })
      );
    }
    return created;
  },

  // ---------------- CHANNELS ----------------
  async listChannels(): Promise<ChannelConnection[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("channel_connections")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID);
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        platform: r.platform,
        mode: r.mode,
        accountName: r.account_name,
        credentials: r.credentials || {},
        isActive: r.is_active,
        updatedAt: r.updated_at,
      }));
    }
    const db = await readLocalDb();
    return db.channels;
  },

  async getChannel(platform: PlatformId): Promise<ChannelConnection | null> {
    const list = await this.listChannels();
    const existing = list.find((c) => c.platform === platform);
    if (existing) return existing;
    // Auto-provision sandbox connection for newly enabled extensible platforms
    const labels: Record<PlatformId, string> = {
      facebook: "FB Page Test (Sandbox)",
      threads: "Threads Account (Sandbox)",
      tiktok: "TikTok Shop Test (Sandbox)",
      shopee: "Shopee Store Test (Sandbox)",
    };
    return this.upsertChannel(platform, {
      mode: "sandbox",
      accountName: labels[platform],
      isActive: true,
    });
  },

  async upsertChannel(
    platform: PlatformId,
    patch: Partial<Omit<ChannelConnection, "id" | "workspaceId" | "platform">>
  ): Promise<ChannelConnection> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const list = await this.listChannels();
      const existing = list.find((c) => c.platform === platform) || null;
      const merged = {
        workspace_id: DEFAULT_WORKSPACE_ID,
        platform,
        mode: patch.mode ?? existing?.mode ?? "sandbox",
        account_name:
          patch.accountName ?? existing?.accountName ?? `${platform} Account`,
        credentials: {
          ...(existing?.credentials || {}),
          ...(patch.credentials || {}),
        },
        is_active: patch.isActive ?? existing?.isActive ?? true,
        updated_at: now,
      };
      const { data, error } = await sb
        .from("channel_connections")
        .upsert(merged, { onConflict: "workspace_id,platform" })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        platform: data.platform,
        mode: data.mode,
        accountName: data.account_name,
        credentials: data.credentials || {},
        isActive: data.is_active,
        updatedAt: data.updated_at,
      };
    }
    const db = await readLocalDb();
    const idx = db.channels.findIndex((c) => c.platform === platform);
    if (idx >= 0) {
      db.channels[idx] = {
        ...db.channels[idx],
        ...patch,
        credentials: {
          ...db.channels[idx].credentials,
          ...(patch.credentials || {}),
        },
        updatedAt: now,
      };
      await writeLocalDb(db);
      return db.channels[idx];
    }
    const created: ChannelConnection = {
      id: newId("chan"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform,
      mode: patch.mode ?? "sandbox",
      accountName: patch.accountName ?? `${platform} Account`,
      credentials: patch.credentials ?? {},
      isActive: patch.isActive ?? true,
      updatedAt: now,
    };
    db.channels.push(created);
    await writeLocalDb(db);
    return created;
  },

  // ---------------- CONTENTS ----------------
  async listContents(): Promise<ContentItem[]> {
    const unpackMeta = (raw: unknown): {
      publishedPlatforms: ContentItem["publishedPlatforms"];
      affiliateLinks: ContentItem["affiliateLinks"];
    } => {
      const arr = Array.isArray(raw) ? raw : [];
      const metaEntry = arr.find(
        (x: Record<string, unknown>) => x && x.platform === "__affiliate_links__"
      ) as { links?: ContentItem["affiliateLinks"] } | undefined;
      const publishedPlatforms = arr.filter(
        (x: Record<string, unknown>) => x && x.platform !== "__affiliate_links__"
      ) as ContentItem["publishedPlatforms"];
      return {
        publishedPlatforms,
        affiliateLinks: Array.isArray(metaEntry?.links) ? metaEntry.links : [],
      };
    };

    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("content_items")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => {
        const { publishedPlatforms, affiliateLinks } = unpackMeta(
          r.published_platforms
        );
        return {
          id: r.id,
          workspaceId: r.workspace_id,
          productId: r.product_id,
          platform: r.platform,
          format: r.format,
          mediaType: r.media_type || "text",
          videoUrl: r.video_url,
          thumbnailUrl: r.thumbnail_url,
          durationSec: r.duration_sec,
          publishedPlatforms,
          affiliateLinks,
          title: r.title,
          body: r.body,
          hashtags: r.hashtags || [],
          cta: r.cta || "",
          status: r.status,
          scheduledAt: r.scheduled_at,
          publishedAt: r.published_at,
          externalPostId: r.external_post_id,
          publishLog: r.publish_log,
          createdAt: r.created_at,
        };
      });
    }
    const db = await readLocalDb();
    return db.contents;
  },

  async createContent(
    input: Omit<ContentItem, "id" | "workspaceId" | "createdAt">
  ): Promise<ContentItem> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("content_items")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          product_id: input.productId ?? null,
          platform: input.platform,
          format: input.format,
          media_type: input.mediaType || "text",
          video_url: input.videoUrl ?? null,
          thumbnail_url: input.thumbnailUrl ?? null,
          duration_sec: input.durationSec ?? null,
          published_platforms: input.publishedPlatforms || [],
          title: input.title,
          body: input.body,
          hashtags: input.hashtags,
          cta: input.cta,
          status: input.status,
          scheduled_at: input.scheduledAt ?? null,
          published_at: input.publishedAt ?? null,
          external_post_id: input.externalPostId ?? null,
          publish_log: input.publishLog ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        productId: data.product_id,
        platform: data.platform,
        format: data.format,
        mediaType: data.media_type || "text",
        videoUrl: data.video_url,
        thumbnailUrl: data.thumbnail_url,
        durationSec: data.duration_sec,
        publishedPlatforms: data.published_platforms || [],
        title: data.title,
        body: data.body,
        hashtags: data.hashtags || [],
        cta: data.cta || "",
        status: data.status,
        scheduledAt: data.scheduled_at,
        publishedAt: data.published_at,
        externalPostId: data.external_post_id,
        publishLog: data.publish_log,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const item: ContentItem = {
      ...input,
      id: newId("cnt"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now,
    };
    db.contents.unshift(item);
    await writeLocalDb(db);
    return item;
  },

  async updateContent(
    id: string,
    patch: Partial<ContentItem>
  ): Promise<ContentItem | null> {
    const sb = getSupabaseAdmin();
    if (sb) {
      // Preserve or merge __affiliate_links__ inside published_platforms JSONB cleanly (no SQL migration needed)
      let nextRawPublished: unknown[] | undefined = undefined;
      if (
        patch.publishedPlatforms !== undefined ||
        patch.affiliateLinks !== undefined
      ) {
        const { data: existingRow } = await sb
          .from("content_items")
          .select("published_platforms")
          .eq("id", id)
          .single();
        const rawArr = Array.isArray(existingRow?.published_platforms)
          ? existingRow.published_platforms
          : [];
        const existingMeta = rawArr.find(
          (x: Record<string, unknown>) => x && x.platform === "__affiliate_links__"
        ) as { links?: ContentItem["affiliateLinks"] } | undefined;
        const existingPubs = rawArr.filter(
          (x: Record<string, unknown>) => x && x.platform !== "__affiliate_links__"
        );
        const pubs =
          patch.publishedPlatforms !== undefined
            ? patch.publishedPlatforms
            : existingPubs;
        const links =
          patch.affiliateLinks !== undefined
            ? patch.affiliateLinks
            : existingMeta?.links || [];
        nextRawPublished =
          links.length > 0
            ? [...pubs, { platform: "__affiliate_links__", links }]
            : [...pubs];
      }

      const { data, error } = await sb
        .from("content_items")
        .update({
          ...(patch.productId !== undefined
            ? { product_id: patch.productId }
            : {}),
          ...(patch.thumbnailUrl !== undefined
            ? { thumbnail_url: patch.thumbnailUrl }
            : {}),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.body !== undefined ? { body: patch.body } : {}),
          ...(patch.videoUrl !== undefined
            ? { video_url: patch.videoUrl }
            : {}),
          ...(nextRawPublished !== undefined
            ? { published_platforms: nextRawPublished }
            : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.scheduledAt !== undefined
            ? { scheduled_at: patch.scheduledAt }
            : {}),
          ...(patch.publishedAt !== undefined
            ? { published_at: patch.publishedAt }
            : {}),
          ...(patch.externalPostId !== undefined
            ? { external_post_id: patch.externalPostId }
            : {}),
          ...(patch.publishLog !== undefined
            ? { publish_log: patch.publishLog }
            : {}),
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      const outRaw = Array.isArray(data.published_platforms)
        ? data.published_platforms
        : [];
      const outMeta = outRaw.find(
        (x: Record<string, unknown>) => x && x.platform === "__affiliate_links__"
      ) as { links?: ContentItem["affiliateLinks"] } | undefined;
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        productId: data.product_id,
        platform: data.platform,
        format: data.format,
        mediaType: data.media_type || "text",
        videoUrl: data.video_url,
        thumbnailUrl: data.thumbnail_url,
        durationSec: data.duration_sec,
        publishedPlatforms: outRaw.filter(
          (x: Record<string, unknown>) => x && x.platform !== "__affiliate_links__"
        ),
        affiliateLinks: Array.isArray(outMeta?.links) ? outMeta.links : [],
        title: data.title,
        body: data.body,
        hashtags: data.hashtags || [],
        cta: data.cta || "",
        status: data.status,
        scheduledAt: data.scheduled_at,
        publishedAt: data.published_at,
        externalPostId: data.external_post_id,
        publishLog: data.publish_log,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const idx = db.contents.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    db.contents[idx] = { ...db.contents[idx], ...patch };
    await writeLocalDb(db);
    return db.contents[idx];
  },

  async deleteContent(id: string): Promise<void> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { error } = await sb.from("content_items").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return;
    }
    const db = await readLocalDb();
    db.contents = db.contents.filter((c) => c.id !== id);
    await writeLocalDb(db);
  },

  // ---------------- CONVERSATIONS & MESSAGES ----------------
  async listConversations(): Promise<Conversation[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("conversations")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        platform: r.platform,
        externalUserId: r.external_user_id,
        customerName: r.customer_name,
        aiEnabled: r.ai_enabled,
        status: r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    }
    const db = await readLocalDb();
    return [...db.conversations].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  },

  async createConversation(input: {
    platform: PlatformId;
    externalUserId: string;
    customerName: string;
  }): Promise<Conversation> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("conversations")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          platform: input.platform,
          external_user_id: input.externalUserId,
          customer_name: input.customerName,
          ai_enabled: true,
          status: "open",
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        platform: data.platform,
        externalUserId: data.external_user_id,
        customerName: data.customer_name,
        aiEnabled: data.ai_enabled,
        status: data.status,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    }
    const db = await readLocalDb();
    const conv: Conversation = {
      id: newId("conv"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: input.platform,
      externalUserId: input.externalUserId,
      customerName: input.customerName,
      aiEnabled: true,
      status: "open",
      createdAt: now,
      updatedAt: now,
    };
    db.conversations.unshift(conv);
    await writeLocalDb(db);
    return conv;
  },

  async updateConversation(
    id: string,
    patch: Partial<Pick<Conversation, "aiEnabled" | "status" | "customerName">>
  ): Promise<Conversation | null> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("conversations")
        .update({
          ...(patch.aiEnabled !== undefined
            ? { ai_enabled: patch.aiEnabled }
            : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.customerName !== undefined
            ? { customer_name: patch.customerName }
            : {}),
          updated_at: now,
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        platform: data.platform,
        externalUserId: data.external_user_id,
        customerName: data.customer_name,
        aiEnabled: data.ai_enabled,
        status: data.status,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    }
    const db = await readLocalDb();
    const idx = db.conversations.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    db.conversations[idx] = {
      ...db.conversations[idx],
      ...patch,
      updatedAt: now,
    };
    await writeLocalDb(db);
    return db.conversations[idx];
  },

  async listMessages(conversationId: string): Promise<ChatMessage[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        sender: r.sender,
        content: r.content,
        metadata: r.metadata || {},
        createdAt: r.created_at,
      }));
    }
    const db = await readLocalDb();
    return db.messages.filter((m) => m.conversationId === conversationId);
  },

  async addMessage(
    input: Omit<ChatMessage, "id" | "createdAt">
  ): Promise<ChatMessage> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("messages")
        .insert({
          conversation_id: input.conversationId,
          sender: input.sender,
          content: input.content,
          metadata: input.metadata || {},
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      await sb
        .from("conversations")
        .update({ updated_at: now })
        .eq("id", input.conversationId);
      return {
        id: data.id,
        conversationId: data.conversation_id,
        sender: data.sender,
        content: data.content,
        metadata: data.metadata || {},
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const msg: ChatMessage = {
      ...input,
      id: newId("msg"),
      createdAt: now,
    };
    db.messages.push(msg);
    const convIdx = db.conversations.findIndex(
      (c) => c.id === input.conversationId
    );
    if (convIdx >= 0) db.conversations[convIdx].updatedAt = now;
    await writeLocalDb(db);
    return msg;
  },

  // ---------------- ORDERS ----------------
  async listOrders(): Promise<Order[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("orders")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        conversationId: r.conversation_id,
        platform: r.platform,
        customerName: r.customer_name,
        phone: r.phone,
        address: r.address,
        items: r.items || [],
        totalAmount: r.total_amount,
        status: r.status,
        note: r.note,
        createdAt: r.created_at,
      }));
    }
    const db = await readLocalDb();
    return db.orders;
  },

  async createOrder(
    input: Omit<Order, "id" | "workspaceId" | "createdAt">
  ): Promise<Order> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("orders")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          conversation_id: input.conversationId ?? null,
          platform: input.platform,
          customer_name: input.customerName,
          phone: input.phone,
          address: input.address,
          items: input.items,
          total_amount: input.totalAmount,
          status: input.status,
          note: input.note ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        conversationId: data.conversation_id,
        platform: data.platform,
        customerName: data.customer_name,
        phone: data.phone,
        address: data.address,
        items: data.items || [],
        totalAmount: data.total_amount,
        status: data.status,
        note: data.note,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const order: Order = {
      ...input,
      id: newId("ord"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now,
    };
    db.orders.unshift(order);
    await writeLocalDb(db);
    return order;
  },

  async updateOrderStatus(
    id: string,
    status: Order["status"]
  ): Promise<Order | null> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("orders")
        .update({ status })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        conversationId: data.conversation_id,
        platform: data.platform,
        customerName: data.customer_name,
        phone: data.phone,
        address: data.address,
        items: data.items || [],
        totalAmount: data.total_amount,
        status: data.status,
        note: data.note,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx < 0) return null;
    db.orders[idx].status = status;
    await writeLocalDb(db);
    return db.orders[idx];
  },

  // ---------------- ADS CAMPAIGNS & RULES ----------------
  async listAdCampaigns(): Promise<AdCampaign[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_campaigns")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        platform: r.platform,
        externalCampaignId: r.external_campaign_id,
        name: r.name,
        status: r.status,
        dailyBudget: r.daily_budget,
        spend: r.spend,
        impressions: r.impressions,
        clicks: r.clicks,
        leads: r.leads,
        updatedAt: r.updated_at,
      }));
    }
    const db = await readLocalDb();
    return db.adCampaigns;
  },

  async updateAdCampaign(
    id: string,
    patch: Partial<AdCampaign>
  ): Promise<AdCampaign | null> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_campaigns")
        .update({
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.dailyBudget !== undefined
            ? { daily_budget: patch.dailyBudget }
            : {}),
          ...(patch.spend !== undefined ? { spend: patch.spend } : {}),
          ...(patch.impressions !== undefined
            ? { impressions: patch.impressions }
            : {}),
          ...(patch.clicks !== undefined ? { clicks: patch.clicks } : {}),
          ...(patch.leads !== undefined ? { leads: patch.leads } : {}),
          updated_at: now,
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        platform: data.platform,
        externalCampaignId: data.external_campaign_id,
        name: data.name,
        status: data.status,
        dailyBudget: data.daily_budget,
        spend: data.spend,
        impressions: data.impressions,
        clicks: data.clicks,
        leads: data.leads,
        updatedAt: data.updated_at,
      };
    }
    const db = await readLocalDb();
    const idx = db.adCampaigns.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    db.adCampaigns[idx] = { ...db.adCampaigns[idx], ...patch, updatedAt: now };
    await writeLocalDb(db);
    return db.adCampaigns[idx];
  },

  async listAdRules(): Promise<AdRule[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_rules")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        platform: r.platform,
        name: r.name,
        metric: r.metric,
        operator: r.operator,
        threshold: Number(r.threshold),
        requireZeroLeads: r.require_zero_leads,
        action: r.action,
        isActive: r.is_active,
        createdAt: r.created_at,
      }));
    }
    const db = await readLocalDb();
    return db.adRules;
  },

  async createAdRule(
    input: Omit<AdRule, "id" | "workspaceId" | "createdAt">
  ): Promise<AdRule> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_rules")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          platform: input.platform,
          name: input.name,
          metric: input.metric,
          operator: input.operator,
          threshold: input.threshold,
          require_zero_leads: input.requireZeroLeads,
          action: input.action,
          is_active: input.isActive,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        platform: data.platform,
        name: data.name,
        metric: data.metric,
        operator: data.operator,
        threshold: Number(data.threshold),
        requireZeroLeads: data.require_zero_leads,
        action: data.action,
        isActive: data.is_active,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const rule: AdRule = {
      ...input,
      id: newId("rule"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now,
    };
    db.adRules.unshift(rule);
    await writeLocalDb(db);
    return rule;
  },

  async listAdRuleLogs(): Promise<AdRuleLog[]> {
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_rule_logs")
        .select("*")
        .eq("workspace_id", DEFAULT_WORKSPACE_ID)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw new Error(error.message);
      return (data || []).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        ruleId: r.rule_id,
        campaignId: r.campaign_id,
        ruleName: r.rule_name,
        campaignName: r.campaign_name,
        actionTaken: r.action_taken,
        message: r.message,
        createdAt: r.created_at,
      }));
    }
    const db = await readLocalDb();
    return db.adRuleLogs.slice(0, 30);
  },

  async addAdRuleLog(
    input: Omit<AdRuleLog, "id" | "workspaceId" | "createdAt">
  ): Promise<AdRuleLog> {
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb
        .from("ad_rule_logs")
        .insert({
          workspace_id: DEFAULT_WORKSPACE_ID,
          rule_id: input.ruleId ?? null,
          campaign_id: input.campaignId ?? null,
          rule_name: input.ruleName,
          campaign_name: input.campaignName,
          action_taken: input.actionTaken,
          message: input.message,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        id: data.id,
        workspaceId: data.workspace_id,
        ruleId: data.rule_id,
        campaignId: data.campaign_id,
        ruleName: data.rule_name,
        campaignName: data.campaign_name,
        actionTaken: data.action_taken,
        message: data.message,
        createdAt: data.created_at,
      };
    }
    const db = await readLocalDb();
    const log: AdRuleLog = {
      ...input,
      id: newId("log"),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now,
    };
    db.adRuleLogs.unshift(log);
    await writeLocalDb(db);
    return log;
  },
};
