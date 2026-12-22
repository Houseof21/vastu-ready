# Switching Vastu Ready on — setup checklist

Every integration is dormant until its keys exist; Settings → **Integrations**
shows what's on (booleans only, never values). All variables go in
**Vercel → Project → Settings → Environment Variables** (Production), then
**redeploy** — `NEXT_PUBLIC_*` values are baked in at build time.

## 1. Accounts + cross-device sync (Supabase)
1. Supabase → Project Settings → API: copy the URL, the anon/publishable key,
   and the service-role key.
2. Vercel env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL=https://vastu-ready.vercel.app`.
3. Supabase → SQL editor: run `supabase/migrations/0001…0015` in order (0005 = Hot Sheet
   listing activity, 0006 = facing estimates, both service-role only; 0007–0009 = teams,
   clients, collaboration; 0010 = shared home-shopping workspace: ratings, decisions,
   threads, tour audit, activity events, per-user read state; 0011 = opt-in activity email log; 0012 = builder inventory; 0013 = embed domains; 0014 = Realtime for workspace activity; 0015 = push notification devices). All are tested against
   PGlite with `npm run test:db` but have not yet been run on a real Supabase project.
4. Supabase → Authentication → URL Configuration: Site URL = the app URL; add
   `https://vastu-ready.vercel.app/auth/callback` to Redirect URLs.
5. Redeploy, sign up, confirm the email, and check Settings → Integrations.
6. Rotate the old `sb_secret_…` key that was pasted in chat earlier.

## 2. Billing (Stripe)
1. Stripe → Products: create **Agent** and **Team** monthly recurring prices
   (amounts are your call; mirror them in `src/config/plans.ts`).
2. Vercel env: `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM`,
   optional `STRIPE_TRIAL_DAYS` (default 14).
3. Stripe → Developers → Webhooks: endpoint
   `https://vastu-ready.vercel.app/api/billing/webhook`, events
   `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`.
   Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Stripe → Settings → Billing → Customer portal: turn it on (plan switching,
   cancel, payment method).
5. Gating: Clients, Workspaces, Tours, Tasks, Searches and Hot Sheet need an
   active/trialing plan once Stripe + Supabase are set. For a soft launch set
   `BILLING_ENFORCED=false` (checkout works, routes stay open).
6. Test in Stripe test mode first (card 4242 4242 4242 4242), then swap to live keys.

## 3. Live MLS inventory (Doorify via Trestle)
1. Apply to Doorify MLS for data access; e-sign the Trestle data license.
2. Vercel env: `TRESTLE_CLIENT_ID`, `TRESTLE_CLIENT_SECRET`
   (+ optional `TRESTLE_MARKET_CITIES` / `_COUNTIES`).
3. The feed, auto-match and alerts switch to live NC listings automatically
   (takes priority over RentCast); single-address cross-reference lights up too.

## 4. Saved-search email alerts
1. Resend: create an API key; verify your sending domain.
2. Vercel env: `RESEND_API_KEY`, `ALERTS_FROM_EMAIL` (e.g.
   `Vastu Ready <alerts@yourdomain.com>`), `CRON_SECRET` (any long random string).
3. `vercel.json` schedules three daily jobs (UTC): `/api/cron/mls-sync` 11:00,
   `/api/cron/facing` 11:30, `/api/cron/alerts` 12:00. All require `CRON_SECRET`.
   Vercel Hobby allows daily crons only; on Pro you can make it hourly so
   "Instant" alerts run every hour.
4. Alerts need a live inventory source (Trestle or RentCast); they never email
   sample homes. Each home is sent once per search.
