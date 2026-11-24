export const BRIDGE = "http://127.0.0.1:17832";

export const MEDIA_EXT =
  /\.(mp4|m4v|webm|mkv|mov|avi|mp3|m4a|aac|wav|flac|ogg|opus|m3u8|mpd|pdf|zip|rar|7z|tar|gz|iso|dmg|exe|apk|jpg|jpeg|png|webp|gif|doc|docx|xls|xlsx)(\?|#|$)/i;

export const MEDIA_MIME = /^(video|audio)\//i;

const PAGE_HOST_BLOCK = [
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "vimeo.com",
  "facebook.com",
  "instagram.com",
  "twitter.com",
  "x.com",
  "twitch.tv",
  "bilibili.com",
  "dailymotion.com",
  "netflix.com",
  "spotify.com",
];

const SITE_EXTRACT_HOSTS = [
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "vimeo.com",
  "facebook.com",
  "fb.watch",
  "instagram.com",
  "twitter.com",
  "x.com",
  "twitch.tv",
  "bilibili.com",
  "dailymotion.com",
];

const EPHEMERAL_CDN = [
  "googlevideo.com",
  "ytimg.com",
  "ggpht.com",
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokv.com",
  "byteoversea.com",
  "ibyteimg.com",
  "fbcdn.net",
  "cdninstagram.com",
  "twimg.com",
  "vimeocdn.com",
  "akamaized.net",
];

function hostMatches(hostname, list) {
  const h = (hostname || "").toLowerCase();
  return list.some((b) => h === b || h.endsWith("." + b));
}

export function isBlockedPageHost(hostname) {
  return hostMatches(hostname, PAGE_HOST_BLOCK);
}

export function isSiteExtractHost(hostname) {
  return hostMatches(hostname, SITE_EXTRACT_HOSTS);
}

export function isEphemeralCdnHost(hostname) {
  return hostMatches(hostname, EPHEMERAL_CDN);
}

export function isSitePageUrl(url) {
  try {
    return isSiteExtractHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function isDirectMediaUrl(url) {
  try {
    const u = new URL(url);
    return MEDIA_EXT.test(u.pathname + u.search);
  } catch {
    return false;
  }
}

/** Article / news pages that yt-dlp generic can often extract. */
export function looksLikeVideoPageUrl(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/i.test(u.protocol)) return false;
    if (isDirectMediaUrl(url)) return false;
    if (isSiteExtractHost(u.hostname)) return true;
    const p = u.pathname.toLowerCase();
    return (
      /\.html?$/i.test(p) ||
      /\/video\//i.test(p) ||
      /\/videos\//i.test(p) ||
      /\/watch/i.test(p) ||
      /\/clip\//i.test(p) ||
      /\/media\//i.test(p)
    );
  } catch {
    return false;
  }
}

export function isCompleteMediaUrl(url) {
  if (!url || typeof url !== "string") return false;
  if (!/^https?:\/\//i.test(url)) return false;
  if (/['"`+]/.test(url) || /\$\{/.test(url) || /\s/.test(url)) return false;
  if (/news_id|last_edit|options\[/i.test(url)) return false;
  try {
    const u = new URL(url);
    if (!MEDIA_EXT.test(u.pathname)) return false;
    if (/^tts\./i.test(u.hostname) && /\.mp3$/i.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function looksLikeMediaUrl(url) {
  if (!url || typeof url !== "string") return false;
  if (url.startsWith("blob:") || url.startsWith("data:")) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const u = new URL(url);
    if (isCompleteMediaUrl(url)) return true;
    if (isSiteExtractHost(u.hostname)) return true;
    if (looksLikeVideoPageUrl(url)) return true;
    if (isEphemeralCdnHost(u.hostname) && !/['"`+]/.test(url)) return true;
    if (/videoplayback/i.test(u.pathname + u.search)) return true;
  } catch {
    return false;
  }
  return false;
}

/** Prefer watch-page URL over expired CDN stream URLs. */
export function resolveSendTarget(item) {
  const url = String(item?.url || "").trim();
  const pageUrl = String(item?.pageUrl || "").trim();
  try {
    const host = new URL(url).hostname;
    if (isSiteExtractHost(host) || looksLikeVideoPageUrl(url)) {
      // Prefer direct media if this capture IS the mp4
      if (isDirectMediaUrl(url)) {
        return { url, pageUrl, title: item?.title || "", mimeType: item?.mimeType || "" };
      }
      return { url, pageUrl, title: item?.title || "", mimeType: item?.mimeType || "" };
    }
    if (isEphemeralCdnHost(host) && (isSitePageUrl(pageUrl) || looksLikeVideoPageUrl(pageUrl))) {
      return {
        url: pageUrl,
        pageUrl,
        title: item?.title || guessTitle(pageUrl),
        mimeType: "",
        rewritten: true,
      };
    }
  } catch {
    /* fall through */
  }
  return { url, pageUrl, title: item?.title || "", mimeType: item?.mimeType || "" };
}

/** Stable page identity: origin + pathname (no hash / tracking query). */
export function pageKey(url) {
  try {
    const u = new URL(String(url || "").trim());
    let path = u.pathname || "/";
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return `${u.protocol}//${u.hostname.toLowerCase()}${path}`;
  } catch {
    return String(url || "").trim();
  }
}

/** Dedupe key for media: strip hash + common tracking params. */
export function mediaKey(url) {
  try {
    const u = new URL(String(url || "").trim());
    u.hash = "";
    // Drop volatile / tracking query keys
    [...u.searchParams.keys()].forEach((k) => {
      const v = u.searchParams.get(k) || "";
      if (
        /^(utm_|fbclid|gclid|mc_|__cf|_ga|spm|from_)/i.test(k) ||
        (k.toLowerCase() === "v" && v.length > 20)
      ) {
        u.searchParams.delete(k);
      }
    });
    let path = u.pathname || "/";
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    const q = u.searchParams.toString();
    return `${u.protocol}//${u.hostname.toLowerCase()}${path}${q ? `?${q}` : ""}`;
  } catch {
    return String(url || "").trim();
  }
}

export function samePage(a, b) {
  if (!a || !b) return false;
  return pageKey(a) === pageKey(b);
}

export function normalizeCandidate(raw, meta = {}) {
  const url = String(raw || "").trim();
  if (!looksLikeMediaUrl(url)) return null;
  const isPage = looksLikeVideoPageUrl(url) && !isDirectMediaUrl(url);
  const pageUrl = meta.pageUrl || (isPage ? url : "");
  return {
    url,
    key: mediaKey(url),
    pageKey: pageKey(pageUrl || url),
    title: meta.title || guessTitle(url),
    pageUrl,
    mimeType: meta.mimeType || "",
    source: meta.source || (isPage ? "page" : "unknown"),
    tabId: meta.tabId ?? null,
    ts: Date.now(),
  };
}

function guessTitle(url) {
  try {
    const u = new URL(url);
    const base = u.pathname.split("/").filter(Boolean).pop() || u.hostname;
    return decodeURIComponent(base).slice(0, 120);
  } catch {
    return "media";
  }
}

export async function bridgeHealth() {
  const res = await fetch(`${BRIDGE}/health`, { method: "GET" });
  if (!res.ok) throw new Error("Bridge offline");
  return res.json();
}

export async function sendToStreamVault(item) {
  const target = resolveSendTarget(item);
  if (!target.url) throw new Error("Missing URL");
  if (isEphemeralCdnHost(safeHost(target.url)) && !target.rewritten) {
    throw new Error(
      "Temporary stream URL — open the video page and use “Send this page”"
    );
  }

  let res;
  try {
    res = await fetch(`${BRIDGE}/api/downloads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: target.url,
        title: target.title,
        pageUrl: target.pageUrl,
        mimeType: target.mimeType,
      }),
    });
  } catch {
    throw new Error("Cannot reach StreamVault — keep the desktop app open");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return data;
}

function safeHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}
