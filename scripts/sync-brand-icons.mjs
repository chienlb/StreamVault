/**
 * Sync the extension logo (source of truth) into web + desktop.
 * Usage: node scripts/sync-brand-icons.mjs
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const icons = join(root, "apps/extension/icons");

const copies = [
  [join(icons, "icon128.png"), join(root, "packages/shared/brand/logo.png")],
  [join(icons, "icon128.png"), join(root, "apps/web/public/brand/logo.png")],
  [join(icons, "icon48.png"), join(root, "apps/web/public/brand/logo-48.png")],
  [join(icons, "icon32.png"), join(root, "apps/web/public/brand/logo-32.png")],
  [join(icons, "icon32.png"), join(root, "apps/web/src/app/icon.png")],
  [join(icons, "icon128.png"), join(root, "apps/web/src/app/apple-icon.png")],
  [join(icons, "icon128.png"), join(root, "apps/desktop/appicon.png")],
  [join(icons, "icon128.png"), join(root, "apps/desktop/build/appicon.png")],
  [join(icons, "icon128.png"), join(root, "apps/desktop/frontend/src/assets/logo.png")],
  [join(icons, "icon128.png"), join(root, "apps/desktop/frontend/public/brand/logo.png")],
];

for (const [src, dest] of copies) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log("copied", dest);
}

console.log("Brand icons synced from apps/extension/icons.");
