import { useQuery } from "@tanstack/react-query"
import { useCallback, useState, type ReactNode } from "react"
import { Redirect, router } from "expo-router"
import { Pressable, RefreshControl, ScrollView, View } from "react-native"
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"

import { ActivityChart, type DayRow } from "@/components/activity-chart"
import { ArrowIcon, BellIcon, BookIcon, CalendarIcon, WarningIcon } from "@/components/icons"
import { Logo } from "@/components/logo"
import { Face, shopPhoto } from "@/components/photo"
import { Dot, Rise, RoundButton, Skeleton, usePull } from "@/components/screen"
import { SearchBar, SearchView } from "@/components/search"
import { Text } from "@/components/text"
import { get, type AnyEntry, type Page, type Party, type Summary } from "@/lib/api"
import { KIND, amountOf } from "@/lib/entry"
import { dayLabel, inr, initials, lastLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { useInbox } from "@/lib/push"
import { SLIDE } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

// Placeholder tints that read on the light (lime, paper) and dark cards.
const ON_LIGHT = "rgba(0,0,0,0.12)"
const ON_DARK = "rgba(255,255,255,0.1)"
// The pinned header: the logo row (52 + 12 under it) slides away on scroll down, the search bar (56) stays.
const HIDE = 64
const HEADER = HIDE + 56 + 12

const HEAT = [tokens["heat-5"], tokens["heat-4"], tokens["heat-3"], tokens["heat-2"], tokens["heat-1"]]

/** The summary's parts beyond the top cards (the full shape: apps/web/lib/client/types.gen.ts). */
type HomeSummary = Summary & {
  customer_count: number
  dues_by_age: { max_days: number | null; count: number; amount: number }[]
  daily: DayRow[]
  recent: AnyEntry[]
}

/** A card's title and the line under it. */
function Title({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <View className="shrink">
        <Text className="text-xl text-ink">{title}</Text>
        {sub && <Text className="text-[15px] leading-[21px] text-ink-muted">{sub}</Text>}
      </View>
      {children}
    </View>
  )
}

/** What is owed, by how long each account has been quiet (the web's pipeline bars, laid flat to fit a phone); older
 *  dues get the stronger colour. */
function DueBars({ ages }: { ages: HomeSummary["dues_by_age"] | undefined }) {
  const { t } = useI18n()
  const most = Math.max(...(ages ?? []).map((a) => a.amount), 1)
  return (
    <View className="gap-4 rounded-[32px] bg-surface p-5">
      <Title title={t("dash.ageTitle")} sub={t("dash.ageSub")} />
      {!ages ? (
        <Skeleton width="100%" height={160} radius={22} />
      ) : !ages.length ? (
        <Text className="text-[15px] leading-[21px] text-ink-muted">{t("dash.topNone")}</Text>
      ) : (
        <View className="gap-4">
          {ages.map((a, i) => (
            <View key={a.max_days ?? "old"} className={`gap-2 ${a.amount ? "" : "opacity-50"}`}>
              <View className="flex-row items-center gap-2">
                <View className="size-2 rounded-full" style={{ backgroundColor: tokens["chart-udhaar"], opacity: 0.4 + i * 0.2 }} />
                <Text className="text-[15px] text-ink">{t(`dash.age.${a.max_days ?? "old"}`)}</Text>
                <Text className="flex-1 text-[13px] text-ink-muted">{t("dash.agePeople", { count: a.count })}</Text>
                <Text weight="light" className="text-xl text-ink">
                  {inr(a.amount)}
                </Text>
              </View>
              <View className="h-2.5 overflow-hidden rounded-full bg-raised">
                <View className="h-full rounded-full" style={{ width: `${(a.amount / most) * 100}%`, backgroundColor: tokens["chart-udhaar"], opacity: 0.4 + i * 0.2 }} />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/** The last few entries, spoken or typed, and a way to all of them. */
function Recent({ rows }: { rows: AnyEntry[] | undefined }) {
  const { t } = useI18n()
  return (
    <View className="gap-1 rounded-[32px] bg-deep p-5">
      <View className="mb-2">
        <Title title={t("dash.recentTitle")} sub={t("dash.recentSub")}>
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/entries")} hitSlop={10} className="active:opacity-70">
            <Text className="text-[13px] text-lime">{t("dash.seeAll")}</Text>
          </Pressable>
        </Title>
      </View>
      {!rows
        ? [0, 1, 2].map((i) => (
            <View key={i} className="flex-row items-center gap-3 border-t border-surface py-3">
              <View className="flex-1 gap-2">
                <Skeleton width={110} height={13} />
                <Skeleton width={90} height={10} />
              </View>
              <Skeleton width={50} height={13} />
            </View>
          ))
        : rows.map((e) => {
            const faded = e.is_reversed || e.kind === "REVERSAL"
            return (
              <View key={e.id} className={`flex-row items-center gap-3 border-t border-surface py-2.5 ${faded ? "opacity-50" : ""}`}>
                <Dot color={KIND[e.kind].dot} />
                <View className="flex-1">
                  <Text numberOfLines={1} className={`text-[15px] text-ink ${e.is_reversed ? "line-through" : ""}`}>
                    {e.party_name || e.product_name || KIND[e.kind].label}
                  </Text>
                  <Text className="text-xs text-ink-muted">{`${KIND[e.kind].label} · ${dayLabel(e.occurred_on)}`}</Text>
                </View>
                <Text weight="light" className={`text-base text-ink ${e.is_reversed ? "line-through" : ""}`}>
                  {amountOf(e)}
                </Text>
              </View>
            )
          })}
      {rows && !rows.length && <Text className="border-t border-surface py-4 text-[15px] leading-[21px] text-ink-muted">{t("dash.recentNone")}</Text>}
    </View>
  )
}

/** The customers who owe most, as swipeable cards with the web's five heat dots. */
function TopDebtors({ rows, total }: { rows: Party[] | undefined; total: number | undefined }) {
  const { t } = useI18n()
  const most = Math.max(...(rows ?? []).map((d) => d.balance ?? 0), 1)
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-baseline gap-x-3 gap-y-1">
        <Text className="text-2xl text-ink">{t("dash.topTitle")}</Text>
        {rows && <Text className="text-sm text-ink-muted">{t("dash.topCount", { count: rows.length })}</Text>}
        {total !== undefined && (
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/khata")} hitSlop={8} className="active:opacity-70">
            <Text className="text-sm text-ink underline">{t("dash.allCustomers", { count: total })}</Text>
          </Pressable>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
        {!rows ? (
          [0, 1].map((i) => <View key={i} className="h-[190px] w-[240px] rounded-[32px] bg-surface" />)
        ) : !rows.length ? (
          <Text className="rounded-[32px] bg-surface p-5 text-[15px] leading-[21px] text-ink-muted">{t("dash.topNone")}</Text>
        ) : (
          rows.map((d) => {
            const bal = d.balance ?? 0
            const level = bal <= 0 ? 0 : Math.max(1, Math.round((bal / most) * 5))
            return (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={t("khata.openLedger", { name: d.name })}
                onPress={() => router.push({ pathname: "/customer/[id]", params: { id: d.id } })}
                className="h-[190px] w-[240px] justify-between rounded-[32px] bg-surface p-5 active:opacity-90"
              >
                <View className="size-11 items-center justify-center rounded-full bg-raised">
                  <Text weight="semibold" className="text-sm text-ink">
                    {initials(d.name)}
                  </Text>
                </View>
                <View>
                  <Text numberOfLines={1} className="text-[22px] leading-7 text-ink">
                    {d.name}
                  </Text>
                  <Text className="text-[13px] text-ink-muted">{lastLabel(d.last_entry_on)}</Text>
                </View>
                <View className="flex-row items-end justify-between">
                  <Text weight="light" numberOfLines={1} className="shrink text-2xl text-ink">
                    {inr(bal)}
                  </Text>
                  <View accessible accessibilityLabel={t("dash.heat", { count: level })} className="mb-1.5 flex-row gap-[3px]">
                    {HEAT.map((color, i) => (
                      <View key={i} className="size-[9px] rounded-full" style={{ backgroundColor: i < level ? color : tokens.raised }} />
                    ))}
                  </View>
                </View>
              </Pressable>
            )
          })
        )}
      </ScrollView>
    </View>
  )
}

export default function Home() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const session = useSession((x) => x.session)
  const token = session?.token ?? ""
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<HomeSummary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  const top = useQuery({
    queryKey: ["customers", "top"],
    queryFn: () => get<Page<Party>>("parties/?kind=CUSTOMER&balance=owing&ordering=-balance&page=1&page_size=5", token),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([summary.refetch(), top.refetch()]))
  const [searching, setSearching] = useState(false)
  const closeSearch = useCallback(() => setSearching(false), [])

  // How far the logo row has slid up: follows each scroll step, back to 0 at the top, and settles fully shown or
  // fully hidden once the finger lifts.
  const shift = useSharedValue(0)
  const lastY = useSharedValue(0)
  const settle = () => {
    "worklet"
    shift.value = withTiming(shift.value > HIDE / 2 && lastY.value > HIDE ? HIDE : 0, SLIDE)
  }
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y
      shift.value = y <= 0 ? 0 : Math.min(HIDE, Math.max(0, shift.value + y - lastY.value))
      lastY.value = y
    },
    onEndDrag: settle,
    onMomentumEnd: settle,
  })
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: -shift.value }] }))
  const fade = useAnimatedStyle(() => ({ opacity: 1 - shift.value / HIDE }))
  if (!session) return <Redirect href="/" />

  const s = summary.data
  const low = s?.low_stock ?? []
  const firstName = session.shop.name.trim().split(/\s+/)[0]

  return (
    <View className="flex-1 bg-canvas">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: insets.top + 10 + HEADER + 10, paddingBottom: insets.bottom + 100, paddingHorizontal: 16, gap: 22 }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={insets.top + 10 + HEADER} />}
      >
        <Rise i={1}>
          <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
            {t("dash.hello", { name: firstName })}
          </Text>
          <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink-muted">
            {t("screen.dash.sub")}
          </Text>
        </Rise>

        {summary.isError && (
          <Pressable onPress={() => summary.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
            <Text className="text-sm text-red-ink">{t("error.loadRetry")}</Text>
          </Pressable>
        )}

        {/* Three cards stacked like a fanned deck, each tucked 24px under the one above. */}
        <View>
          <Rise i={2} style={{ zIndex: 3 }}>
            <View className="flex-row justify-between gap-3 rounded-[32px] bg-lime px-6 pb-10 pt-[22px]">
              <View className="shrink gap-1.5">
                {s ? (
                  <Text weight="light" adjustsFontSizeToFit numberOfLines={1} className="text-[52px] leading-[54px] tracking-[-1px] text-black">
                    {inr(s.total_outstanding)}
                  </Text>
                ) : (
                  <Skeleton width={150} height={42} radius={14} color={ON_LIGHT} style={{ marginVertical: 6 }} />
                )}
                <View>
                  <Text className="text-base leading-[21px] text-black">{t("khata.total")}</Text>
                  {s ? <Text className="text-base leading-[21px] text-black">{t("dash.fromPeople", { count: s.owing_count })}</Text> : <Skeleton width={96} height={14} color={ON_LIGHT} style={{ marginVertical: 3.5 }} />}
                </View>
              </View>
              <RoundButton size={64} bg="#ffffff" label={t("dash.openKhata")} onPress={() => router.navigate("/khata")}>
                <ArrowIcon size={22} color="#000" />
              </RoundButton>
            </View>
          </Rise>
          <Rise i={3} style={{ zIndex: 2, marginTop: -24 }}>
            <View className="flex-row justify-between gap-3 rounded-[32px] bg-paper px-6 pb-10 pt-6">
              <View className="shrink gap-1.5">
                {s ? (
                  <Text weight="light" className="text-[40px] leading-[42px] text-black">
                    {inr(s.week_credit)}
                  </Text>
                ) : (
                  <Skeleton width={110} height={32} radius={12} color={ON_LIGHT} style={{ marginVertical: 5 }} />
                )}
                <View className="flex-row items-center gap-2">
                  <Dot color={tokens["chart-udhaar"]} />
                  <Text className="text-[15px] text-black">{t("dash.weekCredit")}</Text>
                </View>
              </View>
              <RoundButton size={56} bg="#ffffff" label={t("chart.credit")} onPress={() => router.navigate({ pathname: "/entries", params: { kind: "c" } })}>
                <BookIcon size={20} color="#000" />
              </RoundButton>
            </View>
          </Rise>
          <Rise i={4} style={{ zIndex: 1, marginTop: -24 }}>
            <View className="overflow-hidden rounded-[32px]">
              <Svg style={{ position: "absolute", width: "100%", height: "100%" }}>
                <Defs>
                  <LinearGradient id="card" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={tokens.raised} />
                    <Stop offset="1" stopColor={tokens.surface} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#card)" />
              </Svg>
              <View className="flex-row justify-between gap-3 px-6 pb-6 pt-[26px]">
                <View className="shrink gap-1.5">
                  {s ? (
                    <Text weight="light" className="text-[40px] leading-[42px] text-ink">
                      {inr(s.week_payment)}
                    </Text>
                  ) : (
                    <Skeleton width={110} height={32} radius={12} color={ON_DARK} style={{ marginVertical: 5 }} />
                  )}
                  <View className="flex-row items-center gap-2">
                    <Dot color={tokens["chart-vasooli"]} />
                    <Text className="text-[15px] text-ink-muted">{t("dash.weekPayment")}</Text>
                  </View>
                </View>
                <RoundButton size={56} bg={tokens.raised} label={t("chart.payment")} onPress={() => router.navigate({ pathname: "/entries", params: { kind: "p" } })}>
                  <CalendarIcon size={20} />
                </RoundButton>
              </View>
            </View>
          </Rise>
        </View>

        <Rise i={5}>
          <View className="flex-row items-center gap-2.5 rounded-full bg-surface py-2 pl-[18px] pr-2">
            <WarningIcon size={18} color={low.length ? tokens.red : tokens["ink-muted"]} />
            {s ? (
              <Text numberOfLines={2} className="flex-1 text-[15px] text-ink">
                {low.length ? `${t("header.lowStock", { count: low.length })}: ${low.map((p) => p.name).join(", ")}` : t("dash.lowNone")}
              </Text>
            ) : (
              <View className="flex-1">
                <Skeleton width="80%" height={12} />
              </View>
            )}
            <RoundButton size={40} bg={tokens.raised} label={t("dash.openStock")} onPress={() => router.navigate("/stock")}>
              <ArrowIcon size={16} />
            </RoundButton>
          </View>
        </Rise>

        <Rise i={6}>
          <ActivityChart days={s?.daily} />
        </Rise>
        <Rise i={7}>
          <DueBars ages={s?.dues_by_age} />
        </Rise>
        <Rise i={8}>
          <Recent rows={s?.recent} />
        </Rise>
        <Rise i={9}>
          <TopDebtors rows={top.data?.results} total={s?.customer_count} />
        </Rise>
      </Animated.ScrollView>
      {/* Pinned over the cards; the strip above it hides the logo row as it slides up under the clock. */}
      <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, paddingTop: insets.top + 10, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: tokens.canvas }, slide]}>
        <Rise i={0}>
          <Animated.View style={[{ height: 52, marginBottom: 12 }, fade]} className="flex-row items-center justify-between">
            <Logo />
            <View className="flex-row items-center gap-2">
              <Bell />
              <RoundButton size={52} bg={tokens.paper} label={t("nav.profile")} onPress={() => router.push("/profile")}>
                {shopPhoto(session) ? (
                  <Face name={session.shop.name} src={shopPhoto(session)} size={52} token={session.token} bg={tokens.paper} />
                ) : (
                  <Text weight="semibold" className="text-[15px] text-black">
                    {initials(session.shop.name)}
                  </Text>
                )}
              </RoundButton>
            </View>
          </Animated.View>
          <SearchBar onOpen={() => setSearching(true)} />
        </Rise>
      </Animated.View>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 10, backgroundColor: tokens.canvas }} />
      <SearchView open={searching} onClose={closeSearch} />
    </View>
  )
}

/** The inbox button; its lime badge counts unread notifications and updates as pushes arrive. */
function Bell() {
  const { t } = useI18n()
  const unread = useInbox().data?.pages[0]?.unread ?? 0
  return (
    <View>
      <RoundButton size={52} bg={tokens.surface} label={t("notify.title")} onPress={() => router.push("/notifications")}>
        <BellIcon size={22} />
      </RoundButton>
      {unread > 0 && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, borderWidth: 2, borderColor: tokens.canvas }}
          className="items-center justify-center bg-lime"
        >
          <Text weight="semibold" className="text-[11px] leading-[13px] text-black">
            {unread > 99 ? "99+" : unread}
          </Text>
        </View>
      )}
    </View>
  )
}
