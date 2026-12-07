import * as SecureStore from "expo-secure-store"
import { create } from "zustand"

import type { Session } from "@/lib/api"

const KEY = "kf.session"

/** The signed-in shop and its API token, kept in the phone's encrypted store so the app reopens signed in.
 *  `ready` turns true once the stored session has been read at launch. */
export const useSession = create<{ session: Session | null; ready: boolean; set: (s: Session | null) => void; load: () => Promise<void> }>((set) => ({
  session: null,
  ready: false,
  set: (session) => {
    set({ session })
    // Secure store doesn't exist on web (only used for checks there); the session then lasts the page.
    ;(session ? SecureStore.setItemAsync(KEY, JSON.stringify(session)) : SecureStore.deleteItemAsync(KEY)).catch(() => {})
  },
  load: async () => {
    const raw = await SecureStore.getItemAsync(KEY).catch(() => null)
    set({ session: raw ? (JSON.parse(raw) as Session) : null, ready: true })
  },
}))
