# Progressive Web App (PWA) & Offline Guide

NestDoor uses `vite-plugin-pwa` with a custom Workbox Service Worker (`src/workers/sw.ts`).

- **Installability:** Supported on Android Chrome, Desktop Chrome/Edge, and iOS Safari (*Add to Home Screen*).
- **App Shell & Offline Page:** Static assets are precached; when offline, `OfflineBanner` alerts the user and `/offline` renders a clean retry screen without pretending that live WebRTC calls or chat work offline.
- **IndexedDB (`src/lib/db.ts`):** Stores unsaved message drafts and non-sensitive local preferences. Private local cache is cleared automatically upon logout (`clearPrivateLocalCache()`).
- **Update Flow:** `PwaUpdater` detects waiting Service Worker updates and prompts the user to refresh safely.
