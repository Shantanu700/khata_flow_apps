import { router } from "expo-router"
import type { BottomTabBarProps } from "expo-router/js-tabs"
import { BlurView } from "expo-blur"
import { createRef, useEffect, useState, type ComponentProps, type ComponentRef, type ReactNode, type RefObject } from "react"
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native"
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { create } from "zustand"

import { BookIcon, BoxIcon, HomeIcon, ListIcon, MicIcon, UsersIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { tr, useI18n } from "@/lib/i18n"
import { signed } from "@/lib/format"
import { ENTER, MORPH, SLIDE, STAGGER } from "@/lib/motion"
import tokens from "../../tokens"

/** Blocks rise in one after another (the web's entrance: 0.6s power3.out, 40ms apart). */
export function Rise({ i, style, children }: { i: number; style?: ViewStyle; children: ReactNode }) {
  return (
    <Animated.View
      style={style}
      entering={FadeInDown.delay(i * STAGGER)
        .duration(ENTER.duration)
        .easing(ENTER.easing)}
    >
      {children}
    </Animated.View>
  )
}

export function RoundButton({ size, bg, label, onPress, children }: { size: number; bg: string; label: string; onPress?: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: size, height: size, backgroundColor: bg }} className="items-center justify-center rounded-full active:opacity-80">
      {children}
    </Pressable>
  )
}

export const Dot = ({ color }: { color: string }) => <View className="size-2 rounded-full" style={{ backgroundColor: color }} />

/** Where the floating Speak button sits, at the right end of the tab bar's row: a circle as tall as the bar, 12 from
 *  the screen's right edge. Screens that open with a speak bar grow it out of this spot. */
export const speakButton = (width: number) => {
  const size = tabButtonSize(width) + 12
  return { left: width - 12 - size, right: 12, bottom: 0, height: size }
}
export const tabButtonSize = (width: number) => (width < 380 ? 44 : 50)

/** A screen sets `hidden` while its bottom sheet is open, and the tab bar drops away under the rising sheet. */
export const useTabBar = create<{ hidden: boolean }>(() => ({ hidden: false }))

// Each tab's screen sits in a BlurTargetView (the tabs layout), so the bar can frost what scrolls under it on
// Android too; iOS and web blur whatever is behind.
const targets: Record<string, RefObject<ComponentRef<typeof View> | null>> = {}
export const blurTarget = (route: string) => (targets[route] ??= createRef<ComponentRef<typeof View>>())

/** The bottom bar: the five screens in a frosted pill, and Speak beside it as a floating lime mic. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const active = state.routes[state.index].name
  // Below 380dp the round buttons shrink so Speak keeps its word and mic.
  const b = tabButtonSize(useWindowDimensions().width)
  const hidden = useTabBar((s) => s.hidden)
  const down = useSharedValue(0)
  useEffect(() => {
    down.value = withTiming(hidden ? 1 : 0, SLIDE)
  }, [hidden, down])
  const drop = useAnimatedStyle(() => ({ opacity: 1 - down.value, transform: [{ translateY: down.value * (b + 12 + insets.bottom + 12) }] }))
  const { t } = useI18n()
  const tabs: { label: string; Icon: typeof HomeIcon; to?: string }[] = [
    { label: t("screen.dash.title"), Icon: HomeIcon, to: "home" },
    { label: t("screen.khata.title"), Icon: BookIcon, to: "khata" },
    { label: t("screen.stock.title"), Icon: BoxIcon, to: "stock" },
    { label: t("screen.staff.title"), Icon: UsersIcon, to: "staff" },
    { label: t("screen.entries.title"), Icon: ListIcon, to: "entries" },
  ]
  return (
    <Animated.View pointerEvents={hidden ? "none" : "auto"} style={[{ position: "absolute", left: 12, right: 12, bottom: insets.bottom + 12, flexDirection: "row", gap: 10 }, drop]}>
      <View className="flex-1 flex-row items-center justify-between overflow-hidden rounded-full border p-1.5" style={{ height: b + 12, borderColor: "rgba(255,255,255,0.1)" }}>
        {/* Frosted glass, as the design's blur(20px) over rgb(20 20 20 / 55%). */}
        <BlurView tint="dark" intensity={60} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget(active)} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20,20,20,0.45)" }]} />
        {tabs.map(({ label, Icon, to }) => {
          const on = to === active
          return (
            <RoundButton key={label} size={b} bg={on ? "#ffffff" : tokens.surface} label={label} onPress={to && !on ? () => navigateToTab(state.routes.find((r) => r.name === to)!.key) : undefined}>
              <Icon size={20} color={on ? "#000" : tokens.ink} />
            </RoundButton>
          )
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("screen.bolo.title")}
        onPress={() => router.push("/speak")}
        style={{ width: b + 12, height: b + 12, boxShadow: "0 8px 24px rgba(0,0,0,0.45)" }}
        className="items-center justify-center rounded-full bg-lime active:opacity-85"
      >
        <MicIcon size={22} color="#000" />
      </Pressable>
    </Animated.View>
  )
}

/** A balance as the web shows it: −₹ in red-ink when they owe, +₹ in green-ink when paid ahead, "Clear" at zero. */
export function Signed({ amount, className, ...props }: ComponentProps<typeof Text> & { amount: number }) {
  const tone = amount > 0 ? "text-red-ink" : amount < 0 ? "text-green-ink" : "text-ink"
  return (
    <Text weight="light" {...props} className={`${tone} ${className ?? ""}`}>
      {amount === 0 ? tr("khata.clear") : signed(amount)}
    </Text>
  )
}

/** The pull-down spinner shows only while a refresh the user pulled for runs. Background refetches (a filter
 *  revisited, a screen refocused) stay silent, and loading anywhere else shows skeletons. */
export function usePull(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = () => {
    setRefreshing(true)
    refresh().finally(() => setRefreshing(false))
  }
  return { refreshing, onRefresh, tintColor: tokens.lime, colors: ["#000"], progressBackgroundColor: tokens.lime }
}

/** A placeholder block that breathes on the morph curve while its content loads. */
export function Skeleton({ width, height, color = tokens.raised, radius = 999, style }: { width: ViewStyle["width"]; height: number; color?: string; radius?: number; style?: ViewStyle }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.4, MORPH), -1, true)
  }, [opacity])
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: color }, style, pulse]} />
}
