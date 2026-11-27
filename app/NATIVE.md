# Native pieces (iOS widget and Live Activity)

These are scaffolds that could NOT be compiled or run where they were written. Treat them as a starting point and test on a real iPhone.

| Piece | Where | Notes |
|---|---|---|
| Home-screen widget | `targets/widget/ParcelWidget.swift` | Built into an extension by `@bacons/apple-targets` (see `expo-target.config.js`). Needs an Apple Developer account and an App Group. |
| Live Activity UI | same file, `ParcelLiveActivity` | iOS 16.2+. Updated by server pushes (`backend/src/apns.js`). |
| Start-activity bridge | `modules/parcel-live-activity` | Local Expo module. Returns the activity push token, which `src/liveActivity.ts` sends to `POST /api/packages/:id/live-activity`. |
| Credentials for the widget | `src/widgetSync.ts` | Writes API URL + token to the shared App Group. |

## Setup
1. Replace `group.com.example.parcelpal` everywhere (`app.json`, `expo-target.config.js`, `ParcelWidget.swift`, `src/widgetSync.ts`) and the bundle id.
2. Enable the App Group and Push Notifications for the app id in your Apple Developer account.
3. Create an APNs auth key (.p8). Set `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `APNS_BUNDLE_ID` on the server (`APNS_ENV=development` for sandbox builds).
4. `npx expo prebuild --clean`, then build a development client (`eas build --profile development --platform ios`).
5. Pin `@bacons/apple-targets` to a version compatible with your Expo SDK (package.json uses `*` as a placeholder).

## Not included
- Android home-screen widget (would be a Glance/Kotlin widget; the `/api/widget` endpoint already returns what it needs).
- Android has no Live Activity equivalent; an ongoing notification could be used instead.

## Things to verify
- The Live Activity payload (`content-state` keys) must match `ParcelAttributes.ContentState` exactly.
- APNs requires the activity push token from the device that started it; tokens can change, so consider re-registering on app foreground.
- Widget refreshes are decided by iOS, so "every 30 minutes" is a request, not a guarantee.
