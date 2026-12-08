import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Redirect } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ErrorNote, Input, PrimaryButton, errorText } from "@/components/form"
import { CloseIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon, WarningIcon } from "@/components/icons"
import { Rise, RoundButton, Skeleton, tabButtonSize, usePull, useTabBar } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { ApiError, del, get, post, put, type Page, type Product, type Unit } from "@/lib/api"
import { qty } from "@/lib/format"
import { useI18n, type T } from "@/lib/i18n"
import { useLiftOnFocus } from "@/lib/keyboard"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

const PAGE = 20
const MAX = 100_000
const UNIT_KEYS: Unit[] = ["PACKET", "KG", "LITRE", "PIECE"]
const short = (t: T, u: Unit) => t(`unit.${u}.short`)
const LOW_TINT = "rgba(239,73,73,0.18)" // red at 18%, the design's "low" pill
const TICK = "rgba(255,255,255,0.6)"

type Move = "STOCK_IN" | "STOCK_OUT"

// Quantities to three decimals, so 2.3 − 0.1 reads 2.2.
const round3 = (n: number) => Math.round(n * 1000) / 1000
/** How full the bar is, as on the web: the limit sits at half. */
const fill = (p: Product) => Math.min(100, (p.stock_level / Math.max(1, p.low_stock_threshold * 2)) * 100)

/** A low item in the strip at the top: the red tag, what's left, and the name. */
function LowCard({ p, onPress }: { p: Product; onPress: () => void }) {
  const { t } = useI18n()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${t("stock.meter", { level: `${qty(p.stock_level)} ${short(t, p.unit)}`, threshold: qty(p.low_stock_threshold) })}, ${t("stock.low")}`}
      onPress={onPress}
      className="w-[156px] gap-3.5 rounded-[32px] bg-surface px-[18px] pb-5 pt-[18px] active:opacity-90"
    >
      <View className="flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-[5px]" style={{ backgroundColor: LOW_TINT }}>
        <WarningIcon size={12} color={tokens["red-ink"]} />
        <Text weight="medium" className="text-xs text-red-ink">
          {t("stock.low")}
        </Text>
      </View>
      <View className="gap-0.5">
        <Text weight="light" numberOfLines={1} adjustsFontSizeToFit className="text-[36px] leading-[40px] text-ink">
          {qty(p.stock_level)}
        </Text>
        <Text numberOfLines={1} className="text-[13px] text-ink-muted">{`${t(`unit.${p.unit}`)} · ${t("stock.threshold", { value: qty(p.low_stock_threshold) })}`}</Text>
      </View>
      <Text numberOfLines={2} className="text-[15px] leading-[19px] text-ink">
        {p.name}
      </Text>
    </Pressable>
  )
}

function LowSkeleton() {
  return (
    <View className="w-[156px] gap-3.5 rounded-[32px] bg-surface px-[18px] pb-5 pt-[18px]">
      <Skeleton width={56} height={22} />
      <View className="gap-2">
        <Skeleton width={50} height={32} radius={12} />
        <Skeleton width={100} height={11} />
      </View>
      <Skeleton width={90} height={13} />
    </View>
  )
}

/** One item in the list: name and what's left over the limit, and a bar whose tick marks the limit. */
function ItemRow({ p, onPress }: { p: Product; onPress: () => void }) {
  const { t } = useI18n()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${t("stock.meter", { level: `${qty(p.stock_level)} ${short(t, p.unit)}`, threshold: qty(p.low_stock_threshold) })}${p.is_low ? `, ${t("stock.low")}` : ""}`}
      onPress={onPress}
      className="gap-2 py-[9px] active:opacity-80"
    >
      <View className="flex-row items-baseline justify-between gap-2.5">
        <Text numberOfLines={1} className="shrink text-[15px] text-ink">
          {p.name}
        </Text>
        <Text className={`text-[15px] ${p.is_low ? "text-red-ink" : "text-ink"}`}>
          {qty(p.stock_level)}
          <Text className="text-xs text-ink-muted">{` / ${qty(p.low_stock_threshold)} ${short(t, p.unit)}`}</Text>
        </Text>
      </View>
      <View className="h-3 rounded-full bg-raised">
        <View className="absolute bottom-0 left-0 top-0 rounded-full" style={{ width: `${fill(p)}%`, backgroundColor: p.is_low ? tokens.red : tokens.lime }} />
        <View className="absolute -bottom-[3px] -top-[3px] left-1/2 -ml-px w-0.5 rounded-[1px]" style={{ backgroundColor: TICK }} />
      </View>
    </Pressable>
  )
}

function RowSkeleton() {
  return (
    <View className="gap-2.5 py-[9px]">
      <View className="flex-row justify-between">
        <Skeleton width={120} height={13} />
        <Skeleton width={60} height={13} />
      </View>
      <Skeleton width="100%" height={12} />
    </View>
  )
}

/** Stock in or out for one item, in the sheet: how much, and what's left after. */
function MoveForm({ p, first, token, onDone, onEdit }: { p: Product; first: Move; token: string; onDone: () => void; onEdit: () => void }) {
  const { t } = useI18n()
  const lift = useLiftOnFocus()
  const [kind, setKind] = useState<Move>(first)
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const val = Number(amount) || 0
  const out = kind === "STOCK_OUT"
  const over = out && val > p.stock_level
  const unit = short(t, p.unit)

  const save = useMutation({
    mutationFn: () => post("entries/", { kind, product: p.id, quantity: val }, token),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  })
  const submit = () => {
    if (val <= 0) return setError(t("form.enterQuantity"))
    if (val > MAX) return setError(t("form.max", { max: MAX.toLocaleString("en-IN") }))
    if (over) return
    setError("")
    save.mutate()
  }

  return (
    <View className="gap-5">
      {/* Item names run long, so the name gets its own line and the toggle sits under it. */}
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-1">
          <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">
            {p.name}
          </Text>
          <Text className="text-sm text-ink-muted">{t("stock.meter", { level: `${qty(p.stock_level)} ${unit}`, threshold: qty(p.low_stock_threshold) })}</Text>
        </View>
        <RoundButton size={44} bg={tokens.raised} label={t("stock.edit", { name: p.name })} onPress={onEdit}>
          <PencilIcon size={16} />
        </RoundButton>
      </View>
      <View className="self-start">
        <Segmented label={t("stock.moveLabel")} options={(["STOCK_IN", "STOCK_OUT"] as const).map((k) => ({ value: k, label: t(`kind.${k}`) }))} value={kind} onChange={(k) => (setKind(k), setError(""))} />
      </View>

      <View className={`h-16 flex-row items-center gap-2 rounded-full border-2 bg-raised px-[22px] ${over ? "border-red-ink" : "border-transparent"}`}>
        <TextInput
          accessibilityLabel={t("col.quantity")}
          value={amount}
          // Up to six digits and three decimals, as the API keeps them.
          onChangeText={(v) => (setAmount(v.replace(/[^\d.]/g, "").match(/^\d{0,6}(\.\d{0,3})?/)?.[0] ?? ""), setError(""))}
          onFocus={lift}
          keyboardType="decimal-pad"
          autoFocus
          placeholder="0"
          placeholderTextColor={tokens["ink-muted"]}
          className="h-full flex-1 font-sans-light text-2xl text-ink"
        />
        <Text className="text-base text-ink-muted">{unit}</Text>
      </View>

      <View accessibilityLiveRegion="polite" className="flex-row items-center justify-between rounded-[20px] bg-canvas px-5 py-4">
        {over ? (
          <Text className="text-sm text-red-ink">{t("error.NEGATIVE_STOCK")}</Text>
        ) : (
          <>
            <Text className="text-sm text-ink-muted">{t("stock.after")}</Text>
            <Text className="text-[17px] text-ink">{`${qty(round3(p.stock_level + (out ? -val : val)))} ${unit}`}</Text>
          </>
        )}
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={t(`kind.${kind}`)} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
    </View>
  )
}

// Up to six digits and three decimals, as the API keeps them.
const decimal = (v: string) => v.replace(/[^\d.]/g, "").match(/^\d{0,6}(\.\d{0,3})?/)?.[0] ?? ""

/** A new item (name, unit, what's there now, low-stock limit), or an existing one's unit and limit, or its removal.
 *  Stock itself changes only through entries, so an opening amount is written as a stock-in. */
function ItemForm({ item, token, onDone }: { item: Product | null; token: string; onDone: () => void }) {
  const { t } = useI18n()
  const [name, setName] = useState("")
  const [unit, setUnit] = useState<Unit>(item?.unit ?? "PACKET")
  const [opening, setOpening] = useState("0")
  const [limit, setLimit] = useState(qty(item?.low_stock_threshold ?? 5))
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)

  const save = useMutation({
    mutationFn: async () => {
      const low_stock_threshold = Number(limit) || 0
      // The whole item goes back on edit (PUT); only the unit and limit change.
      if (item) return put(`products/${item.id}/`, { name: item.name, aliases: item.aliases, unit, low_stock_threshold, is_active: item.is_active }, token)
      const made = await post<Product>("products/", { name: name.trim().replace(/\s+/g, " "), aliases: [], unit, low_stock_threshold }, token)
      if (Number(opening) > 0) await post("entries/", { kind: "STOCK_IN", product: made.id, quantity: Number(opening) }, token)
    },
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError && e.details.name ? t("error.duplicateName", { name: name.trim() }) : errorText(e)),
  })
  const remove = useMutation({ mutationFn: () => del(`products/${item!.id}/`, token), onSuccess: onDone, onError: (e) => setError(errorText(e)) })

  const submit = () => {
    if (!item && !name.trim()) return setError(t("form.nameMissing"))
    if (Number(limit) > MAX || Number(opening) > MAX) return setError(t("form.max", { max: MAX.toLocaleString("en-IN") }))
    setError("")
    save.mutate()
  }

  if (item && removing)
    return (
      <View className="gap-5">
        <View className="gap-1">
          <Text weight="light" className="text-[26px] leading-[32px] text-ink">
            {t("stock.deleteTitle", { name: item.name })}
          </Text>
          <Text className="text-sm text-ink-muted">{t("stock.deleteBody")}</Text>
        </View>
        <ErrorNote text={error} />
        <Pressable
          accessibilityRole="button"
          disabled={remove.isPending}
          onPress={() => remove.mutate()}
          className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-danger-soft active:opacity-85 disabled:opacity-60"
        >
          <TrashIcon size={18} color={tokens.deep} />
          <Text weight="medium" className="text-base text-deep">
            {remove.isPending ? t("form.removing") : t("form.confirmDelete")}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(false), setError(""))} className="h-12 items-center justify-center rounded-full active:opacity-70">
          <Text className="text-base text-ink-muted">{t("form.keepIt")}</Text>
        </Pressable>
      </View>
    )

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">
          {item ? item.name : t("stock.new")}
        </Text>
        <Text className="text-sm text-ink-muted">{item ? t("stock.editBody") : t("stock.newBody")}</Text>
      </View>
      {!item && (
        <Input accessibilityLabel={t("form.name")} placeholder={t("stock.namePlaceholder")} value={name} onChangeText={(v) => (setName(v), setError(""))} maxLength={40} autoFocus invalid={!!error && !name.trim()} />
      )}
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">{t("stock.unit")}</Text>
        <View className="self-start">
          <Segmented label={t("stock.unit")} options={UNIT_KEYS.map((u) => ({ value: u, label: t(`unit.${u}`) }))} value={unit} onChange={setUnit} />
        </View>
      </View>
      <View className="flex-row gap-2.5">
        {!item && (
          <View className="flex-1 gap-2">
            <Text className="text-[13px] text-ink-muted">{t("stock.opening")}</Text>
            <Input accessibilityLabel={t("stock.opening")} value={opening} onChangeText={(v) => setOpening(decimal(v))} keyboardType="decimal-pad" selectTextOnFocus />
          </View>
        )}
        <View className="flex-1 gap-2">
          <Text className="text-[13px] text-ink-muted">{t("stock.thresholdLabel")}</Text>
          <Input accessibilityLabel={t("stock.thresholdLabel")} value={limit} onChangeText={(v) => setLimit(decimal(v))} keyboardType="decimal-pad" selectTextOnFocus autoFocus={!!item} />
        </View>
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={item ? t("form.save") : t("form.add")} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
      {item && (
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(true), setError(""))} className="h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70">
          <TrashIcon size={16} color={tokens["red-ink"]} />
          <Text className="text-base text-red-ink">{t("stock.remove")}</Text>
        </Pressable>
      )}
    </View>
  )
}

export default function Stock() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const width = useWindowDimensions().width
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  const low = useQuery({
    queryKey: ["products", "low"],
    queryFn: () => get<Page<Product>>(`products/?low=true&ordering=stock_level&page_size=${PAGE}`, token),
    enabled: !!token,
  })
  const total = useQuery({ queryKey: ["products", "count"], queryFn: () => get<Page<Product>>("products/?page_size=1", token), enabled: !!token })
  const list = useInfiniteQuery({
    queryKey: ["products", "all", q],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ ordering: "name", page: String(pageParam), page_size: String(PAGE) })
      if (q) params.set("q", q)
      return get<Page<Product>>(`products/?${params}`, token)
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([low.refetch(), total.refetch(), list.refetch()]))

  // The sheet keeps its last form while it slides away; `n` gives each opening a fresh one.
  type Form = { mode: "move"; p: Product; kind: Move } | { mode: "edit"; p: Product } | { mode: "new" }
  const [form, setForm] = useState<(Form & { n: number }) | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const show = (f: Form) => (setForm({ ...f, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))
  const open = (p: Product) => show({ mode: "move", p, kind: "STOCK_IN" })
  const done = () => {
    for (const key of [["products"], ["summary"]]) qc.invalidateQueries({ queryKey: key })
    closeSheet()
  }
  useEffect(() => {
    useTabBar.setState({ hidden: sheetOpen })
    return () => useTabBar.setState({ hidden: false })
  }, [sheetOpen])

  if (!token) return <Redirect href="/" />

  const rows = list.data?.pages.flatMap((pg) => pg.results) ?? []
  const lows = low.data?.results ?? []
  const closeSearch = () => (setSearching(false), setQuery(""))

  // The page fits one screen: the title and low strip stay put, and the item list scrolls inside its panel,
  // which ends 12 above the tab bar.
  const bottom = insets.bottom + 12 + tabButtonSize(width) + 12 + 12
  return (
    <View className="flex-1 bg-canvas">
      <View className="flex-1 gap-[18px] px-4" style={{ paddingTop: insets.top + 10, paddingBottom: bottom }}>
        <Rise i={0}>
          <View className="flex-row items-end justify-between gap-3 pt-1">
            <View className="shrink">
              <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
                {t("screen.stock.title")}
              </Text>
              {total.data && low.data ? (
                <Text className="mt-1 text-[17px] text-ink-muted">{t("stock.sub", { count: total.data.count, low: low.data.count })}</Text>
              ) : (
                <Skeleton width={130} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
              )}
            </View>
            <View className="flex-row gap-1.5">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={searching ? t("search.close") : t("stock.search")}
                onPress={searching ? closeSearch : () => setSearching(true)}
                className="size-12 items-center justify-center rounded-full border border-raised active:opacity-80"
              >
                {searching ? <CloseIcon size={18} /> : <SearchIcon size={18} />}
              </Pressable>
              <RoundButton size={48} bg={tokens.surface} label={t("stock.new")} onPress={() => show({ mode: "new" })}>
                <PlusIcon size={18} />
              </RoundButton>
            </View>
          </View>
        </Rise>
        {searching && <Input placeholder={t("stock.search")} value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" className="h-12" />}

        {/* Low items first, in a strip that runs off the right edge. Hidden while searching and when nothing is low. */}
        {!searching && (low.isPending || lows.length > 0) && (
          <Rise i={1}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              {low.isPending ? [0, 1, 2].map((i) => <LowSkeleton key={i} />) : lows.map((p) => <LowCard key={p.id} p={p} onPress={() => open(p)} />)}
            </ScrollView>
          </Rise>
        )}

        <Rise i={2} style={{ flex: 1 }}>
          <View className="flex-1 overflow-hidden rounded-[32px] bg-surface">
            <View className="flex-row items-baseline justify-between gap-2.5 px-5 pb-[9px] pt-5">
              <Text className="text-xl text-ink">{t("moves.allItems")}</Text>
              <View className="flex-row items-center gap-1.5">
                <View className="h-3 w-0.5 rounded-[1px]" style={{ backgroundColor: TICK }} />
                <Text className="text-xs text-ink-muted">{t("stock.col.threshold")}</Text>
              </View>
            </View>
            <FlatList
              data={rows}
              keyExtractor={(p) => `${q}|${p.id}`}
              renderItem={({ item, index }) => (
                <Animated.View
                  entering={FadeInDown.delay(index < 8 ? (index + 3) * STAGGER : 0)
                    .duration(ENTER.duration)
                    .easing(ENTER.easing)}
                >
                  <View className="px-5">
                    <ItemRow p={item} onPress={() => open(item)} />
                  </View>
                </Animated.View>
              )}
              ListEmptyComponent={
                <View className="px-5">
                  {list.isPending ? (
                    [0, 1, 2, 3, 4].map((i) => <RowSkeleton key={i} />)
                  ) : list.isError ? (
                    <Pressable onPress={() => list.refetch()} className="my-2 rounded-[20px] bg-danger-soft/15 px-5 py-3">
                      <Text className="text-sm text-red-ink">{t("error.loadRetry")}</Text>
                    </Pressable>
                  ) : (
                    <Text className="py-6 text-center text-[15px] text-ink-muted">{q ? t("stock.none") : t("stock.empty")}</Text>
                  )}
                </View>
              }
              ListFooterComponent={
                list.hasNextPage ? (
                  <View className="px-5">
                    <RowSkeleton />
                  </View>
                ) : undefined
              }
              onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
              onEndReachedThreshold={0.5}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 13 }}
              refreshControl={<RefreshControl {...pull} />}
            />
          </View>
        </Rise>
      </View>
      {/* Outside the padded page, so it covers the whole screen. */}
      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form?.mode === "move" && <MoveForm key={form.n} p={form.p} first={form.kind} token={token} onDone={done} onEdit={() => show({ mode: "edit", p: form.p })} />}
        {form?.mode === "edit" && <ItemForm key={form.n} item={form.p} token={token} onDone={done} />}
        {form?.mode === "new" && <ItemForm key={form.n} item={null} token={token} onDone={done} />}
      </Sheet>
    </View>
  )
}
