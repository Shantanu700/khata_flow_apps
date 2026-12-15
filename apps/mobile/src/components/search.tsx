import { useQuery } from "@tanstack/react-query"
import * as Clipboard from "expo-clipboard"
import { router } from "expo-router"
import { useEffect, useState, type ReactNode } from "react"
import { BackHandler, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ArrowIcon, BookIcon, BoxIcon, CloseIcon, HomeIcon, ListIcon, MicIcon, SearchIcon, UsersIcon } from "@/components/icons"
import { Face, photoSrc } from "@/components/photo"
import { RoundButton, useTabBar } from "@/components/screen"
import { Text } from "@/components/text"
import { get, type Page, type Party, type Product, type WithPhoto } from "@/lib/api"
import { calculate } from "@/lib/calc"
import { inr } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { FADE } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

type Hit = Party & WithPhoto & { kind: "CUSTOMER" | "STAFF" }
type Row = { key: string; run: () => void; view: ReactNode }

const SCREENS = [
  { to: "/home", label: "screen.dash.title", Icon: HomeIcon },
  { to: "/khata", label: "screen.khata.title", Icon: BookIcon },
  { to: "/stock", label: "screen.stock.title", Icon: BoxIcon },
  { to: "/staff", label: "screen.staff.title", Icon: UsersIcon },
  { to: "/entries", label: "screen.entries.title", Icon: ListIcon },
  { to: "/profile", label: "nav.profile", Icon: UsersIcon },
] as const

/** Home's search: a pill that opens the search, and the lime button beside it. */
export function SearchBar({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n()
  return (
    <View className="flex-row items-center gap-2">
      <Pressable accessibilityRole="search" accessibilityLabel={t("palette.open")} onPress={onOpen} style={{ height: 48 }} className="flex-1 flex-row items-center gap-3 rounded-full bg-surface px-5 active:opacity-80">
        <SearchIcon size={18} color={tokens["ink-muted"]} />
        <Text numberOfLines={1} className="flex-1 text-[15px] text-ink-muted">
          {t("palette.open")}
        </Text>
      </Pressable>
      <RoundButton size={48} bg={tokens.lime} label={t("palette.open")} onPress={onOpen}>
        <SearchIcon size={18} color="#000" />
      </RoundButton>
    </View>
  )
}

/** The web's ⌘K on a phone: find a customer, staff member or item, open a screen, start Speak, or type a sum
 *  (250*4+30) and tap the answer to copy it. The lime button opens the top result. */
export function SearchView({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    useTabBar.setState({ hidden: true })
    const back = BackHandler.addEventListener("hardwareBackPress", () => (onClose(), true))
    return () => (back.remove(), useTabBar.setState({ hidden: false }))
  }, [open, onClose])
  // Mounted only while open, so each opening starts empty.
  return open ? <Panel onClose={onClose} /> : null
}

function Panel({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const token = useSession((x) => x.session?.token ?? "")
  const [q, setQ] = useState("")
  const [note, setNote] = useState("")
  const query = q.trim()
  const answer = calculate(query)

  const [search, setSearch] = useState("")
  useEffect(() => {
    const id = setTimeout(() => setSearch(answer === null ? query : ""), 200)
    return () => clearTimeout(id)
  }, [query, answer])
  const found = useQuery({
    queryKey: ["palette", search],
    enabled: !!token && search !== "",
    queryFn: () => {
      const s = encodeURIComponent(search)
      return Promise.all([get<Page<Hit>>(`parties/?q=${s}&page_size=5`, token), get<Page<Product>>(`products/?q=${s}&page_size=4`, token)])
    },
  })
  const fresh = search === query && query !== ""
  const people = fresh ? (found.data?.[0].results ?? []) : []
  const items = fresh ? (found.data?.[1].results ?? []) : []

  const go = (fn: () => void) => () => (onClose(), fn())
  const copy = async (value: number) => {
    const shown = value.toLocaleString("en-IN", { maximumFractionDigits: 2 })
    try {
      await Clipboard.setStringAsync(String(value))
      setNote(t("palette.copied", { value: shown }))
      setTimeout(onClose, 800)
    } catch {
      setNote(t("palette.copyFailed"))
    }
  }
  const matches = (label: string) => label.toLowerCase().includes(query.toLowerCase())

  const groups: { heading: string; rows: Row[] }[] = []
  if (answer !== null) {
    groups.push({
      heading: t("palette.calc"),
      rows: [
        {
          key: "calc",
          run: () => void copy(answer),
          view: (
            <View className="flex-1 rounded-[22px] bg-lime px-4 py-3">
              <Text numberOfLines={1} className="text-sm text-black/70">{`${query} =`}</Text>
              <Text weight="light" numberOfLines={1} className="text-[36px] leading-[42px] text-black">
                {answer.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              </Text>
              <Text className="text-xs text-black/70">{note || t("palette.hintCopy")}</Text>
            </View>
          ),
        },
      ],
    })
  } else {
    groups.push({
      heading: t("palette.people"),
      rows: people.map((p) => ({
        key: `party-${p.id}`,
        run: go(() => router.push(p.kind === "STAFF" ? { pathname: "/staff/[id]", params: { id: p.id } } : { pathname: "/customer/[id]", params: { id: p.id } })),
        view: (
          <>
            <Face name={p.name} src={photoSrc(`parties/${p.id}`, p.photo_key)} size={36} token={token} />
            <View className="flex-1">
              <Text numberOfLines={1} className="text-[15px] text-ink">
                {p.name}
              </Text>
              <Text numberOfLines={1} className="text-xs text-ink-muted">
                {p.kind === "STAFF" ? t("screen.staff.title") : p.balance ? t("palette.due", { amount: inr(p.balance) }) : t("screen.khata.title")}
              </Text>
            </View>
            <ArrowIcon size={14} color={tokens["ink-muted"]} />
          </>
        ),
      })),
    })
    groups.push({
      heading: t("palette.items"),
      rows: items.map((p) => ({
        key: `item-${p.id}`,
        run: go(() => router.navigate("/stock")),
        view: (
          <>
            <View className={`ml-2 mr-1.5 size-2 rounded-full ${p.is_low ? "bg-red" : "bg-lime"}`} />
            <Text numberOfLines={1} className="flex-1 text-[15px] text-ink">
              {p.name}
            </Text>
            <Text className="text-xs text-ink-muted">{`${Number(p.stock_level)} ${t(`unit.${p.unit}.short`)} ${t("stock.left")}`}</Text>
          </>
        ),
      })),
    })
    groups.push({
      heading: t("palette.goto"),
      rows: SCREENS.filter((s) => matches(t(s.label))).map(({ to, label, Icon }) => ({
        key: `go-${to}`,
        run: go(() => (to === "/profile" ? router.push(to) : router.navigate(to))),
        view: (
          <>
            <View className="size-9 items-center justify-center">
              <Icon size={18} />
            </View>
            <Text className="flex-1 text-[15px] text-ink">{t(label)}</Text>
            <ArrowIcon size={14} color={tokens["ink-muted"]} />
          </>
        ),
      })),
    })
    if (matches(t("bolo.press")))
      groups.push({
        heading: t("palette.actions"),
        rows: [
          {
            key: "speak",
            run: go(() => router.push("/speak")),
            view: (
              <>
                <View className="size-9 items-center justify-center">
                  <MicIcon size={18} />
                </View>
                <Text className="flex-1 text-[15px] text-ink">{t("bolo.press")}</Text>
              </>
            ),
          },
        ],
      })
  }
  const shown = groups.filter((g) => g.rows.length)
  const top = shown[0]?.rows[0]

  return (
    <Animated.View entering={FadeIn.duration(FADE)} exiting={FadeOut.duration(FADE)} style={[StyleSheet.absoluteFill, { backgroundColor: tokens.canvas, paddingTop: insets.top + 10 }]}>
      <View className="flex-row items-center gap-2 px-4">
        <View style={{ height: 48 }} className="flex-1 flex-row items-center gap-3 rounded-full bg-surface pl-5 pr-1.5">
          <SearchIcon size={18} color={tokens["ink-muted"]} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={(v) => (setQ(v), setNote(""))}
            placeholder={t("palette.placeholder")}
            placeholderTextColor={tokens["ink-muted"]}
            accessibilityLabel={t("palette.title")}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => top?.run()}
            className="h-full flex-1 font-sans text-[15px] text-ink"
          />
          <Pressable accessibilityRole="button" accessibilityLabel={t("palette.hintClose")} onPress={onClose} className="size-9 items-center justify-center rounded-full active:bg-raised">
            <CloseIcon size={16} />
          </Pressable>
        </View>
        <RoundButton size={48} bg={tokens.lime} label={t("palette.open")} onPress={() => top?.run()}>
          <SearchIcon size={18} color="#000" />
        </RoundButton>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 8, paddingBottom: insets.bottom + 24 }}>
        {!shown.length && fresh && !found.isFetching && <Text className="px-4 py-8 text-center text-[15px] leading-[21px] text-ink-muted">{t("palette.empty", { q: query })}</Text>}
        {shown.map((g) => (
          <View key={g.heading} className="pt-2">
            <Text className="px-3 pb-1.5 pt-2 text-xs text-ink-muted">{g.heading}</Text>
            {g.rows.map((r) => (
              <Pressable key={r.key} onPress={r.run} className={`flex-row items-center gap-3 rounded-[20px] px-3 py-2 active:bg-surface ${r === top && r.key !== "calc" ? "bg-surface" : ""}`}>
                {r.view}
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </Animated.View>
  )
}
