(function () {
  const MEDIA_EXT =
    /\.(mp4|m4v|webm|mkv|mov|mp3|m4a|aac|wav|flac|ogg|opus|m3u8|mpd)$/i;

  // Only well-formed absolute media URLs (no JS string concat / templates)
  const MEDIA_URL_RE =
    /https?:\/\/[a-z0-9.-]+(?:\/[\w./:@\-%&=+]*)?\.(?:mp4|m4v|webm|mkv|mov|m3u8|mpd)(?:\?[\w./:@\-%&=+]*)?/gi;

  const SITE_HOSTS = [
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
  ];

  const ATTRS = [
    "src",
    "href",
    "data-src",
    "data-url",
    "data-video",
    "data-video-src",
    "data-file",
    "data-mp4",
    "data-source",
    "data-stream",
    "data-href",
  ];

  function isSitePage() {
    try {
      const h = location.hostname.toLowerCase();
      return SITE_HOSTS.some((b) => h === b || h.endsWith("." + b));
    } catch {
      return false;
    }
  }

  function looksLikeVideoArticle() {
    const p = (location.pathname || "").toLowerCase();
    return (
      /\/video\//i.test(p) ||
      /\/videos\//i.test(p) ||
      /\/watch/i.test(p) ||
      /\/clip\//i.test(p)
    );
  }

  /** Reject JS templates like …/ '+news_id+' .mp3 and incomplete CDN junk. */
  function isCompleteMediaUrl(raw) {
    if (!raw || typeof raw !== "string") return false;
    const s = raw.trim();
    if (!/^https?:\/\//i.test(s)) return false;
    if (s.startsWith("blob:") || s.startsWith("data:")) return false;
    // Template / concatenation leftovers from inline scripts
    if (/['"`+]/.test(s)) return false;
    if (/\$\{/.test(s) || /news_id|last_edit|options\[/i.test(s)) return false;
    if (/\s/.test(s)) return false;
    try {
      const u = new URL(s);
      if (!MEDIA_EXT.test(u.pathname)) return false;
      // TTS voice templates on this CMS are not the article video
      if (/^tts\./i.test(u.hostname) && /\.mp3$/i.test(u.pathname)) return false;
      return true;
    } catch {
      return false;
    }
  }

  function absUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const s = raw.trim();
    if (!s || s.startsWith("blob:") || s.startsWith("data:")) return "";
    if (/['"`+]/.test(s) || /\$\{/.test(s)) return "";
    try {
      return new URL(s, location.href).href;
    } catch {
      return "";
    }
  }

  function addMedia(found, raw) {
    const u = absUrl(raw);
    if (!isCompleteMediaUrl(u)) return;
    found.add(u.split("#")[0]);
  }

  function harvestText(found, text) {
    if (!text || text.length > 2_000_000) return;
    let m;
    MEDIA_URL_RE.lastIndex = 0;
    while ((m = MEDIA_URL_RE.exec(text)) !== null) {
      addMedia(found, m[0].replace(/&amp;/g, "&"));
    }
  }

  function collectFiles() {
    const found = new Set();

    document.querySelectorAll("video, audio").forEach((el) => {
      addMedia(found, el.currentSrc);
      addMedia(found, el.src);
      ATTRS.forEach((a) => addMedia(found, el.getAttribute(a)));
      el.querySelectorAll("source").forEach((s) => {
        ATTRS.forEach((a) => addMedia(found, s.getAttribute(a)));
      });
    });

    document.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")).forEach((el) => {
      ATTRS.forEach((a) => {
        const v = el.getAttribute(a);
        if (v) addMedia(found, v);
      });
    });

    document
      .querySelectorAll(
        'meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player:stream"], meta[itemprop="contentUrl"]'
      )
      .forEach((m) => addMedia(found, m.getAttribute("content")));

    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      const raw = s.textContent || "";
      try {
        const data = JSON.parse(raw);
        const stack = Array.isArray(data) ? data.slice() : [data];
        while (stack.length) {
          const cur = stack.pop();
          if (!cur || typeof cur !== "object") continue;
          if (typeof cur.contentUrl === "string") addMedia(found, cur.contentUrl);
          if (typeof cur.embedUrl === "string") addMedia(found, cur.embedUrl);
          if (typeof cur.url === "string") addMedia(found, cur.url);
          for (const v of Object.values(cur)) {
            if (v && typeof v === "object") stack.push(v);
          }
        }
      } catch (_) {
        harvestText(found, raw);
      }
    });

    document.querySelectorAll("script:not([src])").forEach((s) => {
      const t = s.textContent || "";
      if (t.length < 20 || !/\.mp4|m3u8|contentUrl/i.test(t)) return;
      harvestText(found, t);
    });

    try {
      harvestText(found, document.documentElement.innerHTML);
    } catch (_) {
      /* ignore */
    }

    try {
      performance.getEntriesByType("resource").forEach((e) => {
        if (e.name) addMedia(found, e.name);
      });
    } catch (_) {
      /* ignore */
    }

    return [...found];
  }

  function rank(url) {
    const p = url.toLowerCase();
    if (/\.m3u8(\?|$)/.test(p) || /\.mpd(\?|$)/.test(p)) return 3;
    if (/\.mp4(\?|$)/.test(p) || /\.webm(\?|$)/.test(p) || /\.mkv(\?|$)/.test(p)) return 2;
    if (/\.mp3(\?|$)/.test(p) || /\.m4a(\?|$)/.test(p)) return 0;
    return 1;
  }

  let lastSig = "";
  function report() {
    const files = collectFiles().sort((a, b) => rank(b) - rank(a) || a.localeCompare(b));
    // Prefer real files. Only fall back to page URL when nothing found on known video sites/articles.
    const items = files.length
      ? files
      : isSitePage() || looksLikeVideoArticle()
        ? [location.href.split("#")[0]]
        : [];

    if (!items.length) return;
    const sig = items.join("|");
    if (sig === lastSig) return;
    lastSig = sig;
    chrome.runtime.sendMessage({
      type: "CAPTURES_FROM_PAGE",
      items,
      pageUrl: location.href.split("#")[0],
      title: document.title,
      hasFiles: files.length > 0,
    });
  }

  report();
  setTimeout(report, 800);
  setTimeout(report, 2500);
  setInterval(report, 4000);
  document.addEventListener("play", report, true);

  const obs = new MutationObserver(() => {
    clearTimeout(obs._t);
    obs._t = setTimeout(report, 500);
  });
  obs.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
})();
