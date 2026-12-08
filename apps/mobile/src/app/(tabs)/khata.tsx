import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Redirect } from "expo-router"
import { useEffect, useState } from "react"
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Input } from "@/components/form"
import { ArrowIcon, CloseIcon, PlusIcon, SearchIcon } from "@/components/icons"
import { Notch } from "@/components/notch"
import { Rise, RoundButton, Skeleton } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Text } from "@/components/text"
import { get, type Page, type Party, type Summary } from "@/lib/api"
import { initials, inr, lastLabel } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

const SHOW = [
  { value: "all", label: "All" },
  { value: "owing", label: "Owing" },
  { value: "clear", label: "Clear" },
] as const
type Show = (typeof SHOW)[number]["value"]

const PAGE = 20
// The web app's heat scale: the more someone owes against the biggest debtor, the more dots fill.
const HEAT = [tokens["heat-5"], tokens["heat-4"], tokens["heat-3"], tokens["heat-2"], tokens["heat-1"]]

/** One tap target per customer: name beside the initials, balance and heat below, the arrow in the corner notch. */
function CustomerCard({ c, max, onPress }: { c: Party; max: number; onPress?: () => void }) {
  const bal = c.balance ?? 0
  const level = bal <= 0 ? 0 : Math.max(1, Math.round((bal / Math.max(max, 1)) * 5))
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${c.name}'s ledger`} onPress={onPress} className="gap-4 rounded-[32px] bg-card p-4 active:opacity-90">
      <View className="flex-row items-center gap-3 pr-8">
        <View className="size-11 items-center justify-center rounded-full bg-raised">
          <Text weight="semibold" className="text-sm text-ink">{initials(c.name)}</Text>
        </View>
        <View className="shrink">
          <Text numberOfLines={1} className="text-xl leading-6 text-ink">{c.name}</Text>
          <Text className="text-sm text-ink-muted">{lastLabel(c.last_entry_on)}</Text>
        </View>
      </View>
      <Notch corner="tr" r={22} gap={6}>
        <View className="size-10 items-center justify-center rounded-full bg-card">
          <ArrowIcon size={16} />
        </View>
      </Notch>
      <View className="flex-row items-end justify-between gap-3">
        {/* As on the web: −₹ in red when they owe the shop, +₹ in green when they've paid ahead. */}
        <Text
          weight="light"
          numberOfLines={1}
          adjustsFontSizeToFit
          className={`shrink text-3xl leading-[34px] ${bal > 0 ? "text-red-ink" : bal < 0 ? "text-green-ink" : "text-ink"}`}
        >
          {bal > 0 ? `−${inr(bal)}` : bal < 0 ? `+${inr(-bal)}` : "Clear"}
        </Text>
        <View accessible accessibilityLabel={`${level} of 5`} className="mb-1.5 flex-row gap-1 rounded-full bg-canvas p-1">
          {HEAT.map((color, i) => (
            <View key={i} className="size-2.5 rounded-full" style={{ backgroundColor: i < level ? color : tokens.raised }} />
          ))}
        </View>
      </View>
    </Pressable>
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
  const insets = useSafeAreaInsets()
  const token = useSession((s) => s.session?.token) ?? ""
  const [show, setShow] = useState<Show>("all")
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])

  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<Summary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  const list = useInfiniteQuery({
    queryKey: ["customers", show, q],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ kind: "CUSTOMER", ordering: "-balance", page: String(pageParam), page_size: String(PAGE) })
      if (show !== "all") params.set("balance", show)
      if (q) params.set("q", q)
      return get<Page<Party>>(`parties/?${params}`, token)
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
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
            <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">Customers</Text>
            {s ? (
              <Text className="mt-1 text-[17px] text-ink-muted">{`${inr(s.total_outstanding)} · ${s.owing_count} ${s.owing_count === 1 ? "person owes" : "people owe"}`}</Text>
            ) : (
              <Skeleton width={160} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
            )}
          </View>
          <View className="flex-row gap-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={searching ? "Close search" : "Search customers"}
              onPress={searching ? closeSearch : () => setSearching(true)}
              className="size-12 items-center justify-center rounded-full border border-raised active:opacity-80"
            >
              {searching ? <CloseIcon size={18} /> : <SearchIcon size={18} />}
            </Pressable>
            {/* Adds a customer once that form exists. */}
            <RoundButton size={48} bg={tokens.surface} label="New customer">
              <PlusIcon size={18} />
            </RoundButton>
          </View>
        </View>
      </Rise>
      {searching && (
        <Input placeholder="Search name or alias" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" className="h-12" />
      )}
      <Rise i={1} style={{ alignSelf: "flex-start" }}>
        <Segmented label="Customer filter" options={SHOW} value={show} onChange={setShow} />
      </Rise>
    </View>
  )

  return (
    <View className="flex-1 bg-canvas">
      <FlatList
        data={rows}
        // A new filter or search makes new keys, so its cards rise in afresh.
        keyExtractor={(c) => `${show}|${q}|${c.id}`}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(index < 8 ? (index + 2) * STAGGER : 0).duration(ENTER.duration).easing(ENTER.easing)}>
            <CustomerCard c={item} max={max} />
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
              <Text className="text-sm text-red-ink">Couldn't load. Tap to retry.</Text>
            </Pressable>
          ) : (
            <Text className="mt-10 text-center text-[15px] text-ink-muted">{q || show !== "all" ? "No customer found." : "No customers yet. Add one with +."}</Text>
          )
        }
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={tokens.lime} className="mt-4" /> : undefined}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching && !list.isFetchingNextPage}
            onRefresh={() => void Promise.all([list.refetch(), summary.refetch()])}
            tintColor={tokens.lime}
            colors={["#000"]}
            progressBackgroundColor={tokens.lime}
          />
        }
      />
    </View>
  )
}
