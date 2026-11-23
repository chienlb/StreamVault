const listEl = document.getElementById("list");
const bridgeEl = document.getElementById("bridge");
const refreshBtn = document.getElementById("refresh");
const clearBtn = document.getElementById("clear");
const sendTabBtn = document.getElementById("send-tab");
const pageHintEl = document.getElementById("page-hint");

let bridgeOnline = false;
let activeTab = null;

function toast(message, ok = true) {
  const old = document.querySelector(".toast");
  if (old) old.remove();
  const el = document.createElement("div");
  el.className = `toast ${ok ? "ok" : "err"}`;
  el.textContent = message;
  document.body.insertBefore(el, listEl);
  setTimeout(() => el.remove(), 3800);
}

async function checkBridge() {
  try {
    const res = await chrome.runtime.sendMessage({ type: "BRIDGE_HEALTH" });
    bridgeOnline = !!res?.ok;
    bridgeEl.textContent = bridgeOnline ? "Desktop online" : "Open StreamVault";
    bridgeEl.className = `bridge ${bridgeOnline ? "online" : "offline"}`;
  } catch {
    bridgeOnline = false;
    bridgeEl.textContent = "Open StreamVault";
    bridgeEl.className = "bridge offline";
  }
}

function shortUrl(url) {
  if (!url) return "";
  if (url.length <= 96) return url;
  return url.slice(0, 72) + "…";
}

function pillFor(item) {
  if (/\.mp4(\?|$)/i.test(item.url || "")) return "mp4";
  if (/\.m3u8(\?|$)/i.test(item.url || "")) return "hls";
  if (item.source === "page" || item.source === "tab") return "page";
  if (item.source === "file" || item.source === "network") return "file";
  return item.source || "media";
}

function render(captures) {
  listEl.innerHTML = "";
  if (!captures.length) {
    listEl.innerHTML = `<div class="empty">Không có media trên trang này.<br/>Phát video hoặc dùng <b>Send this page</b>.</div>`;
    return;
  }
  captures.forEach((item, index) => {
    const card = document.createElement("article");
    card.className = "card";
    const isFile = /\.(mp4|webm|mkv|m3u8|mpd)(\?|$)/i.test(item.url || "");
    card.innerHTML = `
      <h3>${escapeHtml(item.title || "Media")}</h3>
      <div class="url">${escapeHtml(shortUrl(item.url))}</div>
      <div class="meta">
        <span class="pill">${escapeHtml(pillFor(item))}</span>
        ${isFile ? `<span class="pill highlight">ready</span>` : ""}
        ${item.mimeType ? `<span class="pill">${escapeHtml(item.mimeType.split(";")[0])}</span>` : ""}
      </div>
      <div class="actions">
        <button class="btn primary" data-i="${index}">Send to StreamVault</button>
        <button class="btn ghost" data-copy="${index}">Copy URL</button>
      </div>
    `;
    listEl.appendChild(card);
  });

  listEl.querySelectorAll("button[data-i]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = captures[Number(btn.dataset.i)];
      btn.disabled = true;
      try {
        if (!bridgeOnline) await checkBridge();
        if (!bridgeOnline) throw new Error("Start StreamVault desktop first");
        const res = await chrome.runtime.sendMessage({
          type: "SEND_TO_DESKTOP",
          item,
        });
        if (!res?.ok) throw new Error(res?.message || "Send failed");
        toast("Queued in StreamVault");
      } catch (err) {
        toast(String(err.message || err), false);
      } finally {
        btn.disabled = false;
      }
    });
  });

  listEl.querySelectorAll("button[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = captures[Number(btn.dataset.copy)];
      await navigator.clipboard.writeText(item.url);
      toast("URL copied");
    });
  });
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function load() {
  await checkBridge();
  activeTab = await getActiveTab();
  if (pageHintEl) {
    if (activeTab?.url && /^https?:/i.test(activeTab.url)) {
      try {
        const u = new URL(activeTab.url);
        pageHintEl.textContent = `Trang: ${u.hostname}${u.pathname}`.slice(0, 72);
      } catch {
        pageHintEl.textContent = "Trang hiện tại";
      }
    } else {
      pageHintEl.textContent = "Không có trang http(s)";
    }
  }
  const res = await chrome.runtime.sendMessage({
    type: "GET_CAPTURES",
    tabId: activeTab?.id ?? null,
    pageUrl: activeTab?.url || "",
  });
  render(res?.captures || []);
}

refreshBtn.addEventListener("click", load);
clearBtn.addEventListener("click", async () => {
  activeTab = activeTab || (await getActiveTab());
  await chrome.runtime.sendMessage({
    type: "CLEAR_CAPTURES",
    tabId: activeTab?.id ?? null,
    pageUrl: activeTab?.url || "",
  });
  render([]);
});

sendTabBtn.addEventListener("click", async () => {
  sendTabBtn.disabled = true;
  try {
    if (!bridgeOnline) await checkBridge();
    if (!bridgeOnline) throw new Error("Start StreamVault desktop first");
    activeTab = await getActiveTab();
    if (!activeTab?.url || !/^https?:\/\//i.test(activeTab.url)) {
      throw new Error("Current tab has no http(s) URL");
    }
    const res = await chrome.runtime.sendMessage({
      type: "SEND_TAB",
      url: activeTab.url,
      title: activeTab.title || "",
      tabId: activeTab.id,
    });
    if (!res?.ok) throw new Error(res?.message || "Send failed");
    toast("Page queued in StreamVault");
    await load();
  } catch (err) {
    toast(String(err.message || err), false);
  } finally {
    sendTabBtn.disabled = false;
  }
});

load();
