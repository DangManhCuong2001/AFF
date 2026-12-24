import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { generateSalesReply } from "@/lib/ai/engine";
import { getChannelAdapter } from "@/lib/adapters/registry";

/**
 * Meta Webhook Verification (GET)
 * Configure Callback URL in Meta Developer App: https://<your-domain>/api/webhooks/facebook
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  const fbChannel = await store.getChannel("facebook");
  const expectedToken =
    fbChannel?.credentials.verifyToken ||
    process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN ||
    "automkt_verify_token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * Meta Messenger Webhook Event Receiver (POST)
 * Reuses the exact same Sales AI Engine + Order extraction pipeline as the Web Simulator.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.object !== "page") {
      return NextResponse.json({ ignored: true }, { status: 200 });
    }

    const fbChannel = await store.getChannel("facebook");
    const [products, workspace, conversations] = await Promise.all([
      store.listProducts(),
      store.getWorkspace(),
      store.listConversations(),
    ]);

    for (const entry of body.entry || []) {
      for (const event of entry.messaging || []) {
        const senderId = event.sender?.id;
        const text = event.message?.text;
        if (!senderId || !text || event.message?.is_echo) continue;

        let conv = conversations.find(
          (c) => c.platform === "facebook" && c.externalUserId === senderId
        );
        if (!conv) {
          conv = await store.createConversation({
            platform: "facebook",
            externalUserId: senderId,
            customerName: `FB User ${senderId.slice(-4)}`,
          });
        }

        const history = await store.listMessages(conv.id);
        await store.addMessage({
          conversationId: conv.id,
          sender: "customer",
          content: text,
        });

        if (!conv.aiEnabled) continue;

        const aiResult = await generateSalesReply({
          products,
          history,
          userMessage: text,
          providerPreference: workspace.aiProvider,
        });

        await store.addMessage({
          conversationId: conv.id,
          sender: "ai",
          content: aiResult.reply,
          metadata: {
            provider: aiResult.providerUsed,
            intent: aiResult.intent,
          },
        });

        if (aiResult.extractedOrder?.phone) {
          const matchedProduct =
            products.find((p) => p.id === aiResult.extractedOrder?.productId) ||
            products[0];
          const qty = aiResult.extractedOrder.qty || 1;
          const unitPrice =
            aiResult.extractedOrder.unitPrice ?? matchedProduct?.price ?? 0;

          await store.createOrder({
            conversationId: conv.id,
            platform: "facebook",
            customerName: conv.customerName,
            phone: aiResult.extractedOrder.phone,
            address:
              aiResult.extractedOrder.address || "Chờ xác nhận địa chỉ",
            items: [
              {
                productId: matchedProduct?.id,
                productName:
                  aiResult.extractedOrder.productName ||
                  matchedProduct?.name ||
                  "Sản phẩm",
                qty,
                unitPrice,
              },
            ],
            totalAmount: unitPrice * qty,
            status: "draft",
            note: "Tạo tự động từ Facebook Messenger Webhook",
          });
        }

        if (fbChannel) {
          const adapter = getChannelAdapter("facebook");
          await adapter.sendMessage(senderId, aiResult.reply, fbChannel);
        }
      }
    }

    return NextResponse.json({ status: "EVENT_RECEIVED" }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook error" },
      { status: 500 }
    );
  }
}
