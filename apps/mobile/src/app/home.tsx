import { useQuery } from "@tanstack/react-query"
import { Redirect, router } from "expo-router"
import type { ReactNode } from "react"
import { Alert, Pressable, RefreshControl, ScrollView, useWindowDimensions, View, type ViewStyle } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"

import { ArrowIcon, BellIcon, BookIcon, BoxIcon, CalendarIcon, HomeIcon, ListIcon, MicIcon, UsersIcon, WarningIcon } from "@/components/icons"
import { Logo } from "@/components/logo"
import { Text } from "@/components/text"
import { get, post, type Summary } from "@/lib/api"
import { inr, initials } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

/** Blocks rise in one after another (the web's entrance: 0.6s power3.out, 40ms apart). */
function Rise({ i, style, children }: { i: number; style?: ViewStyle; children: ReactNode }) {
  return (
    <Animated.View style={style} entering={FadeInDown.delay(i * STAGGER).duration(ENTER.duration).easing(ENTER.easing)}>
      {children}
    </Animated.View>
  )
}

function RoundButton({ size, bg, label, onPress, children }: { size: number; bg: string; label: string; onPress?: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: size, height: size, backgroundColor: bg }} className="items-center justify-center rounded-full active:opacity-80">
      {children}
    </Pressable>
  )
}

const Dot = ({ color }: { color: string }) => <View className="size-2 rounded-full" style={{ backgroundColor: color }} />

/** The bottom bar: the five screens, then Speak. Only Home exists so far; the rest light up as they're built. */
function TabBar() {
  const insets = useSafeAreaInsets()
  // Below 380dp the round buttons shrink so Speak keeps its word and mic.
  const b = useWindowDimensions().width < 380 ? 44 : 50
  const tabs = [
    { label: "Ledger", Icon: BookIcon },
    { label: "Stock", Icon: BoxIcon },
    { label: "Staff", Icon: UsersIcon },
    { label: "Entries", Icon: ListIcon },
  ]
  return (
    <View
      className="absolute left-3 right-3 flex-row items-center gap-1 rounded-full border p-1.5"
      style={{ bottom: insets.bottom + 12, height: b + 12, backgroundColor: "rgba(20,20,20,0.94)", borderColor: "rgba(255,255,255,0.1)" }}
    >
      <RoundButton size={b} bg="#ffffff" label="Home">
        <HomeIcon size={20} color="#000" />
      </RoundButton>
      {tabs.map(({ label, Icon }) => (
        <RoundButton key={label} size={b} bg={tokens.surface} label={label}>
          <Icon size={20} />
        </RoundButton>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel="Speak" style={{ height: b }} className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full bg-lime active:opacity-85">
        <Text weight="medium" className="text-base text-black">Speak</Text>
        <MicIcon size={18} color="#000" />
      </Pressable>
    </View>
  )
}

export default function Home() {
  const insets = useSafeAreaInsets()
  const { session, set } = useSession()
  const token = session?.token ?? ""
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<Summary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  if (!session) return <Redirect href="/" />

  const s = summary.data
  const money = (n: number | undefined) => (n === undefined ? "₹…" : inr(n))
  const low = s?.low_stock ?? []
  const firstName = session.shop.name.trim().split(/\s+/)[0]

  const signOut = () =>
    Alert.alert("Sign out?", `You'll need your password to open ${session.shop.name} again.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: () => {
          post("auth/logout/", {}, token).catch(() => {})
          set(null)
          router.replace("/")
        },
      },
    ])

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 100, paddingHorizontal: 16, gap: 22 }}
        refreshControl={<RefreshControl refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()} tintColor={tokens.lime} colors={["#000"]} progressBackgroundColor={tokens.lime} />}
      >
        <Rise i={0}>
          <View className="flex-row items-center justify-between">
            <Logo />
            <View className="flex-row items-center gap-2">
              <RoundButton size={52} bg={tokens.surface} label={low.length ? `${low.length} items low` : "No alerts"}>
                <BellIcon size={20} />
                {low.length > 0 && <View className="absolute right-1 top-1 size-2.5 rounded-full border-2 border-canvas bg-red" />}
              </RoundButton>
              <RoundButton size={52} bg={tokens.paper} label="Sign out" onPress={signOut}>
                <Text weight="semibold" className="text-[15px] text-black">{initials(session.shop.name)}</Text>
              </RoundButton>
            </View>
          </View>
        </Rise>

        <Rise i={1}>
          <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">Hello, {firstName} ji</Text>
          <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink-muted">Today's account</Text>
        </Rise>

        {summary.isError && (
          <Pressable onPress={() => summary.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
            <Text className="text-sm text-red-ink">Couldn't load. Tap to retry.</Text>
          </Pressable>
        )}

        {/* Three cards stacked like a fanned deck, each tucked 24px under the one above. */}
        <View>
          <Rise i={2} style={{ zIndex: 3 }}>
            <View className="flex-row justify-between gap-3 rounded-[32px] bg-lime px-6 pb-10 pt-[22px]">
              <View className="shrink gap-1.5">
                <Text weight="light" adjustsFontSizeToFit numberOfLines={1} className="text-[52px] leading-[54px] tracking-[-1px] text-black">{money(s?.total_outstanding)}</Text>
                <Text className="text-base leading-[21px] text-black">Total due{"\n"}from {s ? `${s.owing_count} ${s.owing_count === 1 ? "person" : "people"}` : "…"}</Text>
              </View>
              <RoundButton size={64} bg="#ffffff" label="Open ledger">
                <ArrowIcon size={22} color="#000" />
              </RoundButton>
            </View>
          </Rise>
          <Rise i={3} style={{ zIndex: 2, marginTop: -24 }}>
            <View className="flex-row justify-between gap-3 rounded-[32px] bg-paper px-6 pb-10 pt-6">
              <View className="shrink gap-1.5">
                <Text weight="light" className="text-[40px] leading-[42px] text-black">{money(s?.week_credit)}</Text>
                <View className="flex-row items-center gap-2">
                  <Dot color={tokens["chart-udhaar"]} />
                  <Text className="text-[15px] text-black">Credit · 7 days</Text>
                </View>
              </View>
              <RoundButton size={56} bg="#ffffff" label="Credit given">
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
                  <Text weight="light" className="text-[40px] leading-[42px] text-ink">{money(s?.week_payment)}</Text>
                  <View className="flex-row items-center gap-2">
                    <Dot color={tokens["chart-vasooli"]} />
                    <Text className="text-[15px] text-ink-muted">Received · 7 days</Text>
                  </View>
                </View>
                <RoundButton size={56} bg={tokens.raised} label="Money received">
                  <CalendarIcon size={20} />
                </RoundButton>
              </View>
            </View>
          </Rise>
        </View>

        <Rise i={5}>
          <View className="flex-row items-center gap-2.5 rounded-full bg-surface py-2 pl-[18px] pr-2">
            <WarningIcon size={18} color={low.length ? tokens.red : tokens["ink-muted"]} />
            <Text numberOfLines={2} className="flex-1 text-[15px] text-ink">
              {!s ? "Checking stock…" : low.length ? `${low.length} items low: ${low.map((p) => p.name).join(", ")}` : "All items are above their limit."}
            </Text>
            <RoundButton size={40} bg={tokens.raised} label="Open stock">
              <ArrowIcon size={16} />
            </RoundButton>
          </View>
        </Rise>
      </ScrollView>
      <TabBar />
    </View>
  )
}
