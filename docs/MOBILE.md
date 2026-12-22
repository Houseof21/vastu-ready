# Website + app

One codebase, three ways to use it — all on the same accounts and data:

| | How people get it | Status |
|---|---|---|
| **Website** | vastu-ready.vercel.app (later your domain) | Live |
| **Installable web app** | "Add to Home Screen" (iPhone/iPad Safari) or "Install app" (Chrome/Edge/Android) | Built: manifest, icons, offline screen, service worker, web push |
| **iOS + Android store apps** | App Store / Google Play | Project created (`ios/`, `android/`, Capacitor 9). Needs your store accounts to build, sign and submit |

## How the store apps work
`capacitor.config.ts` loads the production site inside a native shell and adds:
native push notifications (FCM; iOS delivered through APNs), Android back button,
notification taps opening the right page, and an offline screen. Updates to the site
reach the apps instantly — no store re-review for normal changes.

Trade-offs to know:
- Capacitor documents `server.url` as meant for development. Many production apps load
  a hosted site this way, but a fully bundled app isn't possible here because the app
  relies on server rendering and API routes.
- Apple can reject apps that are only a website in a wrapper (App Review Guideline 4.2,
  minimum functionality). Native push notifications help; plan to add more
  native value (e.g. share sheet, camera upload of floor plans) if review pushes back.

## Turning on notifications
Website/installed app (Web Push):
1. `npx web-push generate-vapid-keys`
2. Vercel env: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:you@yourdomain`
3. Run migration `0015_push.sql`. Users then turn notifications on in Settings → App & notifications.
   On iPhone, web push works only after "Add to Home Screen" (iOS 16.4+).

Store apps (FCM):
1. Create a Firebase project; add an Android app (package = your app id) and an iOS app (bundle id = same).
2. Android: download `google-services.json` → `android/app/google-services.json` (git-ignored).
3. iOS: download `GoogleService-Info.plist` → `ios/App/App/`; in Xcode add the **Push Notifications**
   and **Background Modes → Remote notifications** capabilities; upload an APNs key to Firebase.
4. Vercel env: `FIREBASE_SERVICE_ACCOUNT` = the service-account JSON (server-only).

Pushes say only "New activity in your home search — N updates" with a link; never addresses,
prices or messages. The server decides who is notified from the activity log; the request that
triggers it is not trusted.

## Before the first store upload (owner)
1. Pick the final app id (reverse domain, e.g. `com.yourcompany.app`) and set `CAP_APP_ID` —
   **it can't change after the first upload**. Also final name/icon (current icon is provisional).
2. Accounts: Apple Developer Program ($99/yr) and Google Play Console ($25 once), ideally under
   your company (a business Play account avoids the 12-tester/14-day closed test for new personal accounts).
3. Privacy policy + terms URLs (required by both stores) and App Privacy / Data safety answers.
4. Production Supabase on (sign-in is required for real use) and `CAP_SERVER_URL` = your final domain.

## Building
```
npm run cap:sync            # after changing capacitor.config.ts or plugins
npm run cap:android         # opens Android Studio → Build → Generate signed bundle (.aab)
npm run cap:ios             # opens Xcode (Mac) → Product → Archive → upload
```
iOS builds need a Mac with Xcode (or a cloud Mac build service). Neither store build was produced
in this environment (no Android SDK / Xcode here).
