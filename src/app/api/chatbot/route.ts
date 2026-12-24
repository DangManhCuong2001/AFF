import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { generateSalesReply } from "@/lib/ai/engine";

export async function GET(req: NextRequest) {
  try {
    const conversationId = req.nextUrl.searchParams.get("conversationId");
    const [conversations, orders] = await Promise.all([
      store.listConversations(),
      store.listOrders(),
    ]);

    const activeId = conversationId || conversations[0]?.id || null;
    const messages = activeId ? await store.listMessages(activeId) : [];

    return NextResponse.json({
      conversations,
      activeConversationId: activeId,
      messages,
      orders,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải hội thoại" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // 1. Create a new test conversation
    if (body.action === "new_conversation") {
      const conv = await store.createConversation({
        platform: "facebook",
        externalUserId: `fb_sim_${Date.now()}`,
        customerName: body.customerName || `Khách test #${Math.floor(Math.random() * 900 + 100)}`,
      });
      await store.addMessage({
        conversationId: conv.id,
        sender: "ai",
        content:
          "Xin chào! Em là trợ lý AI bán hàng trên Facebook Page. Anh/chị đang quan tâm sản phẩm nào để em tư vấn ngay ạ?",
        metadata: { provider: "system" },
      });
      return NextResponse.json({ conversation: conv }, { status: 201 });
    }

    // 2. Toggle Human Takeover (AI on/off)
    if (body.action === "toggle_ai") {
      const updated = await store.updateConversation(body.conversationId, {
        aiEnabled: Boolean(body.aiEnabled),
      });
      return NextResponse.json({ conversation: updated });
    }

    // 3. Confirm or cancel a draft order
    if (body.action === "update_order_status") {
      const order = await store.updateOrderStatus(body.orderId, body.status);
      return NextResponse.json({ order });
    }

    // 4. Send message as human agent (when Human Takeover is active)
    if (body.action === "human_reply") {
      const msg = await store.addMessage({
        conversationId: body.conversationId,
        sender: "human",
        content: String(body.content || "").trim(),
      });
      return NextResponse.json({ message: msg });
    }

    // 5. Default: Customer sends message -> AI replies (if aiEnabled) & auto-creates draft order
    const conversationId = String(body.conversationId || "");
    const content = String(body.content || "").trim();
    if (!conversationId || !content) {
      return NextResponse.json(
        { error: "Thiếu conversationId hoặc nội dung tin nhắn" },
        { status: 400 }
      );
    }

    const conversations = await store.listConversations();
    const conv = conversations.find((c) => c.id === conversationId);
    if (!conv) {
      return NextResponse.json(
        { error: "Không tìm thấy hội thoại" },
        { status: 404 }
      );
    }

    const historyBefore = await store.listMessages(conversationId);
    const customerMessage = await store.addMessage({
      conversationId,
      sender: "customer",
      content,
    });

    if (!conv.aiEnabled) {
      return NextResponse.json({
        customerMessage,
        aiMessage: null,
        createdOrder: null,
        note: "AI đang tạm tắt (Human Takeover). Bạn có thể trả lời thủ công.",
      });
    }

    const [products, workspace] = await Promise.all([
      store.listProducts(),
      store.getWorkspace(),
    ]);

    const aiResult = await generateSalesReply({
      products,
      history: historyBefore,
      userMessage: content,
      providerPreference: workspace.aiProvider,
    });

    const aiMessage = await store.addMessage({
      conversationId,
      sender: "ai",
      content: aiResult.reply,
      metadata: {
        provider: aiResult.providerUsed,
        intent: aiResult.intent,
        extractedOrder: aiResult.extractedOrder
          ? {
              phone: aiResult.extractedOrder.phone,
              address: aiResult.extractedOrder.address,
              productName: aiResult.extractedOrder.productName,
              qty: aiResult.extractedOrder.qty,
            }
          : undefined,
      },
    });

    let createdOrder = null;
    if (aiResult.extractedOrder?.phone) {
      const matchedProduct =
        products.find((p) => p.id === aiResult.extractedOrder?.productId) ||
        products[0];
      const qty = aiResult.extractedOrder.qty || 1;
      const unitPrice =
        aiResult.extractedOrder.unitPrice ?? matchedProduct?.price ?? 0;

      createdOrder = await store.createOrder({
        conversationId,
        platform: conv.platform,
        customerName:
          aiResult.extractedOrder.customerName || conv.customerName,
        phone: aiResult.extractedOrder.phone,
        address:
          aiResult.extractedOrder.address || "Chờ xác nhận địa chỉ chi tiết",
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
        note: `Tự động trích xuất bởi AI (${aiResult.providerUsed})`,
      });

      await store.updateConversation(conversationId, { status: "ordered" });
    }

    return NextResponse.json({
      customerMessage,
      aiMessage,
      createdOrder,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý chatbot" },
      { status: 500 }
    );
  }
}
