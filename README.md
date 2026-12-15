# KhataFlow apps

The screens of KhataFlow, a voice-first shop book for Indian kirana merchants: Dashboard, Ledger (customer
udhaar), Stock, Staff, Entries and Speak, in Hinglish and the 10 Indian languages Gnani supports. This repo holds
both clients, the web app and the Android app. The API (Django, voice pipeline, ledger, demo data) is in
[khata_flow_backend](https://github.com/Shantanu700/khata_flow_backend).

## Links

- [Web app](https://app.khataflow.workers.dev)
- [Download the Android APK](https://github.com/Shantanu700/khata_flow_apps/releases/latest/download/khataflow.apk) (39 MB), from the [latest release](https://github.com/Shantanu700/khata_flow_apps/releases/latest)
- [APK checksum](https://github.com/Shantanu700/khata_flow_apps/releases/latest/download/SHA256SUMS)
- [Demo login](#demo-login)
- [All screenshots](#screenshots)
- [API repository](https://github.com/Shantanu700/khata_flow_backend)

## Demo login

Both apps use the same API, so the same login works on the web and on the phone. Pick **Log in**, enter one of
these, then tap **Log in**.

| Shop | Username | Password |
| --- | --- | --- |
| Gupta General Store | `gupta_store` | `demo1234` |
| Patel Provision Store | `patel_store` | `demo1234` |

The demo shops hold sample customers, staff, items and entries, and everyone shares them, so what you change
there others will see. For a shop of your own, tap **Register**: it takes three steps.

## Install the Android app

1. On the phone, open the [APK link](https://github.com/Shantanu700/khata_flow_apps/releases/latest/download/khataflow.apk) and download it.
2. Open the downloaded file. Android asks once to allow installs from your browser or Files app; allow it.
3. Open KhataFlow and log in with a [demo login](#demo-login), or register.

It needs Android 7.0 or newer on a 64-bit (arm64) phone, which covers almost every phone sold since 2017. It
needs the internet: the ledger lives on the API, not on the phone.

## Technology and architecture

| Path | What |
| --- | --- |
| `apps/web` | Web app: Next.js 16, React 19, Tailwind CSS 4, shadcn/ui and GSAP, deployed to Cloudflare Workers with vinext |
| `apps/mobile` | Android app: Expo SDK 58, React Native 0.88, Expo Router, NativeWind 4, Reanimated 4, Zustand and TanStack Query |

Screens → TanStack Query → the KhataFlow API (Django on Render, Postgres on Supabase, files in Cloudflare R2) →
Gnani for speech-to-text and text-to-speech.

- **Same screens, two clients.** The web app serves `/`, `/khata`, `/stock`, `/staff`, `/entries` and `/bolo`
  from one route, so a refresh stays on the tab while the shell stays mounted for the GSAP morph between tabs.
  The Android app has the same five tabs plus Speak, a customer page, a staff page and Profile, as Expo Router
  screens.
- **Data.** Both apps read and write through the API. Updates are always PUT with the whole object, never PATCH.
  Nothing is erased: a wrong entry is undone by a new entry that reverses it.
- **Speak** records the microphone and streams it to the API's live-transcript WebSocket, so your words show as
  you talk. It then sends the recording for the command and ticks off each step (heard, understood, written) as it
  happens, then speaks the reply. In the Android app, 4 seconds of silence sends the recording by itself.
- **Search** finds a customer, staff member or item, opens a screen, or works out a sum such as `250*4+30`. On the
  web it opens with ⌘K / Ctrl+K; on Android it is the bar at the top of Home.
- **Words on screen** come from the API's catalogs (`/api/v1/i18n/<language>/`), one per language, so both apps
  change language without an app update.
- **Sign-in.** The web app keeps the API token in an httpOnly cookie and only ever calls its own server. The
  Android app keeps it in the phone's secure storage.

## Run

Clone this repo and the API side by side. Needs [Bun](https://bun.sh); running the API locally also needs Docker
and [mkcert](https://github.com/FiloSottile/mkcert#installation).

```bash
mkdir KhataFlow && cd KhataFlow
git clone https://github.com/Shantanu700/khata_flow_backend.git backend
git clone https://github.com/Shantanu700/khata_flow_apps.git khata_flow_apps
cd khata_flow_apps && bun install     # once, from the repo root; installs both apps
```

### Quick start: API and web app in one command

```bash
cd backend && FRONTEND_DIR=../khata_flow_apps/apps/web ./scripts/up.sh
```

That brings up a local API with the two demo shops and then the web app on http://localhost:3100. Locally the demo
shops use the `DEMO_PASSWORD` from `backend/.env`, which the script prints when it finishes. To run each part
yourself instead, follow
[Run it yourself, without the script](https://github.com/Shantanu700/khata_flow_backend#run-it-yourself-without-the-script)
in the backend README.

### Web app (`apps/web`)

With the API already up on https://localhost:8000:

```bash
cd apps/web
cp .env.example .env.local     # KHATAFLOW_API_URL, the API the app's server calls
bun run dev:api                # http://localhost:3100 (or `bun run web` from the repo root)
```

`dev:api` passes mkcert's root certificate to Node (`NODE_EXTRA_CA_CERTS`), so the app's server can call the
API's local HTTPS with certificate checks on.

- Type-check: `bun run typecheck`
- Lint: `bun run lint`
- Format: `bun run format`
- API types from the live schema: `bun run gen:api`

Deploy to Cloudflare Workers (free plan). The production build uses [vinext](https://github.com/cloudflare/vinext),
Cloudflare's Vite-based build of the same Next.js app:

```bash
cd apps/web
npx cf auth login          # once per machine
bun run deploy:vinext      # builds and deploys the `app` Worker: https://app.khataflow.workers.dev
```

- The API address is `KHATAFLOW_API_URL` in `cloudflare.config.ts` (the Render service). Change it there and redeploy.
- `bun run build:vinext && bun run start:vinext` runs the built Worker locally (port 4173 with `-- --port 4173`).
- Workers have no filesystem: read files with `import`, not `fs`.

### Android app (`apps/mobile`)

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
cd android
NODE_ENV=production ./gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a
# → android/app/build/outputs/apk/release/app-release.apk
```

Install it on a connected phone with `adb install -r app/build/outputs/apk/release/app-release.apk`.

To publish a new version, raise `version` in `app.json`, rebuild, rename the APK to `khataflow.apk`, write its
checksum and attach both to a new GitHub release. The download link above always points to the latest release.

```bash
shasum -a 256 khataflow.apk > SHA256SUMS
gh release create v1.0.1 khataflow.apk SHA256SUMS --title "KhataFlow for Android 1.0.1"
```

Or build in the cloud with EAS (needs an Expo account): `bunx eas-cli build -p android --profile preview`.

## Assumptions and limitations

- The API runs on Render's free plan, which sleeps after 15 minutes without traffic. The first request after that
  can take about a minute while it wakes; everything after is quick.
- Speak needs the internet: speech-to-text and the spoken reply come from Gnani through the API.
- Android only. The APK targets 64-bit ARM phones and is signed with a development key for evaluation, not a
  Play Store key. If Android refuses to update an older KhataFlow build, uninstall that one first. iOS is not
  built or tested.
- One owner per shop; there are no staff logins or roles. Staff are people in the ledger, not users.
- No notifications yet: the API does not send any.
- UI testing used ADB on a physical Android phone and Chrome for the web app. Taking a customer's photo with
  the camera has not been tried on a phone yet.

## Screenshots

Actual screenshots of the demo shop, Gupta General Store, whose customers, staff, items and entries are sample
data, not a real shop's. The Android ones were taken over ADB on a physical phone (720 × 1600) and the web ones in
Chrome at 1440 × 900, on 15 December 2026. Tap a screenshot to see it at full size.

### Android: every day

<table>
  <tr><th>Home</th><th>Home, scrolled</th><th>Search</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/home.png"><img src="docs/screenshots/android/home.png" alt="Home with today's dues, credit and payments, and the search bar" width="240"></a></td>
    <td><a href="docs/screenshots/android/home-scrolled.png"><img src="docs/screenshots/android/home-scrolled.png" alt="Home scrolled down: the logo row has slid away and the search bar stays pinned" width="240"></a></td>
    <td><a href="docs/screenshots/android/search.png"><img src="docs/screenshots/android/search.png" alt="Search results for a customer name" width="240"></a></td>
  </tr>
  <tr><th>Calculator</th><th>Speak</th><th>Entries</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/calc.png"><img src="docs/screenshots/android/calc.png" alt="Search working out 250*4+30 = 1,030, tap to copy" width="240"></a></td>
    <td><a href="docs/screenshots/android/speak.png"><img src="docs/screenshots/android/speak.png" alt="Speak chat: a spoken question and KhataFlow's answers, with each answer's timing" width="240"></a></td>
    <td><a href="docs/screenshots/android/entries.png"><img src="docs/screenshots/android/entries.png" alt="Every entry, newest first, with type filters and undo" width="240"></a></td>
  </tr>
</table>

### Android: ledger, stock and staff

<table>
  <tr><th>Ledger</th><th>Customer</th><th>Stock</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/ledger.png"><img src="docs/screenshots/android/ledger.png" alt="Customers with balances and filters for owing and clear" width="240"></a></td>
    <td><a href="docs/screenshots/android/customer.png"><img src="docs/screenshots/android/customer.png" alt="One customer's balance, credit and payment buttons and entries" width="240"></a></td>
    <td><a href="docs/screenshots/android/stock.png"><img src="docs/screenshots/android/stock.png" alt="Low items first, then every item against its limit" width="240"></a></td>
  </tr>
  <tr><th>Staff</th><th>Staff member</th><th>Profile</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/staff.png"><img src="docs/screenshots/android/staff.png" alt="Staff with dues after advance and the last 14 days of attendance" width="240"></a></td>
    <td><a href="docs/screenshots/android/staff-member.png"><img src="docs/screenshots/android/staff-member.png" alt="One staff member's month: attendance calendar, earnings and advances" width="240"></a></td>
    <td><a href="docs/screenshots/android/profile.png"><img src="docs/screenshots/android/profile.png" alt="Shop profile with language and sign out" width="240"></a></td>
  </tr>
</table>

### Android: account

<table>
  <tr><th>Log in</th><th>Log in: language</th><th>Change language</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/login.png"><img src="docs/screenshots/android/login.png" alt="Log in screen with a shopkeeper photo" width="240"></a></td>
    <td><a href="docs/screenshots/android/login-language.png"><img src="docs/screenshots/android/login-language.png" alt="Language picker on the log in screen" width="240"></a></td>
    <td><a href="docs/screenshots/android/language.png"><img src="docs/screenshots/android/language.png" alt="Language picker from Profile: Hinglish, English and 10 Indian languages" width="240"></a></td>
  </tr>
  <tr><th>Register: shop</th><th>Register: username</th><th>Register: password</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/register-1-shop.png"><img src="docs/screenshots/android/register-1-shop.png" alt="Register step 1 of 3: name your shop" width="240"></a></td>
    <td><a href="docs/screenshots/android/register-2-username.png"><img src="docs/screenshots/android/register-2-username.png" alt="Register step 2 of 3: pick a username" width="240"></a></td>
    <td><a href="docs/screenshots/android/register-3-password.png"><img src="docs/screenshots/android/register-3-password.png" alt="Register step 3 of 3: set a password" width="240"></a></td>
  </tr>
  <tr><th>Sign out</th></tr>
  <tr>
    <td><a href="docs/screenshots/android/signout.png"><img src="docs/screenshots/android/signout.png" alt="Sign out confirmation sheet" width="240"></a></td>
  </tr>
</table>

### Web

<table>
  <tr><th>Dashboard</th><th>Ledger</th></tr>
  <tr>
    <td><a href="docs/screenshots/web/dashboard.png"><img src="docs/screenshots/web/dashboard.png" alt="Web dashboard: total due, dues by age, low stock, credit and payments chart, recent entries" width="420"></a></td>
    <td><a href="docs/screenshots/web/ledger.png"><img src="docs/screenshots/web/ledger.png" alt="Web ledger: customer list beside one customer's entries" width="420"></a></td>
  </tr>
  <tr><th>Stock</th><th>Staff</th></tr>
  <tr>
    <td><a href="docs/screenshots/web/stock.png"><img src="docs/screenshots/web/stock.png" alt="Web stock: low items and every item with in and out history" width="420"></a></td>
    <td><a href="docs/screenshots/web/staff.png"><img src="docs/screenshots/web/staff.png" alt="Web staff cards with attendance, advance and salary actions" width="420"></a></td>
  </tr>
  <tr><th>Entries</th><th>Speak</th></tr>
  <tr>
    <td><a href="docs/screenshots/web/entries.png"><img src="docs/screenshots/web/entries.png" alt="Web entries table with type, date and sort filters" width="420"></a></td>
    <td><a href="docs/screenshots/web/speak.png"><img src="docs/screenshots/web/speak.png" alt="Web Speak chat beside the list of chats" width="420"></a></td>
  </tr>
  <tr><th>Search (⌘K)</th><th>Change language</th></tr>
  <tr>
    <td><a href="docs/screenshots/web/search.png"><img src="docs/screenshots/web/search.png" alt="Web command palette finding a customer" width="420"></a></td>
    <td><a href="docs/screenshots/web/language.png"><img src="docs/screenshots/web/language.png" alt="Web language picker" width="420"></a></td>
  </tr>
  <tr><th>Log in</th><th>Register</th></tr>
  <tr>
    <td><a href="docs/screenshots/web/log-in.png"><img src="docs/screenshots/web/log-in.png" alt="Web log in screen" width="420"></a></td>
    <td><a href="docs/screenshots/web/register.png"><img src="docs/screenshots/web/register.png" alt="Web register form" width="420"></a></td>
  </tr>
</table>
