# KhataFlow apps

A voice-first shop book for kirana stores. This repo holds the clients; the API lives in [khata_flow_backend](https://github.com/Shantanu700/khata_flow_backend).

| Path | What |
| --- | --- |
| `apps/web` | Next.js web app on Cloudflare Workers (vinext) |
| `apps/mobile` | Android app: Expo, NativeWind, Reanimated, Zustand, TanStack Query |

```sh
bun install        # once, from the root
bun run web        # web on :3100 (see apps/web/README.md for env)
bun run mobile     # Expo dev server
```

Deploy web: `cd apps/web && bun run deploy:vinext`.
