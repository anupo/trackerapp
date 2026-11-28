# ParcelPal

Package tracker for FedEx, UPS and USPS (official REST APIs).

- **Free:** live tracking lookup (nothing stored).
- **Premium ($2.99/month or $19.99/year, 7-day free trial):** saved packages, full history, push notifications on every status change, labels, archive, CSV export.

```
parcelpal/
  backend/   Node 22.5+ (built-in `node:sqlite`, nothing to compile) + Express. Carrier adapters, poller, Expo push, RevenueCat billing
  app/       Expo (React Native) app
```

## 1. Carrier API keys
| Carrier | Portal | Notes |
|---|---|---|
| FedEx | developer.fedex.com | Create a project with **Track API** only (it can't be mixed with other APIs). |
| UPS | developer.ups.com | Add the **Tracking** product to an app. |
| USPS | developers.usps.com | Add the **Tracking** product. |

Start on each sandbox URL (see `.env.example`), then switch to production URLs. Verify each adapter's field mapping against a real response before launch (`backend/src/carriers/*.js`).

## 2. Backend
```bash
cd backend
cp .env.example .env     # fill in keys
npm install
npm start
```
Deploy anywhere that runs Node with a persistent disk (Fly.io, Railway, a VPS). Put it behind HTTPS.
The poller checks every active package of premium users every `POLL_MINUTES` and sends a push when anything changes.

## 3. Billing (7-day trial, $2.99/month, $19.99/year)
1. App Store Connect / Google Play: create one subscription group with two auto-renewing products:
   - Monthly: $2.99. Annual: $19.99.
   - On **both**, add a **7-day free trial** introductory offer (Apple: Introductory Offer > Free > 1 week. Google: base plan > Offer > free trial 7 days).
2. RevenueCat: add both products, an entitlement called `premium`, and a current offering with the **monthly** and **annual** packages.
3. RevenueCat webhook -> `https://YOUR-SERVER/webhooks/revenuecat`, Authorization header = `REVENUECAT_WEBHOOK_AUTH`. A trial start arrives as `INITIAL_PURCHASE`; premium stays on until the trial/period ends, and the paid conversion arrives as `RENEWAL`.
4. Put your RevenueCat public SDK keys in `app/app.json`.

The paywall reads real prices and trial eligibility from the stores, so changing prices needs no app update. Apple and Google take 15% under their small-business programs (enroll in both).

## 4. App
```bash
cd app
npm install
# edit app.json: apiUrl, revenueCat keys, EAS projectId, bundle ids
npx eas build --profile development --platform ios   # or android
npm start
```
Purchases and push need a development build, not Expo Go.

## Security notes
- Each install registers an anonymous account (userId + random token in SecureStore). Signing in with Apple/Google (Account tab) links it to an identity so the account and subscription can be recovered on a new phone; each device gets its own session token.
- Apple requires Sign in with Apple when another social login is offered, and in-app account deletion (implemented in Account).
- Carrier secrets live only on the server.
- Free `/track` endpoint is rate limited (20/min per user).

## Included premium extras
- **Barcode scan** (Track tab > Scan a label): expo-camera; parser in `app/src/parseTracking.ts` handles UPS 1Z, USPS 20-22 digit and S10, FedEx 12/15/22 digit and long label barcodes. Test with real labels, since barcode formats vary.
- **Stuck alerts**: push when an in-transit package has no new scan for 48h (`backend/src/alerts.js`).
- **Morning summary**: push at ~8am local time listing packages arriving today. Timezone is sent by the app.
Both alerts can be switched off in Account.

## USPS Informed Delivery (Premium)
USPS has **no consumer API** for Informed Delivery (its Informed Delivery API is for mailers and shippers only). The consumer product is the Daily Digest email, so ParcelPal reads that email:
1. Create a Postmark account, add an **inbound stream** for `inbound.yourdomain.com` (MX record) and set its webhook to `https://YOUR-SERVER/webhooks/inbound-email?secret=INBOUND_SECRET`.
2. Set `INBOUND_DOMAIN`, `INBOUND_SECRET`, `DATA_DIR` in `backend/.env` (use a persistent disk for `DATA_DIR`).
3. In the app: Account > USPS Informed Delivery shows the user's private address. They forward the USPS Daily Digest there (an auto-forward rule in Gmail/Outlook/iCloud). Gmail's confirmation code appears in the app.
4. Each digest: mail images are stored privately (deleted after 30 days), tracking numbers are added as packages, and a push summarises it.

**Check before launch:** the parser (`backend/src/inbound.js`, `parseDigest`) is built from the digest's general structure, not a real sample. Forward a real digest, look at the payload, and adjust the image filters if needed. Also add a privacy policy line covering mail images.

## Browser preview
`cd app && npm install && npm run web` opens the screens in a browser for a quick look (layout only; see `app/NATIVE.md`).

## Tests
Backend: 108 tests (carriers, premium, notifications, quiet hours, ETA changes, scheduling, budgets, auth tokens, inbound email, real HTTP routes).
```bash
cd backend && npm test        # node:test, mocked carriers, in-memory SQLite
cd app && npm test            # parser and version logic (Node 22.6+)
node --test scripts/*.test.mjs
```
CI (`.github/workflows/ci.yml`) runs all of these plus a version-consistency check. Not covered yet: React Native screens (add jest-expo + React Native Testing Library) and live carrier calls (use each carrier's sandbox before release).

## Versioning
- `VERSION` is the single source of truth (semantic versioning: MAJOR.MINOR.PATCH).
- `node scripts/bump-version.mjs minor|patch|major|x.y.z` updates `VERSION`, both `package.json` files and `app/app.json`.
- Store build numbers (iOS buildNumber / Android versionCode) are auto-incremented by EAS (`eas.json`, remote versioning).
- Every release needs a `CHANGELOG.md` entry and `release-notes/x.y.z.md` (store text). `node scripts/check-versions.mjs` enforces this.
- Release: bump, update notes, `git tag vX.Y.Z`, `eas build --profile production`, `eas submit`.
- Forced updates: set `MIN_APP_VERSION` on the server; older apps show an update prompt (`GET /api/version`).
- `runtimeVersion` follows the app version, so over-the-air updates can only reach compatible builds.

## v1.2 features and setup
- **Sign in with Apple/Google**: set `APPLE_AUDIENCES` (your bundle id) and `GOOGLE_CLIENT_IDS` (comma-separated OAuth client ids) in `backend/.env`. ID tokens are verified on the server (RS256, signature, issuer, audience, expiry). Configure the Google client ids in `app/src/SignIn.tsx`.
- **Order-email forwarding**: the same private inbox address as Informed Delivery. Forward Amazon/Walmart/Etsy/etc. shipping emails and tracking numbers are added automatically (`backend/src/orders.js`). Bare 12/15-digit numbers are only accepted next to the word "track" in a FedEx email, to avoid false matches.
- **Delivery date changed alerts**: push when the carrier moves the estimated date ("Delivery moved later: ... (was ...)").
- **Quiet hours and per-package rules** (Account, and each package): quiet hours queue pushes and send them as one summary when they end. Per-package: all updates, important only, or off.
- **Share sheet**: share text containing a tracking number to ParcelPal and it opens on the Track tab with the number filled in (`expo-share-intent`; verify the plugin version for your SDK).
- **Adaptive polling within API quotas**: packages are checked more often when close to delivery and less often when idle. Daily call budgets per carrier: `FEDEX_DAILY_BUDGET`, `UPS_DAILY_BUDGET`, `USPS_DAILY_BUDGET` (defaults are placeholders, set them to your real quotas). Routine polling stops at 90% of a budget; out-for-delivery packages may use the reserve.
- **iOS widget and Live Activity**: native scaffolds, **untested**. See `app/NATIVE.md`. Needs `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `APNS_BUNDLE_ID`, `APNS_ENV`.

- **Face ID lock** (v1.3): Account > Security. Uses `expo-local-authentication`; on-device only. Test on a real phone with a development build (not Expo Go).

## Not done yet
- Android home-screen widget.
- Family sharing, delivery photo/signature proof, more carriers (DHL, Amazon, Canada Post).
- React Native screen tests; live-carrier verification of field mappings.
