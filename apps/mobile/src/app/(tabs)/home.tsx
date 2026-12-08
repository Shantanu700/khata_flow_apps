import { useQuery } from "@tanstack/react-query"
import { Redirect, router } from "expo-router"
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"

import { ArrowIcon, BellIcon, BookIcon, CalendarIcon, WarningIcon } from "@/components/icons"
import { Logo } from "@/components/logo"
import { Dot, Rise, RoundButton, Skeleton } from "@/components/screen"
import { Text } from "@/components/text"
import { get, post, type Summary } from "@/lib/api"
import { inr, initials } from "@/lib/format"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

// Placeholder tints that read on the light (lime, paper) and dark cards.
const ON_LIGHT = "rgba(0,0,0,0.12)"
const ON_DARK = "rgba(255,255,255,0.1)"

export default function Home() {
  const insets = useSafeAreaInsets()
  const { session, set } = useSession()
  const token = session?.token ?? ""
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<Summary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  if (!session) return <Redirect href="/" />

  const s = summary.data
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
                {s ? (
                  <Text weight="light" adjustsFontSizeToFit numberOfLines={1} className="text-[52px] leading-[54px] tracking-[-1px] text-black">{inr(s.total_outstanding)}</Text>
                ) : (
                  <Skeleton width={150} height={42} radius={14} color={ON_LIGHT} style={{ marginVertical: 6 }} />
                )}
                <View>
                  <Text className="text-base leading-[21px] text-black">Total due</Text>
                  {s ? (
                    <Text className="text-base leading-[21px] text-black">from {s.owing_count} {s.owing_count === 1 ? "person" : "people"}</Text>
                  ) : (
                    <Skeleton width={96} height={14} color={ON_LIGHT} style={{ marginVertical: 3.5 }} />
                  )}
                </View>
              </View>
              <RoundButton size={64} bg="#ffffff" label="Open ledger" onPress={() => router.navigate("/khata")}>
                <ArrowIcon size={22} color="#000" />
              </RoundButton>
            </View>
          </Rise>
          <Rise i={3} style={{ zIndex: 2, marginTop: -24 }}>
            <View className="flex-row justify-between gap-3 rounded-[32px] bg-paper px-6 pb-10 pt-6">
              <View className="shrink gap-1.5">
                {s ? <Text weight="light" className="text-[40px] leading-[42px] text-black">{inr(s.week_credit)}</Text> : <Skeleton width={110} height={32} radius={12} color={ON_LIGHT} style={{ marginVertical: 5 }} />}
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
                  {s ? <Text weight="light" className="text-[40px] leading-[42px] text-ink">{inr(s.week_payment)}</Text> : <Skeleton width={110} height={32} radius={12} color={ON_DARK} style={{ marginVertical: 5 }} />}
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
            {s ? (
              <Text numberOfLines={2} className="flex-1 text-[15px] text-ink">
                {low.length ? `${low.length} items low: ${low.map((p) => p.name).join(", ")}` : "All items are above their limit."}
              </Text>
            ) : (
              <View className="flex-1">
                <Skeleton width="80%" height={12} />
              </View>
            )}
            <RoundButton size={40} bg={tokens.raised} label="Open stock">
              <ArrowIcon size={16} />
            </RoundButton>
          </View>
        </Rise>
      </ScrollView>
    </View>
  )
}
