import { useQuery } from "@tanstack/react-query"
import * as SecureStore from "expo-secure-store"
import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

import { API_URL, put, type Session } from "@/lib/api"
import EN from "@/lib/en-IN.json"
import { useSession } from "@/lib/session"

type Vars = Record<string, string | number | null | undefined>
export type T = (key: string, vars?: Vars) => string
export type Language = { code: string; name: string; native_name: string }

const GUEST = "kf.language"
const DEFAULT = "hi-Latn"

/** hi-Latn is Hinglish in Latin script; its dates and numbers read like en-IN. */
export const localeOf = (code: string) => (code === "hi-Latn" ? "en-IN" : code)

const fill = (text: string, vars?: Vars) => text.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? ""))
const English: T = (key, vars) => fill((EN as Record<string, string>)[key] ?? key, vars)

// The language in use, for helpers called outside components (dates, error messages) and in handlers.
let current: { t: T; locale: string } = { t: English, locale: "en-IN" }
export const tr: T = (key, vars) => current.t(key, vars)
export const trLocale = () => current.locale

type I18n = { code: string; locale: string; t: T; setLanguage: (code: string) => Promise<void> }
const I18nContext = createContext<I18n>({ code: "en-IN", locale: "en-IN", t: English, setLanguage: async () => {} })

const fetchJson = async <J,>(path: string): Promise<J> => {
  const res = await fetch(`${API_URL}/api/v1/${path}`)
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

/** The screens' words come from the API (GET /i18n/<code>/), as on the web: the shop's language once signed in,
 *  the one picked on the sign-in screen before. English, bundled with the app, fills in until the catalog arrives
 *  and for any word a catalog lacks. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const session = useSession((s) => s.session)
  const [guest, setGuest] = useState(DEFAULT)
  useEffect(
    () =>
      void SecureStore.getItemAsync(GUEST).then(
        (c) => c && setGuest(c),
        () => {},
      ),
    [],
  )
  const code = session?.shop.preferred_language ?? guest
  const strings = useQuery({ queryKey: ["strings", code], queryFn: () => fetchJson<Record<string, string>>(`i18n/${code}/`), staleTime: Infinity })

  const value = useMemo<I18n>(() => {
    const words = strings.data
    const t: T = (key, vars) => (words?.[key] ? fill(words[key], vars) : English(key, vars))
    // eslint-disable-next-line react-hooks/globals -- deliberate: tr() outside components reads the language in use
    current = { t, locale: localeOf(code) }
    return {
      code,
      locale: localeOf(code),
      t,
      setLanguage: async (next) => {
        SecureStore.setItemAsync(GUEST, next).catch(() => {})
        setGuest(next)
        const s = useSession.getState().session
        if (!s) return
        // The shop's only writable field: PUT sends it whole.
        const me = await put<Omit<Session, "token">>("me/", { shop: { preferred_language: next } }, s.token)
        useSession.getState().set({ ...s, shop: { ...s.shop, ...me?.shop, preferred_language: next } })
      },
    }
  }, [code, strings.data])
  // React Compiler caches helper calls like lastLabel(date) by their arguments, unaware they read the language, so a
  // label made before the words arrived would stay English. Remounting below when the language changes or its words
  // first arrive clears that; not on refetches (screens invalidate every query after a write).
  return (
    <I18nContext value={value}>
      <Fragment key={`${code}|${!!strings.data}`}>{children}</Fragment>
    </I18nContext>
  )
}

export const useI18n = () => useContext(I18nContext)

export const useLanguages = () => useQuery({ queryKey: ["languages"], queryFn: () => fetchJson<Language[]>("i18n/"), staleTime: Infinity })
