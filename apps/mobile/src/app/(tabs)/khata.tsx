import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { Redirect, router } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { FlatList, Pressable, RefreshControl, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { CustomerForm } from "@/components/customer-form"
import { Input } from "@/components/form"
import { CloseIcon, PencilIcon, PlusIcon, SearchIcon } from "@/components/icons"
import { Notch } from "@/components/notch"
import { Face, photoSrc } from "@/components/photo"
import { Rise, RoundButton, Signed, Skeleton, usePull, useTabBar } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { get, type Page, type Party, type Summary, type WithPhoto } from "@/lib/api"
import { inr, lastLabel } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useI18n } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

type Customer = Party & WithPhoto

const SHOW = [
  { value: "all", label: "khata.show.all" },
  { value: "owing", label: "khata.show.owing" },
  { value: "clear", label: "khata.show.clear" },
] as const
type Show = (typeof SHOW)[number]["value"]

const PAGE = 20
// The web app's heat scale: the more someone owes against the biggest debtor, the more dots fill.
const HEAT = [tokens["heat-5"], tokens["heat-4"], tokens["heat-3"], tokens["heat-2"], tokens["heat-1"]]

/** A customer: the card opens their ledger (name beside the initials, balance and heat below); the pencil in the
 *  corner notch edits them. Two sibling buttons, not one inside the other. */
function CustomerCard({ c, max, token, onPress, onEdit }: { c: Customer; max: number; token: string; onPress?: () => void; onEdit: () => void }) {
  const { t } = useI18n()
  const bal = c.balance ?? 0
  const level = bal <= 0 ? 0 : Math.max(1, Math.round((bal / Math.max(max, 1)) * 5))
  return (
    <View className="rounded-[32px] bg-card">
      <Pressable accessibilityRole="button" accessibilityLabel={t("khata.openLedger", { name: c.name })} onPress={onPress} className="gap-4 rounded-[32px] p-4 active:opacity-90">
        <View className="flex-row items-center gap-3 pr-8">
          <Face name={c.name} src={photoSrc(`parties/${c.id}`, c.photo_key)} size={44} token={token} />
          <View className="shrink">
            <Text numberOfLines={1} className="text-xl leading-6 text-ink">
              {c.name}
            </Text>
            <Text className="text-sm text-ink-muted">{lastLabel(c.last_entry_on)}</Text>
          </View>
        </View>
        <View className="flex-row items-end justify-between gap-3">
          <Signed amount={bal} numberOfLines={1} adjustsFontSizeToFit className="shrink text-3xl leading-[34px]" />
          <View accessible accessibilityLabel={t("dash.heat", { count: level })} className="mb-1.5 flex-row gap-1 rounded-full bg-canvas p-1">
            {HEAT.map((color, i) => (
              <View key={i} className="size-2.5 rounded-full" style={{ backgroundColor: i < level ? color : tokens.raised }} />
            ))}
          </View>
        </View>
      </Pressable>
      <Notch corner="tr" r={22} gap={6}>
        <RoundButton size={40} bg={tokens.surface} label={t("form.edit", { name: c.name })} onPress={onEdit}>
          <PencilIcon size={16} />
        </RoundButton>
      </Notch>
    </View>
  )
}

/** A customer card's outline while the list loads: the same blocks, notch and height, so nothing jumps. */
function CardSkeleton() {
  return (
    <View className="gap-4 rounded-[32px] bg-card p-4">
      <View className="flex-row items-center gap-3">
        <Skeleton width={44} height={44} />
        <View className="gap-2.5">
          <Skeleton width={120} height={16} />
          <Skeleton width={140} height={11} />
        </View>
      </View>
      <Notch corner="tr" r={22} gap={6}>
        <View className="size-10 rounded-full bg-card" />
      </Notch>
      <View className="h-[34px] flex-row items-end justify-between">
        <Skeleton width={96} height={26} radius={12} style={{ marginBottom: 4 }} />
        <Skeleton width={68} height={18} style={{ marginBottom: 6 }} />
      </View>
    </View>
  )
}

export default function Khata() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const token = useSession((s) => s.session?.token) ?? ""
  const [show, setShow] = useState<Show>("all")
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<Summary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  const list = useInfiniteQuery({
    queryKey: ["customers", show, q],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ kind: "CUSTOMER", ordering: "-balance", page: String(pageParam), page_size: String(PAGE) })
      if (show !== "all") params.set("balance", show)
      if (q) params.set("q", q)
      return get<Page<Customer>>(`parties/?${params}`, token)
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([list.refetch(), summary.refetch()]))
  const qc = useQueryClient()
  // The sheet keeps its form while it slides away; `n` gives each opening a fresh one.
  const [form, setForm] = useState<{ c: Customer | null; n: number } | null>(null)
  const open = (c: Customer | null) => (setForm({ c, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  useEffect(() => {
    useTabBar.setState({ hidden: sheetOpen })
    return () => useTabBar.setState({ hidden: false })
  }, [sheetOpen])
  if (!token) return <Redirect href="/" />

  const rows = list.data?.pages.flatMap((p) => p.results) ?? []
  const max = rows[0]?.balance ?? 0
  const s = summary.data
  const closeSearch = () => (setSearching(false), setQuery(""))

  const header = (
    <View className="gap-5 pb-2.5">
      <Rise i={0}>
        <View className="flex-row items-end justify-between gap-3 pt-1">
          <View className="shrink">
            <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
              {t("khata.listTitle")}
            </Text>
            {s ? (
              <Text className="mt-1 text-[17px] text-ink-muted">{t("khata.headSub", { amount: inr(s.total_outstanding), count: s.owing_count })}</Text>
            ) : (
              <Skeleton width={160} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
            )}
          </View>
          <View className="flex-row gap-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={searching ? t("search.close") : t("khata.searchLabel")}
              onPress={searching ? closeSearch : () => setSearching(true)}
              className="size-12 items-center justify-center rounded-full border border-raised active:opacity-80"
            >
              {searching ? <CloseIcon size={18} /> : <SearchIcon size={18} />}
            </Pressable>
            <RoundButton size={48} bg={tokens.surface} label={t("khata.new")} onPress={() => open(null)}>
              <PlusIcon size={18} />
            </RoundButton>
          </View>
        </View>
      </Rise>
      {searching && <Input placeholder={t("khata.search")} value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" className="h-12" />}
      <Rise i={1} style={{ alignSelf: "flex-start" }}>
        <Segmented label={t("filter.label")} options={SHOW.map((o) => ({ value: o.value, label: t(o.label) }))} value={show} onChange={setShow} />
      </Rise>
    </View>
  )

  return (
    <View className="flex-1 bg-canvas">
      {/* The title, search and filters stay put; only the cards scroll. */}
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 16 }}>{header}</View>
      <FlatList
        data={rows}
        // A new filter or search makes new keys, so its cards rise in afresh.
        keyExtractor={(c) => `${show}|${q}|${c.id}`}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        renderItem={({ item, index }) => (
          <Animated.View
            entering={FadeInDown.delay(index < 8 ? (index + 2) * STAGGER : 0)
              .duration(ENTER.duration)
              .easing(ENTER.easing)}
          >
            <CustomerCard c={item} max={max} token={token} onPress={() => router.push({ pathname: "/customer/[id]", params: { id: item.id } })} onEdit={() => open(item)} />
          </Animated.View>
        )}
        ListEmptyComponent={
          list.isPending ? (
            <View className="gap-2.5">
              {[0, 1, 2].map((i) => (
                <CardSkeleton key={i} />
              ))}
            </View>
          ) : list.isError ? (
            <Pressable onPress={() => list.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
              <Text className="text-sm text-red-ink">{t("error.loadRetry")}</Text>
            </Pressable>
          ) : (
            <Text className="mt-10 text-center text-[15px] text-ink-muted">{q || show !== "all" ? t("khata.noneFound") : t("khata.noneYet")}</Text>
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <View className="mt-2.5">
              <CardSkeleton />
            </View>
          ) : undefined
        }
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 2, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
        refreshControl={<RefreshControl {...pull} />}
      />
      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form && (
          <CustomerForm
            key={form.n}
            c={form.c}
            token={token}
            // A new customer opens straight into their account; an edit or removal stays on the list.
            onDone={(id) => {
              for (const key of [["customers"], ["summary"], ["party"]]) qc.invalidateQueries({ queryKey: key })
              closeSheet()
              if (id && !form.c) router.push({ pathname: "/customer/[id]", params: { id } })
            }}
          />
        )}
      </Sheet>
    </View>
  )
}
