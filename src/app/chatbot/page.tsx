"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Plus,
  Send,
  ShoppingBag,
  User,
  XCircle,
} from "lucide-react";
import type { ChatMessage, Conversation, Order } from "@/types/domain";

const QUICK_PROMPTS = [
  "Bình giữ nhiệt bao nhiêu tiền vậy shop?",
  "Shop có freeship không, giao bao lâu?",
  "Cho mình đặt 2 bình giữ nhiệt màu trắng kem về 123 Cầu Giấy Hà Nội, SĐT 0987654321",
];

export default function ChatbotPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  async function loadData(convId?: string | null) {
    const query = convId ? `?conversationId=${encodeURIComponent(convId)}` : "";
    const res = await fetch(`/api/chatbot${query}`);
    const data = await res.json();
    setConversations(data.conversations || []);
    setActiveId(data.activeConversationId || null);
    setMessages(data.messages || []);
    setOrders(data.orders || []);
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  async function handleNewConversation() {
    const res = await fetch("/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "new_conversation" }),
    });
    const data = await res.json();
    if (data.conversation?.id) {
      await loadData(data.conversation.id);
    }
  }

  async function handleToggleAI() {
    if (!activeConv) return;
    await fetch("/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_ai",
        conversationId: activeConv.id,
        aiEnabled: !activeConv.aiEnabled,
      }),
    });
    await loadData(activeConv.id);
  }

  async function handleSend(textToSend?: string) {
    const content = (textToSend ?? input).trim();
    if (!content || !activeConv) return;
    setSending(true);
    setInput("");
    try {
      await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: activeConv.aiEnabled ? "customer_message" : "human_reply",
          conversationId: activeConv.id,
          content,
        }),
      });
      await loadData(activeConv.id);
    } finally {
      setSending(false);
    }
  }

  async function handleOrderStatus(
    orderId: string,
    status: "confirmed" | "cancelled"
  ) {
    await fetch("/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_order_status", orderId, status }),
    });
    await loadData(activeId);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Facebook Chatbot Chốt Đơn (Simulator & Webhook)
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Đóng vai khách hàng nhắn tin thử ngay tại đây. AI tự đọc Kho sản phẩm, tư vấn và tạo{" "}
            <strong className="text-pink-400">Đơn nháp</strong> khi phát hiện SĐT.
          </p>
        </div>
        <button
          onClick={handleNewConversation}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-pink-500/30 text-pink-300 text-xs font-medium"
        >
          <Plus className="w-4 h-4" />
          Tạo khách test mới
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Conversations */}
        <div className="lg:col-span-3 bg-[#111116] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800 text-xs font-semibold text-zinc-300">
            Hội thoại Facebook ({conversations.length})
          </div>
          <div className="divide-y divide-zinc-800/70 max-h-[540px] overflow-y-auto">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => loadData(c.id)}
                className={`w-full text-left px-4 py-3 text-xs transition-colors ${
                  c.id === activeId
                    ? "bg-pink-500/10 border-l-2 border-pink-500"
                    : "hover:bg-zinc-900"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white truncate">
                    {c.customerName}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      c.aiEnabled
                        ? "bg-pink-500/15 text-pink-300 border border-pink-500/30"
                        : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    {c.aiEnabled ? "AI ON" : "Tay"}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">
                  Trạng thái: {c.status === "ordered" ? "Đã lên đơn" : "Đang tư vấn"}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Center: Chat Simulator */}
        <div className="lg:col-span-5 bg-[#111116] border border-zinc-800 rounded-xl flex flex-col h-[580px]">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-sm text-white">
                {activeConv?.customerName || "Chọn hội thoại"}
              </div>
              <div className="text-[11px] text-zinc-400">
                {activeConv?.aiEnabled
                  ? "Vai KHÁCH HÀNG (AI tự trả lời)"
                  : "Human Takeover: AI đã tắt, nhắn vai CHỦ SHOP"}
              </div>
            </div>
            {activeConv && (
              <button
                onClick={handleToggleAI}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shrink-0 ${
                  activeConv.aiEnabled
                    ? "bg-pink-500/10 border-pink-500/30 text-pink-300 hover:bg-pink-500/20"
                    : "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
                }`}
              >
                {activeConv.aiEnabled ? "Tắt AI (Nhắn tay)" : "Bật lại AI"}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0b0b0f]">
            {messages.map((m) => {
              const isCustomer = m.sender === "customer";
              return (
                <div
                  key={m.id}
                  className={`flex gap-2 ${isCustomer ? "justify-end" : "justify-start"}`}
                >
                  {!isCustomer && (
                    <div className="w-7 h-7 rounded-full bg-pink-500/15 border border-pink-500/30 text-pink-300 flex items-center justify-center shrink-0 mt-0.5">
                      {m.sender === "ai" ? (
                        <Bot className="w-4 h-4" />
                      ) : (
                        <User className="w-4 h-4" />
                      )}
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      isCustomer
                        ? "bg-gradient-to-br from-pink-600 to-fuchsia-600 text-white rounded-br-sm shadow-md shadow-pink-600/20"
                        : m.sender === "human"
                          ? "bg-amber-500/15 text-amber-200 border border-amber-500/30 rounded-bl-sm"
                          : "bg-[#16161d] text-zinc-100 border border-zinc-800 rounded-bl-sm"
                    }`}
                  >
                    {m.content}
                    {m.metadata?.intent && (
                      <div className="mt-1.5 pt-1 border-t border-zinc-800 text-[10px] text-zinc-500">
                        Intent: {m.metadata.intent} · {m.metadata.provider}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {activeConv?.aiEnabled && (
            <div className="px-3 py-2 border-t border-zinc-800 bg-[#111116] flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(q)}
                  disabled={sending}
                  className="text-[11px] bg-zinc-900 hover:bg-pink-500/15 hover:text-pink-300 border border-zinc-800 hover:border-pink-500/30 text-zinc-400 px-2.5 py-1 rounded-full transition-colors truncate max-w-full"
                >
                  Thử: &ldquo;{q.slice(0, 38)}
                  {q.length > 38 ? "..." : ""}&rdquo;
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-zinc-800 bg-[#111116] flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activeConv?.aiEnabled
                  ? "Nhập tin nhắn vai khách (VD: Đặt 1 bình, SĐT 0987654321)..."
                  : "Nhập tin nhắn trả lời thủ công vai chủ shop..."
              }
              className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-pink-500/60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-sm font-medium disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              Gửi
            </button>
          </form>
        </div>

        {/* Right: Extracted Orders */}
        <div className="lg:col-span-4 bg-[#111116] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-pink-400" />
              Đơn hàng AI trích xuất ({orders.length})
            </span>
          </div>

          <div className="p-3 space-y-3 max-h-[530px] overflow-y-auto">
            {orders.length === 0 ? (
              <div className="text-xs text-zinc-500 text-center py-10 px-4">
                Chưa có đơn hàng nào. Hãy bấm nút gợi ý thứ 3 trong khung chat hoặc nhắn kèm{" "}
                <strong className="text-zinc-300">SĐT + Địa chỉ</strong> để xem AI tự động tạo đơn nháp!
              </div>
            ) : (
              orders.map((o) => (
                <div
                  key={o.id}
                  className="border border-zinc-800 rounded-lg p-3.5 text-xs space-y-2 bg-zinc-950/70"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {o.customerName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-medium ${
                        o.status === "confirmed"
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          : o.status === "cancelled"
                            ? "bg-zinc-800 text-zinc-400"
                            : "bg-pink-500/15 text-pink-300 border border-pink-500/30"
                      }`}
                    >
                      {o.status === "confirmed"
                        ? "Đã xác nhận"
                        : o.status === "cancelled"
                          ? "Đã hủy"
                          : "Đơn nháp"}
                    </span>
                  </div>

                  <div className="text-zinc-400 space-y-0.5">
                    <div>
                      <strong className="text-zinc-300">SĐT:</strong> {o.phone}
                    </div>
                    <div>
                      <strong className="text-zinc-300">Địa chỉ:</strong> {o.address}
                    </div>
                    <div>
                      <strong className="text-zinc-300">Sản phẩm:</strong>{" "}
                      {o.items
                        .map((i) => `${i.productName} x${i.qty}`)
                        .join(", ")}
                    </div>
                    <div className="text-pink-400 font-semibold pt-1">
                      Tổng tiền: {o.totalAmount.toLocaleString("vi-VN")}đ
                    </div>
                  </div>

                  {o.status === "draft" && (
                    <div className="flex gap-2 pt-2 border-t border-zinc-800">
                      <button
                        onClick={() => handleOrderStatus(o.id, "confirmed")}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md bg-pink-600 hover:bg-pink-500 text-white font-medium"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Xác nhận
                      </button>
                      <button
                        onClick={() => handleOrderStatus(o.id, "cancelled")}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 text-zinc-300 font-medium"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
