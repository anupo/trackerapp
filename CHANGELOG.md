# Changelog

All notable changes to ParcelPal. Format follows [Keep a Changelog](https://keepachangelog.com), versioning follows [Semantic Versioning](https://semver.org): MAJOR for breaking changes, MINOR for new features, PATCH for fixes.

## [Unreleased]
### Changed
- Server uses Node's built-in SQLite instead of better-sqlite3, so it installs and runs on any Node 22.5+ with no native build.

## [1.3.0] - 2026-11-27
### Added
- **Face ID / Touch ID / fingerprint lock**: turn it on in Account > Security. ParcelPal asks for it when opened and after 30 seconds in the background, falls back to the phone passcode, and requires a scan to change the setting.

## [1.2.0] - 2026-11-27
### Added
- **Sign in with Apple or Google** to recover your account and Premium on a new phone. Account deletion in Account.
- **Order-email forwarding**: forward shipping emails (Amazon and others) to your private address and packages are added automatically.
- **Delivery date changed** notifications.
- **Quiet hours** and **per-package notification settings** (all, important only, off).
- **Share sheet**: send a tracking number to ParcelPal from Messages, Mail or Safari.
- **iOS home-screen widget and Lock Screen Live Activity** (out-for-delivery).

### Changed
- Smarter tracking refresh: packages near delivery update more often, idle ones less often, within carrier API limits.

## [1.1.0] - 2026-11-26
### Added
- **USPS Informed Delivery** (Premium): forward your Daily Digest email to a private ParcelPal address to see mail previews and have packages from the digest added and tracked automatically. Mail images are private and deleted after 30 days.
- Push notification each morning when a digest arrives ("2 mail pieces and 1 new package").
- Gmail forwarding-confirmation code and link shown inside the app.
- Version shown in Account; the server can require a minimum app version (forced update).
- Automated test suites for the backend and app logic.

### Changed
- Paywall: 7-day free trial, monthly and annual plans, prices read from the store.

### Removed
- Gmail inbox import (replaced by the privacy-friendlier forwarding approach).

## [1.0.0] - 2026-11-25
### Added
- Free live tracking for FedEx, UPS and USPS with automatic carrier detection.
- Premium: saved packages with full history, push notification on every status change, labels, archive, CSV export.
- Premium: barcode label scanner, stuck-package alerts (no scan for 48 hours), 8am "arriving today" summary.
- In-app subscription through RevenueCat.
