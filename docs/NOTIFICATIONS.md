# VELARA notifications — activation
WEB 0.9.1 / Android 0.9.2

Already in clients: in-app list from current Firestore data, per-account local read state, current-session notifications, Android FCM registration/receiver, optional Web FCM registration.
Client list is a recent view (not an exhaustive audit). Server writes durable inbox records with deterministic event IDs; read synchronization needs new Firestore rules.

## Deployment — not performed by this commit
1. Review/merge existing deployed Firestore rules with added matches in firebase/firestore.rules. Preserve any production-only rules (including robot access). Test in emulator first.
2. Confirm Firebase project velara-b834f and billing choice. Functions v2 and scheduled functions require a billing-enabled project; costs may apply. Do not enable billing automatically.
3. Install Firebase CLI and dependencies in functions; deploy only after review. Example: firebase deploy --only functions:velara-notifications --project velara-b834f. Apply rules separately after review, not blindly.
4. Android: grant notification permission and enable system notifications. Web: Firebase Console → Project settings → Cloud Messaging → Web Push certificates; use the PUBLIC VAPID key in Settings → Notifications. Never distribute service account credentials or private VAPID key.
5. Test two approved accounts, an unapproved account, chat membership, logout, disabled categories, duplicate event delivery, ETA/expiry, app closed, browser closed. Confirm FCM registration and notifications under real network conditions.
6. Server uses only data-only generic FCM notifications, authenticated inbox content, and active accounts. No token or message body in logs or public push previews. Server schedule 08:00 Asia/Vladivostok.
7. Sender is best-effort; inbox deduplicates by event ID. If push send fails, inbox remains. No exactly-once push guarantee. Browser/Android OS may restrict delivery. Server inbox retention not configured; review retention and cost before production.
