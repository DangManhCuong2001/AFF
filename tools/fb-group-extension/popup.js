const DEFAULT_BASE = "auto";

async function refreshPopup() {
  const { apiBase, lastStatus } = await chrome.storage.local.get({
    apiBase: DEFAULT_BASE,
    lastStatus: null,
  });
  const selectEl = document.getElementById("apiBaseSelect");
  const connEl = document.getElementById("connStatus");
  const countEl = document.getElementById("pendingCount");

  selectEl.value = apiBase || DEFAULT_BASE;

  if (lastStatus && lastStatus.connected) {
    const label = lastStatus.activeBase?.includes("localhost")
      ? "Local"
      : "Live";
    connEl.textContent = lastStatus.paused
      ? `${label} (Tạm dừng)`
      : `Đã kết nối (${label})`;
    connEl.className = "ok";
    countEl.textContent = String(lastStatus.pendingCount || 0);
  } else {
    connEl.textContent = "Chưa kết nối";
    connEl.className = "err";
    countEl.textContent = "0";
  }
}

document.getElementById("apiBaseSelect").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ apiBase: e.target.value });
  await chrome.runtime.sendMessage({ type: "POLL_NOW" });
  await refreshPopup();
});

document.getElementById("checkBtn").addEventListener("click", async () => {
  const btn = document.getElementById("checkBtn");
  btn.disabled = true;
  btn.textContent = "Đang kiểm tra...";
  await chrome.runtime.sendMessage({ type: "POLL_NOW" });
  await refreshPopup();
  btn.disabled = false;
  btn.textContent = "Kiểm tra lịch ngay";
});

void refreshPopup();
