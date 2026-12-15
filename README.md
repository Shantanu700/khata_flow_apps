# KhataFlow apps

The screens of KhataFlow, a voice-first shop book for Indian kirana merchants: Dashboard, Ledger (customer
udhaar), Stock, Staff, Entries and Speak, in Hinglish and the 10 Indian languages Gnani supports. This repo holds
both clients, the web app and the Android app. The API (Django, voice pipeline, ledger, demo data) is in
[khata_flow_backend](https://github.com/Shantanu700/khata_flow_backend).

| Path | What |
| --- | --- |
| `apps/web` | Web app: Next.js 16, React 19, Tailwind CSS 4, shadcn/ui and GSAP, deployed to Cloudflare Workers with vinext |
| `apps/mobile` | Android app: Expo SDK 58, Expo Router, NativeWind 4, Reanimated 4, Zustand and TanStack Query |

- **Web app:** https://app.khataflow.workers.dev
- **Android app:** [download `khataflow.apk`](https://github.com/Shantanu700/khata_flow_apps/releases/latest/download/khataflow.apk) (39 MB, from the [latest release](https://github.com/Shantanu700/khata_flow_apps/releases/latest))

Both talk to the same API, so a shop opened on one is there on the other. Register a shop of your own to try them.

## Install the Android app

1. On the phone, open the [APK link](https://github.com/Shantanu700/khata_flow_apps/releases/latest/download/khataflow.apk) and download it.
2. Open the downloaded file. Android asks once to allow installs from your browser or Files app; allow it.
3. Open KhataFlow, then log in or register.

It needs Android 7.0 or newer on a 64-bit (arm64) phone, which covers almost every phone sold since 2017. The APK
is signed with a development key, not a Play Store key. If Android refuses to update an older KhataFlow build,
uninstall that one first.

## Screenshots

The screenshots show the demo shop, Gupta General Store. Its customers, staff, items and entries are sample
data, not a real shop's.

### Android

| Home | Home, scrolled | Search | Calculator |
| --- | --- | --- | --- |
| <img src="docs/screenshots/android/home.png" width="200"> | <img src="docs/screenshots/android/home-scrolled.png" width="200"> | <img src="docs/screenshots/android/search.png" width="200"> | <img src="docs/screenshots/android/calc.png" width="200"> |
| **Ledger** | **Customer** | **Stock** | **Staff** |
| <img src="docs/screenshots/android/ledger.png" width="200"> | <img src="docs/screenshots/android/customer.png" width="200"> | <img src="docs/screenshots/android/stock.png" width="200"> | <img src="docs/screenshots/android/staff.png" width="200"> |
| **Staff member** | **Entries** | **Speak** | **Profile** |
| <img src="docs/screenshots/android/staff-member.png" width="200"> | <img src="docs/screenshots/android/entries.png" width="200"> | <img src="docs/screenshots/android/speak.png" width="200"> | <img src="docs/screenshots/android/profile.png" width="200"> |
| **Change language** | **Sign out** | **Log in** | **Log in: language** |
| <img src="docs/screenshots/android/language.png" width="200"> | <img src="docs/screenshots/android/signout.png" width="200"> | <img src="docs/screenshots/android/login.png" width="200"> | <img src="docs/screenshots/android/login-language.png" width="200"> |
| **Register: shop** | **Register: username** | **Register: password** | |
| <img src="docs/screenshots/android/register-1-shop.png" width="200"> | <img src="docs/screenshots/android/register-2-username.png" width="200"> | <img src="docs/screenshots/android/register-3-password.png" width="200"> | |

### Web

| Dashboard | Ledger |
| --- | --- |
| <img src="docs/screenshots/web/dashboard.png" width="420"> | <img src="docs/screenshots/web/ledger.png" width="420"> |
| **Stock** | **Staff** |
| <img src="docs/screenshots/web/stock.png" width="420"> | <img src="docs/screenshots/web/staff.png" width="420"> |
| **Entries** | **Speak** |
| <img src="docs/screenshots/web/entries.png" width="420"> | <img src="docs/screenshots/web/speak.png" width="420"> |
| **Search (⌘K)** | **Change language** |
| <img src="docs/screenshots/web/search.png" width="420"> | <img src="docs/screenshots/web/language.png" width="420"> |
| **Log in** | **Register** |
| <img src="docs/screenshots/web/log-in.png" width="420"> | <img src="docs/screenshots/web/register.png" width="420"> |

## Get the code

Clone this repo and the API side by side:

```bash
mkdir KhataFlow && cd KhataFlow
git clone https://github.com/Shantanu700/khata_flow_backend.git backend
git clone https://github.com/Shantanu700/khata_flow_apps.git khata_flow_apps
cd khata_flow_apps && bun install     # once, from the repo root; installs both apps
```

Needs [Bun](https://bun.sh). Running the API locally also needs Docker and
[mkcert](https://github.com/FiloSottile/mkcert#installation).

## Quick start: API and web app in one command

```bash
cd backend && FRONTEND_DIR=../khata_flow_apps/apps/web ./scripts/up.sh
```

That brings up the API with two demo shops and then the web app on http://localhost:3100. Sign in as
`gupta_store` (Gupta General Store) or `patel_store` (Patel Provision Store) with the `DEMO_PASSWORD` from
`backend/.env`, which the script prints when it finishes.

To run each part yourself instead, follow
[Run it yourself, without the script](https://github.com/Shantanu700/khata_flow_backend#run-it-yourself-without-the-script)
in the backend README.

## Web app (`apps/web`)

With the API already up on https://localhost:8000:

```bash
cd apps/web
cp .env.example .env.local     # KHATAFLOW_API_URL, the API the app's server calls
bun run dev:api                # http://localhost:3100 (or `bun run web` from the repo root)
```

`dev:api` passes mkcert's root certificate to Node (`NODE_EXTRA_CA_CERTS`), so the app's server can call the
API's local HTTPS with certificate checks on. The browser only ever calls this app (`/api/v1/*`, `/api/session`),
which keeps the API token in an httpOnly cookie.

- Type-check: `bun run typecheck`
- Lint: `bun run lint`
- Format: `bun run format`
- API types from the live schema: `bun run gen:api`

### Deploy to Cloudflare Workers (free plan)

The production build uses [vinext](https://github.com/cloudflare/vinext), Cloudflare's Vite-based build of the
same Next.js app. `bun run dev:api` (Next.js) stays the everyday dev server.

```bash
cd apps/web
npx cf auth login          # once per machine
bun run deploy:vinext      # builds and deploys the `app` Worker: https://app.khataflow.workers.dev
```

- The API address is `KHATAFLOW_API_URL` in `cloudflare.config.ts` (the Render service). Change it there and redeploy.
- `bun run build:vinext && bun run start:vinext` runs the built Worker locally (port 4173 with `-- --port 4173`).
- Workers have no filesystem: read files with `import`, not `fs`.

## Android app (`apps/mobile`)

Run every Expo command from `apps/mobile`, not the repo root. Run from the root, Expo creates a second, empty
Android project there.

```bash
cd apps/mobile
cp .env.example .env       # EXPO_PUBLIC_API_URL, defaults to the hosted API
bun run start              # Expo dev server (or `bun run mobile` from the repo root)
```

- **Expo Go:** scan the QR code the dev server prints.
- **Development build on a USB-connected phone** (like `flutter run`): `bunx expo run:android` builds and installs
  `com.khataflow.app`, then live-reloads from the dev server. Run it again only after adding a native module or
  changing `app.json`.
- Type-check: `bunx tsc --noEmit`

The first native build needs JDK 17 and the Android SDK (platform 37, build-tools 37.0.0, NDK 27.1.12297006):

```bash
brew install openjdk@17 && brew install --cask android-commandlinetools
export JAVA_HOME=$(/usr/libexec/java_home -v 17) ANDROID_HOME=~/Library/Android/sdk
sdkmanager --sdk_root=$ANDROID_HOME "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" "ndk;27.1.12297006"
```

### Build the APK

A release APK bundles the JavaScript, so it runs without the dev server:

```bash
cd apps/mobile
bunx expo prebuild -p android          # only if apps/mobile/android does not exist yet
cd android && ./gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a
# → android/app/build/outputs/apk/release/app-release.apk
```

Install it on a connected phone with `adb install -r app/build/outputs/apk/release/app-release.apk`.

To publish a new version, raise `version` in `app.json`, rebuild, rename the APK to `khataflow.apk` and attach it to
a new GitHub release. The download link above always points to the latest release.

```bash
gh release create v1.0.1 khataflow.apk --title "KhataFlow for Android 1.0.1"
```

Or build in the cloud with EAS (needs an Expo account): `bunx eas-cli build -p android --profile preview`.

## How it fits together

- **Same screens, two clients.** The web app serves `/`, `/khata`, `/stock`, `/staff`, `/entries` and `/bolo`
  from one route, so a refresh stays on the tab while the shell stays mounted for the GSAP morph between tabs.
  The Android app has the same five tabs plus Speak, a customer page, a staff page and Profile, as Expo Router
  screens.
- **Data** comes from the API through TanStack Query in both apps. Updates are always PUT with the whole object,
  never PATCH.
- **Speak** records the microphone and streams it to the API's live-transcript WebSocket, so your words show as
  you talk. It then sends the recording for the command and ticks off each step (heard, understood, written) as it
  happens. In the Android app, 4 seconds of silence sends the recording by itself.
- **Search** finds a customer, staff member or item, opens a screen, or works out a sum such as `250*4+30`. On the
  web it opens with ⌘K / Ctrl+K; on Android it is the bar at the top of Home.
- **Words on screen** come from the API's catalogs (`/api/v1/i18n/<language>/`), one per language, so both apps
  change language without an app update.
