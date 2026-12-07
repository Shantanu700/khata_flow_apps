import { create } from "zustand"

import type { Session } from "@/lib/api"

// ponytail: kept in memory only, so closing the app signs out. Persist it (expo-secure-store) once that's picked.
export const useSession = create<{ session: Session | null; set: (s: Session | null) => void }>((set) => ({
  session: null,
  set: (session) => set({ session }),
}))
