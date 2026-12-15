import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { Redirect, router, useLocalSearchParams } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { BackIcon, CalendarIcon, ChevronIcon, SearchIcon, UndoIcon } from "@/components/icons"
import { Rise, RoundButton, Skeleton, tabButtonSize, usePull, useTabBar } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { get, type AnyEntry, type Page } from "@/lib/api"
import { UndoForm } from "@/components/undo"
import { KIND, amountOf, sourceOf } from "@/lib/entry"
import { dayLabel, isoDay, monthLabel } from "@/lib/format"
import { tr, useI18n } from "@/lib/i18n"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

const PAGE = 20
/** The kind chips and the API kinds each asks for (null: every kind), as on the web. */
const KINDS = [
  { id: "all", label: "entries.kind.all", kinds: null },
  { id: "c", label: "kind.CREDIT_GIVEN", kinds: "CREDIT_GIVEN" },
  { id: "p", label: "kind.PAYMENT_RECEIVED", kinds: "PAYMENT_RECEIVED" },
  { id: "s", label: "entries.kind.stock", kinds: "STOCK_IN,STOCK_OUT" },
  { id: "st", label: "entries.kind.staff", kinds: "ATTENDANCE,STAFF_ADVANCE,SALARY_PAID" },
  { id: "r", label: "entries.kind.undone", kinds: "REVERSAL" },
] as const

type Sort = "-id" | "-amount" | "party__name"
const SORTS = [
  { value: "-id", label: "sort.newest" },
  { value: "-amount", label: "sort.amount" },
  { value: "party__name", label: "sort.name" },
] as const

/** ISO dates, `from` the older end; null is every date. */
type Range = { from: string; to: string } | null
const shift = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return isoDay(d)
}
const PRESETS: { label: string; range: () => Range }[] = [
  { label: "range.today", range: () => ({ from: shift(0), to: shift(0) }) },
  { label: "range.yesterday", range: () => ({ from: shift(1), to: shift(1) }) },
  { label: "range.week", range: () => ({ from: shift(6), to: shift(0) }) },
  { label: "range.all", range: () => null },
]
const same = (a: Range, b: Range) => a?.from === b?.from && a?.to === b?.to
const rangeLabel = (r: Range) => {
  if (!r) return tr("range.allDates")
  const preset = PRESETS.find((p) => same(p.range(), r))
  return preset ? tr(preset.label) : r.from === r.to ? dayLabel(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`
}
/** The month's days in Monday-first rows (null pads the first week). */
const monthCells = (y: number, m: number) => [
  ...Array.from({ length: (new Date(y, m, 1).getDay() + 6) % 7 }, () => null),
  ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => isoDay(new Date(y, m, i + 1))),
]

const canUndo = (e: AnyEntry) => e.kind !== "REVERSAL" && !e.is_reversed

type Item = { type: "day"; day: string; at: number } | { type: "row"; e: AnyEntry; first: boolean; last: boolean }

/** One entry inside its day's card: the kind's dot, who or what, the kind and source, the amount, and undo. */
function Row({ e, first, last, onUndo }: { e: AnyEntry; first: boolean; last: boolean; onUndo: () => void }) {
  const undo = e.kind === "REVERSAL"
  const { t } = useI18n()
  const meta = [KIND[e.kind].label, `#${e.id}`, sourceOf(e.voice_command_input_mode) ?? t("src.MANUAL"), e.is_reversed ? t("entry.undone") : undo ? t("entry.undid", { id: e.reverses }) : ""]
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
          <RoundButton size={40} bg={tokens.raised} label={t("entry.undoLabel", { id: e.id })} onPress={onUndo}>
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

/** Dates and order, in the sheet: a preset, or two taps on the calendar (start, then end), as on the web. */
function FilterForm({ range, sort, onRange, onSort }: { range: Range; sort: Sort; onRange: (r: Range, done: boolean) => void; onSort: (s: Sort) => void }) {
  const { t } = useI18n()
  const today = isoDay()
  const [anchor, setAnchor] = useState<string | null>(null)
  const [month, setMonth] = useState(() => {
    const [y, m] = (range?.to ?? today).split("-").map(Number)
    return { y, m: m - 1 }
  })
  const now = new Date()
  const atLatest = month.y === now.getFullYear() && month.m === now.getMonth()
  const step = (by: number) => setMonth(({ y, m }) => ({ y: new Date(y, m + by, 1).getFullYear(), m: new Date(y, m + by, 1).getMonth() }))
  const pick = (iso: string) => {
    if (anchor === null) return (setAnchor(iso), onRange({ from: iso, to: iso }, false))
    setAnchor(null)
    onRange(anchor < iso ? { from: anchor, to: iso } : { from: iso, to: anchor }, true)
  }
  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">
          {t("entries.filterTitle")}
        </Text>
        <Text className="text-[15px] leading-[21px] text-ink-muted">{anchor ? t("range.pickEnd") : t("range.pickStart")}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("range.label")} className="flex-row gap-1 rounded-full bg-canvas p-1">
        {PRESETS.map((p) => {
          const on = same(p.range(), range)
          return (
            <Pressable
              key={p.label}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => (setAnchor(null), onRange(p.range(), true))}
              className={`h-10 flex-1 items-center justify-center rounded-full active:opacity-80 ${on ? "bg-lime" : ""}`}
            >
              <Text numberOfLines={1} className={`text-[13px] ${on ? "text-black" : "text-ink-muted"}`}>
                {t(p.label)}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <View>
        <View className="mb-2 flex-row items-center justify-between">
          <RoundButton size={36} bg={tokens.raised} label={t("range.prevMonth")} onPress={() => step(-1)}>
            <BackIcon size={14} />
          </RoundButton>
          <Text className="text-[15px] text-ink">{monthLabel(`${month.y}-${String(month.m + 1).padStart(2, "0")}`)}</Text>
          <View style={{ opacity: atLatest ? 0.3 : 1 }} pointerEvents={atLatest ? "none" : "auto"}>
            <RoundButton size={36} bg={tokens.raised} label={t("range.nextMonth")} onPress={() => step(1)}>
              <ChevronIcon size={14} />
            </RoundButton>
          </View>
        </View>
        <View className="flex-row flex-wrap">
          {t("weekday.short")
            .split(",")
            .map((w) => (
              <Text key={w} style={{ width: `${100 / 7}%` }} className="pb-1.5 text-center text-[11px] text-ink-muted">
                {w}
              </Text>
            ))}
          {monthCells(month.y, month.m).map((iso, i) => {
            if (!iso) return <View key={`pad${i}`} style={{ width: `${100 / 7}%` }} />
            const future = iso > today
            const inside = !!range && iso >= range.from && iso <= range.to
            const edge = !!range && (iso === range.from || iso === range.to)
            const col = i % 7
            const span = !!range && range.from !== range.to
            return (
              // The range's band runs behind its days, rounded at its ends and at each week's edges.
              <View
                key={iso}
                style={{ width: `${100 / 7}%`, backgroundColor: inside && span ? "rgba(185,255,102,0.15)" : "transparent" }}
                className={`my-0.5 h-10 items-center justify-center ${iso === range?.from || col === 0 ? "rounded-l-full" : ""} ${iso === range?.to || col === 6 ? "rounded-r-full" : ""}`}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={dayLabel(iso)}
                  accessibilityState={{ selected: inside, disabled: future }}
                  disabled={future}
                  onPress={() => pick(iso)}
                  className={`size-10 items-center justify-center rounded-full active:opacity-70 ${edge ? "bg-lime" : ""}`}
                >
                  <Text className={`text-sm ${edge ? "text-black" : future ? "text-ink-muted opacity-40" : iso === today ? "text-lime" : "text-ink"}`}>{Number(iso.slice(8))}</Text>
                </Pressable>
              </View>
            )
          })}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">{t("sort.label")}</Text>
        <View className="self-start">
          <Segmented label={t("sort.label")} options={SORTS.map((o) => ({ value: o.value, label: t(o.label) }))} value={sort} onChange={onSort} />
        </View>
      </View>
    </View>
  )
}

export default function Entries() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const width = useWindowDimensions().width
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all")
  const [sort, setSort] = useState<Sort>("-id")
  const [range, setRange] = useState<Range>(null)
  // Home's "Credit given" / "Money received" open this tab on their kind; the param is spent once applied.
  const { kind: asked } = useLocalSearchParams<{ kind?: string }>()
  useEffect(() => {
    if (!asked || !KINDS.some((k) => k.id === asked)) return
    setKind(asked as (typeof KINDS)[number]["id"])
    router.setParams({ kind: undefined })
  }, [asked])
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  const chip = KINDS.find((k) => k.id === kind)!
  const list = useInfiniteQuery({
    queryKey: ["entries", "all", kind, q, sort, range?.from, range?.to],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ ordering: sort, page: String(pageParam), page_size: String(PAGE) })
      if (chip.kinds) params.set("kind", chip.kinds)
      if (q) params.set("q", q)
      if (range) (params.set("date_from", range.from), params.set("date_to", range.to))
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
  const filtered = sort !== "-id" || range !== null

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-[14px] px-4 pb-3.5" style={{ paddingTop: insets.top + 10 }}>
        <Rise i={0}>
          <View className="flex-row items-end justify-between gap-3 pt-1">
            <View className="shrink">
              <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
                {t("screen.entries.title")}
              </Text>
              {count !== undefined ? (
                <Text numberOfLines={1} className="mt-1 text-[17px] text-ink-muted">
                  {t("entries.sub", { kind: t(chip.label), range: rangeLabel(range), count })}
                </Text>
              ) : (
                <Skeleton width={170} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
              )}
            </View>
            <View>
              <RoundButton size={48} bg={tokens.surface} label={t("entries.filterTitle")} onPress={() => open({ mode: "filter" })}>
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
              accessibilityLabel={t("entries.searchLabel")}
              value={query}
              onChangeText={setQuery}
              placeholder={t("entries.search")}
              placeholderTextColor={tokens["ink-muted"]}
              autoCorrect={false}
              returnKeyType="search"
              className="h-full flex-1 font-sans text-[15px] text-ink"
            />
          </View>
        </Rise>
        <Rise i={2}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("entries.kindLabel")} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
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
                  <Text className={`text-sm ${on ? "text-black" : "text-ink"}`}>{t(k.label)}</Text>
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
              <Text className="text-sm text-red-ink">{t("error.loadRetry")}</Text>
            </Pressable>
          ) : (
            <Text className="py-6 text-center text-[15px] text-ink-muted">{t("entries.none")}</Text>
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
            id={form.e.id}
            detail={[form.e.party_name || form.e.product_name, KIND[form.e.kind].label, amountOf(form.e)].filter(Boolean).join(" · ")}
            token={token}
            onKeep={closeSheet}
            // An undo can change any screen's figures: refetch whatever is showing.
            onDone={() => (qc.invalidateQueries(), closeSheet())}
          />
        )}
        {form?.mode === "filter" && <FilterForm key={form.n} range={range} sort={sort} onRange={(r, done) => (setRange(r), done && closeSheet())} onSort={setSort} />}
      </Sheet>
    </View>
  )
}
