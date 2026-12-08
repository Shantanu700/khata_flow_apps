import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Redirect } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ErrorNote, errorText } from "@/components/form"
import { CalendarIcon, CheckIcon, SearchIcon, UndoIcon } from "@/components/icons"
import { Rise, RoundButton, Skeleton, tabButtonSize, usePull, useTabBar } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { get, post, type AnyEntry, type Page } from "@/lib/api"
import { dayLabel, inr, isoDay, qty } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

const PAGE = 20
const KIND: Record<AnyEntry["kind"], { label: string; dot: string }> = {
  CREDIT_GIVEN: { label: "Credit", dot: tokens["chart-udhaar"] },
  PAYMENT_RECEIVED: { label: "Payment", dot: tokens["chart-vasooli"] },
  STOCK_IN: { label: "Stock in", dot: tokens["chart-single"] },
  STOCK_OUT: { label: "Stock out", dot: tokens["chart-quiet"] },
  ATTENDANCE: { label: "Attendance", dot: tokens.cyan },
  STAFF_ADVANCE: { label: "Advance", dot: tokens["heat-3"] },
  SALARY_PAID: { label: "Salary", dot: tokens["heat-2"] },
  REVERSAL: { label: "Undo", dot: tokens.hairline },
}
const SOURCE: Record<string, string> = { AUDIO: "Spoken", TEXT: "Typed" }
const UNIT_SHORT: Record<string, string> = { PACKET: "pkt", KG: "kg", LITRE: "L", PIECE: "pc" }

/** The kind chips and the API kinds each asks for (null: every kind), as on the web. */
const KINDS = [
  { id: "all", label: "All types", kinds: null },
  { id: "c", label: "Credit", kinds: "CREDIT_GIVEN" },
  { id: "p", label: "Payment", kinds: "PAYMENT_RECEIVED" },
  { id: "s", label: "Stock", kinds: "STOCK_IN,STOCK_OUT" },
  { id: "st", label: "Staff", kinds: "ATTENDANCE,STAFF_ADVANCE,SALARY_PAID" },
  { id: "r", label: "Undone", kinds: "REVERSAL" },
] as const

type Sort = "-id" | "-amount" | "party__name"
const SORTS = [
  { value: "-id", label: "Newest" },
  { value: "-amount", label: "Amount" },
  { value: "party__name", label: "Name" },
] as const

type Range = "all" | "today" | "yesterday" | "week"
const shift = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return isoDay(d)
}
const RANGES: { value: Range; label: string; from?: () => string; to?: () => string }[] = [
  { value: "all", label: "All dates" },
  { value: "today", label: "Today", from: () => shift(0), to: () => shift(0) },
  { value: "yesterday", label: "Yesterday", from: () => shift(1), to: () => shift(1) },
  { value: "week", label: "7 days", from: () => shift(6), to: () => shift(0) },
]

const amountOf = (e: AnyEntry) =>
  e.kind === "REVERSAL" ? `#${e.reverses}` : e.quantity !== null && e.product_name ? `${qty(e.quantity)} ${UNIT_SHORT[e.product_unit ?? ""] ?? ""}` : e.kind === "ATTENDANCE" ? "Present" : inr(e.amount ?? 0)
const canUndo = (e: AnyEntry) => e.kind !== "REVERSAL" && !e.is_reversed

type Item = { type: "day"; day: string; at: number } | { type: "row"; e: AnyEntry; first: boolean; last: boolean }

/** One entry inside its day's card: the kind's dot, who or what, the kind and source, the amount, and undo. */
function Row({ e, first, last, onUndo }: { e: AnyEntry; first: boolean; last: boolean; onUndo: () => void }) {
  const undo = e.kind === "REVERSAL"
  const meta = [KIND[e.kind].label, `#${e.id}`, SOURCE[e.voice_command_input_mode] ?? "By hand", e.is_reversed ? "undone" : undo ? `entry #${e.reverses} undone` : ""]
  return (
    <View className={`bg-surface pl-[18px] pr-2 ${first ? "rounded-t-[32px] pt-1" : ""} ${last ? "rounded-b-[32px] pb-1" : ""}`}>
      <View className={`flex-row items-center gap-3 py-3 ${first ? "" : "border-t border-raised"}`}>
        <View className={`flex-1 flex-row items-center gap-3 ${e.is_reversed || undo ? "opacity-50" : ""}`}>
          <View className="size-[9px] rounded-full" style={{ backgroundColor: KIND[e.kind].dot }} />
          <View className="flex-1 gap-0.5">
            <Text numberOfLines={1} className={`text-[15px] text-ink ${e.is_reversed ? "line-through" : ""}`}>
              {e.party_name || e.product_name || KIND[e.kind].label}
            </Text>
            <Text numberOfLines={1} className="text-xs text-ink-muted">
              {meta.filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Text className={`text-[15px] text-ink ${e.is_reversed ? "line-through" : ""}`}>{amountOf(e)}</Text>
        </View>
        {canUndo(e) ? (
          <RoundButton size={40} bg={tokens.raised} label={`Undo #${e.id}`} onPress={onUndo}>
            <UndoIcon size={16} color={tokens["ink-muted"]} />
          </RoundButton>
        ) : (
          <View className="w-10" />
        )}
      </View>
    </View>
  )
}

function RowSkeleton({ first, last }: { first?: boolean; last?: boolean }) {
  return (
    <View className={`bg-surface py-3 pl-[18px] pr-2 ${first ? "rounded-t-[32px] pt-4" : ""} ${last ? "rounded-b-[32px] pb-4" : ""}`}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-2">
          <Skeleton width={120} height={13} />
          <Skeleton width={160} height={10} />
        </View>
        <Skeleton width={50} height={13} />
        <Skeleton width={40} height={40} />
      </View>
    </View>
  )
}

/** Undo, after a yes: the server writes a reversal, and the entry stays in the list, struck through. */
function UndoForm({ e, token, onDone, onKeep }: { e: AnyEntry; token: string; onDone: () => void; onKeep: () => void }) {
  const [error, setError] = useState("")
  const undo = useMutation({ mutationFn: () => post(`entries/${e.id}/undo/`, {}, token), onSuccess: onDone, onError: (err) => setError(errorText(err)) })
  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">{`Undo #${e.id}?`}</Text>
        <Text className="text-sm text-ink-muted">{`${e.party_name || e.product_name || ""} · ${KIND[e.kind].label} · ${amountOf(e)}. An undo entry is written; this one stays in the list, struck through.`}</Text>
      </View>
      <ErrorNote text={error} />
      <Pressable accessibilityRole="button" disabled={undo.isPending} onPress={() => undo.mutate()} className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-lime active:opacity-85 disabled:opacity-60">
        <UndoIcon size={18} color={tokens.deep} />
        <Text weight="medium" className="text-base text-deep">
          {undo.isPending ? "Undoing…" : "Yes, undo"}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onKeep} className="h-12 items-center justify-center rounded-full active:opacity-70">
        <Text className="text-base text-ink-muted">Keep it</Text>
      </Pressable>
    </View>
  )
}

/** Dates and order, in the sheet. */
function FilterForm({ range, sort, onRange, onSort }: { range: Range; sort: Sort; onRange: (r: Range) => void; onSort: (s: Sort) => void }) {
  return (
    <View className="gap-5">
      <Text weight="light" className="text-[26px] leading-[32px] text-ink">
        Dates and order
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Pick dates" className="gap-1.5">
        {RANGES.map((r) => (
          <Pressable
            key={r.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: r.value === range }}
            onPress={() => onRange(r.value)}
            className={`h-14 flex-row items-center rounded-full px-5 active:opacity-80 ${r.value === range ? "bg-raised" : "bg-canvas"}`}
          >
            <Text className="flex-1 text-base text-ink">{r.label}</Text>
            {r.value === range && <CheckIcon size={16} />}
          </Pressable>
        ))}
      </View>
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">Sort</Text>
        <View className="self-start">
          <Segmented label="Sort" options={SORTS} value={sort} onChange={onSort} />
        </View>
      </View>
    </View>
  )
}

export default function Entries() {
  const insets = useSafeAreaInsets()
  const width = useWindowDimensions().width
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all")
  const [sort, setSort] = useState<Sort>("-id")
  const [range, setRange] = useState<Range>("all")
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])

  const chip = KINDS.find((k) => k.id === kind)!
  const dates = RANGES.find((r) => r.value === range)!
  const list = useInfiniteQuery({
    queryKey: ["entries", "all", kind, q, sort, range],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ ordering: sort, page: String(pageParam), page_size: String(PAGE) })
      if (chip.kinds) params.set("kind", chip.kinds)
      if (q) params.set("q", q)
      if (dates.from) params.set("date_from", dates.from())
      if (dates.to) params.set("date_to", dates.to!())
      return get<Page<AnyEntry>>(`entries/?${params}`, token)
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const pull = usePull(() => list.refetch())

  type Form = { mode: "undo"; e: AnyEntry } | { mode: "filter" }
  const [form, setForm] = useState<(Form & { n: number }) | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const open = (f: Form) => (setForm({ ...f, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))
  useEffect(() => {
    useTabBar.setState({ hidden: sheetOpen })
    return () => useTabBar.setState({ hidden: false })
  }, [sheetOpen])

  if (!token) return <Redirect href="/" />

  const rows = list.data?.pages.flatMap((pg) => pg.results) ?? []
  const count = list.data?.pages[0]?.count
  // Newest first reads by day: each day's entries in one card under its date. Other orders are one card.
  const items: Item[] = []
  rows.forEach((e, i) => {
    const day = sort === "-id" ? e.occurred_on : ""
    const prev = rows[i - 1]
    const next = rows[i + 1]
    const starts = !prev || (sort === "-id" && prev.occurred_on !== day)
    if (starts && day) items.push({ type: "day", day, at: e.id })
    items.push({ type: "row", e, first: starts, last: !next || (sort === "-id" && next.occurred_on !== day) })
  })
  const filtered = sort !== "-id" || range !== "all"

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-[14px] px-4 pb-3.5" style={{ paddingTop: insets.top + 10 }}>
        <Rise i={0}>
          <View className="flex-row items-end justify-between gap-3 pt-1">
            <View className="shrink">
              <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
                Entries
              </Text>
              {count !== undefined ? (
                <Text numberOfLines={1} className="mt-1 text-[17px] text-ink-muted">{`${chip.label} · ${dates.label} · ${count}`}</Text>
              ) : (
                <Skeleton width={170} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
              )}
            </View>
            <View>
              <RoundButton size={48} bg={tokens.surface} label="Dates and order" onPress={() => open({ mode: "filter" })}>
                <CalendarIcon size={18} />
              </RoundButton>
              {filtered && <View pointerEvents="none" className="absolute right-0.5 top-0.5 size-3 rounded-full border-2 border-canvas bg-lime" />}
            </View>
          </View>
        </Rise>
        <Rise i={1}>
          <View className="h-[52px] flex-row items-center gap-2.5 rounded-full bg-surface px-5">
            <SearchIcon size={18} color={tokens["ink-muted"]} />
            <TextInput
              accessibilityLabel="Search entries"
              value={query}
              onChangeText={setQuery}
              placeholder="Search name or #"
              placeholderTextColor={tokens["ink-muted"]}
              autoCorrect={false}
              returnKeyType="search"
              className="h-full flex-1 font-sans text-[15px] text-ink"
            />
          </View>
        </Rise>
        <Rise i={2}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Filter by type" style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
            {KINDS.map((k) => {
              const on = k.id === kind
              return (
                <Pressable
                  key={k.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setKind(k.id)}
                  className={`h-10 justify-center rounded-full border px-[18px] active:opacity-80 ${on ? "border-lime bg-lime" : "border-raised"}`}
                >
                  <Text className={`text-sm ${on ? "text-black" : "text-ink"}`}>{k.label}</Text>
                </Pressable>
              )
            })}
          </ScrollView>
        </Rise>
      </View>

      <FlatList
        data={items}
        keyExtractor={(it) => (it.type === "day" ? `d|${it.at}` : `r|${it.e.id}`)}
        renderItem={({ item, index }) => (
          <Animated.View
            entering={FadeInDown.delay(index < 10 ? (index + 3) * STAGGER : 0)
              .duration(ENTER.duration)
              .easing(ENTER.easing)}
          >
            {item.type === "day" ? (
              <Text className={`px-1.5 pb-2 text-sm text-ink-muted ${index ? "pt-4" : ""}`}>{dayLabel(item.day)}</Text>
            ) : (
              <Row e={item.e} first={item.first} last={item.last} onUndo={() => open({ mode: "undo", e: item.e })} />
            )}
          </Animated.View>
        )}
        ListEmptyComponent={
          list.isPending ? (
            <View>
              <Skeleton width={70} height={12} style={{ marginBottom: 12, marginLeft: 6 }} />
              <RowSkeleton first />
              <RowSkeleton />
              <RowSkeleton last />
            </View>
          ) : list.isError ? (
            <Pressable onPress={() => list.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
              <Text className="text-sm text-red-ink">Couldn&apos;t load. Tap to retry.</Text>
            </Pressable>
          ) : (
            <Text className="py-6 text-center text-[15px] text-ink-muted">No entries found.</Text>
          )
        }
        ListFooterComponent={
          list.hasNextPage ? (
            <View className="pt-2.5">
              <RowSkeleton first last />
            </View>
          ) : undefined
        }
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12 + tabButtonSize(width) + 12 + 16 }}
        refreshControl={<RefreshControl {...pull} />}
      />

      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form?.mode === "undo" && (
          <UndoForm
            key={form.n}
            e={form.e}
            token={token}
            onKeep={closeSheet}
            // An undo can change any screen's figures: refetch whatever is showing.
            onDone={() => (qc.invalidateQueries(), closeSheet())}
          />
        )}
        {form?.mode === "filter" && <FilterForm key={form.n} range={range} sort={sort} onRange={(r) => (setRange(r), closeSheet())} onSort={setSort} />}
      </Sheet>
    </View>
  )
}
