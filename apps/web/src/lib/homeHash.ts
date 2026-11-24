export const HOME_HASH_KEY = "sv-home-hash";

export function normalizeHash(hash: string): string {
  return hash.replace(/^#/, "").trim();
}

export function scrollToHomeHash(hash: string, behavior: ScrollBehavior = "smooth") {
  const id = normalizeHash(hash);
  if (!id) return false;
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior, block: "start" });
  history.pushState(null, "", `#${id}`);
  return true;
}

export function stashHomeHash(hash: string) {
  try {
    sessionStorage.setItem(HOME_HASH_KEY, normalizeHash(hash));
  } catch {
    // ignore
  }
}

export function takeStashedHomeHash(): string | null {
  try {
    const value = sessionStorage.getItem(HOME_HASH_KEY);
    if (value) sessionStorage.removeItem(HOME_HASH_KEY);
    return value;
  } catch {
    return null;
  }
}
