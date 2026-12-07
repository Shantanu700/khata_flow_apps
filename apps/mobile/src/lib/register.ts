import { create } from "zustand"

/** What the register steps have collected so far. `taken`: the API turned the username down, so step 2 says so. */
export const useRegister = create<{
  shop: string
  username: string
  taken: boolean
  set: (patch: Partial<{ shop: string; username: string; taken: boolean }>) => void
  reset: () => void
}>((set) => ({
  shop: "",
  username: "",
  taken: false,
  set: (patch) => set(patch),
  reset: () => set({ shop: "", username: "", taken: false }),
}))
