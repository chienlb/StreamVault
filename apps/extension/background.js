import {
  MEDIA_EXT,
  MEDIA_MIME,
  looksLikeMediaUrl,
  normalizeCandidate,
  isSitePageUrl,
  looksLikeVideoPageUrl,
  isDirectMediaUrl,
  isCompleteMediaUrl,
  sendToStreamVault,
  bridgeHealth,
  pageKey,
  mediaKey,
  samePage,
} from "./shared.js";

const MAX_ITEMS = 120;

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.session.set({ captures: [] });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "CAPTURES_FROM_PAGE") {
    const tabId = sender.tab?.id ?? null;
    const pageUrl = sender.tab?.url || msg.pageUrl || "";
    const title = sender.tab?.title || msg.title || "";
    const items = uniqueUrls(msg.items || []);

    (async () => {
      const files = items.filter(
        (u) => isDirectMediaUrl(u) && isCompleteMediaUrl(u) && !samePage(u, pageUrl)
      );

      for (const url of files) {
        await upsert(
          normalizeCandidate(url, {
            pageUrl,
            title,
            source: "file",
            tabId,
          })
        );
      }

      if (files.length > 0) {
        await dropPageOnlyFor(pageUrl, tabId);
      } else if (isSitePageUrl(pageUrl) || looksLikeVideoPageUrl(pageUrl)) {
        await upsert(
          normalizeCandidate(pageUrl, {
            pageUrl,
            title,
            source: "page",
            tabId,
          })
        );
      }

      await refreshBadgeForTab(tabId, pageUrl);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.type === "GET_CAPTURES") {
    (async () => {
      const tabId = msg.tabId ?? null;
      const pageUrl = msg.pageUrl || "";
      const list = await capturesForPage(tabId, pageUrl);
      sendResponse({ ok: true, captures: list, pageKey: pageUrl ? pageKey(pageUrl) : "" });
    })();
    return true;
  }

  if (msg?.type === "CLEAR_CAPTURES") {
    (async () => {
      const tabId = msg.tabId ?? null;
      const pageUrl = msg.pageUrl || "";
      if (!tabId && !pageUrl) {
        await chrome.storage.session.set({ captures: [] });
        chrome.action.setBadgeText({ text: "" });
        sendResponse({ ok: true });
        return;
      }
      const data = await chrome.storage.session.get({ captures: [] });
      const pk = pageUrl ? pageKey(pageUrl) : "";
      const next = (data.captures || []).filter((x) => {
        if (pk && (x.pageKey === pk || samePage(x.pageUrl, pageUrl))) return false;
        if (!pk && tabId != null && x.tabId === tabId) return false;
        return true;
      });
      await chrome.storage.session.set({ captures: next });
      await refreshBadgeForTab(tabId, pageUrl);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.type === "BRIDGE_HEALTH") {
    bridgeHealth()
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, message: String(err.message || err) }));
    return true;
  }

  if (msg?.type === "SEND_TO_DESKTOP") {
    sendToStreamVault(msg.item || {})
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, message: String(err.message || err) }));
    return true;
  }

  if (msg?.type === "SEND_TAB") {
    const item = {
      url: msg.url,
      title: msg.title || "",
      pageUrl: msg.url,
      source: "tab",
      tabId: msg.tabId ?? null,
    };
    const cand =
      normalizeCandidate(msg.url, {
        title: msg.title,
        pageUrl: msg.url,
        source: "tab",
        tabId: msg.tabId ?? null,
      }) || { ...item, key: mediaKey(msg.url), pageKey: pageKey(msg.url), ts: Date.now() };
    upsert(cand).then(() =>
      sendToStreamVault(item)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, message: String(err.message || err) }))
    );
    return true;
  }
  return false;
});

chrome.webRequest.onCompleted.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const type = details.type;
    const url = details.url;
    const ct =
      details.responseHeaders?.find((h) => h.name.toLowerCase() === "content-type")
        ?.value || "";

    const byType =
      type === "media" ||
      type === "xmlhttprequest" ||
      type === "other" ||
      type === "object";
    if (!byType && !MEDIA_EXT.test(url) && !MEDIA_MIME.test(ct)) return;
    if (!isCompleteMediaUrl(url) && !MEDIA_MIME.test(ct)) return;
    if (!looksLikeMediaUrl(url) && !MEDIA_MIME.test(ct)) return;
    const lenHeader =
      details.responseHeaders?.find((h) => h.name.toLowerCase() === "content-length")
        ?.value || "";
    const len = Number(lenHeader);
    if (Number.isFinite(len) && len > 0 && len < 8_000) return;

    chrome.tabs
      .get(details.tabId)
      .then(async (tab) => {
        const pageUrl = tab?.url || "";
        const title = tab?.title || "";
        if (!isCompleteMediaUrl(url) && !MEDIA_MIME.test(ct)) return;
        // Only store real media responses — never invent a page row from network alone
        const cand = normalizeCandidate(url, {
          pageUrl,
          title,
          mimeType: ct,
          source: "file",
          tabId: details.tabId,
        });
        if (!cand) return;
        await upsert(cand);
        await dropPageOnlyFor(pageUrl, details.tabId);
        await refreshBadgeForTab(details.tabId, pageUrl);
      })
      .catch(async () => {
        if (!isCompleteMediaUrl(url)) return;
        await upsert(
          normalizeCandidate(url, {
            mimeType: ct,
            source: "file",
            tabId: details.tabId,
          })
        );
      });
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!changeInfo.url) return;
  const data = await chrome.storage.session.get({ captures: [] });
  const pk = pageKey(changeInfo.url);
  const next = (data.captures || []).filter((x) => {
    if (x.tabId !== tabId) return true;
    return x.pageKey === pk || samePage(x.pageUrl, changeInfo.url);
  });
  if (next.length !== (data.captures || []).length) {
    await chrome.storage.session.set({ captures: next });
  }
  await refreshBadgeForTab(tabId, tab?.url || changeInfo.url);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await refreshBadgeForTab(tabId, tab?.url || "");
  } catch {
    chrome.action.setBadgeText({ text: "" });
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const data = await chrome.storage.session.get({ captures: [] });
  const next = (data.captures || []).filter((x) => x.tabId !== tabId);
  await chrome.storage.session.set({ captures: next });
});

function uniqueUrls(items) {
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const k = mediaKey(raw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(raw);
  }
  return out;
}

async function dropPageOnlyFor(pageUrl, tabId) {
  const data = await chrome.storage.session.get({ captures: [] });
  const pk = pageKey(pageUrl);
  const next = (data.captures || []).filter((x) => {
    const onPage = x.pageKey === pk || samePage(x.pageUrl, pageUrl) || x.tabId === tabId;
    if (!onPage) return true;
    // remove page/tab placeholders when real files exist
    if (x.source === "page" || x.source === "tab") {
      if (!isDirectMediaUrl(x.url)) return false;
    }
    // remove incomplete leftovers
    if (isDirectMediaUrl(x.url) && !isCompleteMediaUrl(x.url)) return false;
    return true;
  });
  await chrome.storage.session.set({ captures: next });
}

async function upsert(item) {
  if (!item) return;
  if (isDirectMediaUrl(item.url) && !isCompleteMediaUrl(item.url)) return;

  if (!item.key) item.key = mediaKey(item.url);
  if (!item.pageKey) item.pageKey = pageKey(item.pageUrl || item.url);

  const data = await chrome.storage.session.get({ captures: [] });
  const list = data.captures || [];

  const idx = list.findIndex(
    (x) =>
      (x.key || mediaKey(x.url)) === item.key &&
      ((x.pageKey || pageKey(x.pageUrl)) === item.pageKey ||
        samePage(x.pageUrl, item.pageUrl))
  );

  if (idx >= 0) {
    const prev = list[idx];
    const sourceRank = { file: 4, network: 3, page: 2, tab: 2, dom: 1, unknown: 0 };
    const keepSource =
      (sourceRank[prev.source] || 0) >= (sourceRank[item.source] || 0)
        ? prev.source
        : item.source;
    list[idx] = {
      ...prev,
      ...item,
      source: keepSource === "dom" ? "file" : keepSource,
      title: item.title || prev.title,
      mimeType: item.mimeType || prev.mimeType,
      ts: Date.now(),
    };
  } else {
    list.unshift(item);
  }

  list.sort((a, b) => {
    const ar = isDirectMediaUrl(a.url) ? 2 : 0;
    const br = isDirectMediaUrl(b.url) ? 2 : 0;
    if (ar !== br) return br - ar;
    return (b.ts || 0) - (a.ts || 0);
  });

  await chrome.storage.session.set({ captures: list.slice(0, MAX_ITEMS) });
}

async function capturesForPage(tabId, pageUrl) {
  const data = await chrome.storage.session.get({ captures: [] });
  const list = data.captures || [];
  if (!pageUrl && tabId == null) return list;

  const pk = pageUrl ? pageKey(pageUrl) : "";
  const filtered = list.filter((x) => {
    if (isDirectMediaUrl(x.url) && !isCompleteMediaUrl(x.url)) return false;
    if (pk && (x.pageKey === pk || samePage(x.pageUrl, pageUrl))) return true;
    return false;
  });

  const seen = new Set();
  const out = [];
  for (const item of filtered) {
    const k = item.key || mediaKey(item.url);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  // Files first
  out.sort((a, b) => {
    const ar = isDirectMediaUrl(a.url) ? 1 : 0;
    const br = isDirectMediaUrl(b.url) ? 1 : 0;
    return br - ar;
  });
  return out;
}

async function refreshBadgeForTab(tabId, pageUrl) {
  const list = await capturesForPage(tabId, pageUrl);
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active?.id != null && tabId != null && active.id !== tabId) return;
  } catch {
    /* ignore */
  }
  const count = list.length;
  chrome.action.setBadgeText({ text: count > 0 ? String(Math.min(count, 99)) : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#b593ff" });
}
