import type { BottomTabBarProps } from "expo-router/js-tabs"
import { useEffect, useState, type ComponentProps, type ReactNode } from "react"
import { Pressable, useWindowDimensions, View, type ViewStyle } from "react-native"
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { create } from "zustand"

import { BookIcon, BoxIcon, HomeIcon, ListIcon, MicIcon, UsersIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { signed } from "@/lib/format"
import { ENTER, MORPH, SLIDE, STAGGER } from "@/lib/motion"
import tokens from "../../tokens"

/** Blocks rise in one after another (the web's entrance: 0.6s power3.out, 40ms apart). */
export function Rise({ i, style, children }: { i: number; style?: ViewStyle; children: ReactNode }) {
  return (
    <Animated.View style={style} entering={FadeInDown.delay(i * STAGGER).duration(ENTER.duration).easing(ENTER.easing)}>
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

/** Where the tab bar's Speak button sits, from the bar's own layout below: 12 from the screen edges, a 1px border and
 *  6 padding, then five round buttons 4 apart. Screens that open with a speak bar grow it out of this spot. */
export const speakButton = (b: number) => ({ left: 12 + 7 + 5 * (b + 4), right: 12 + 7, bottom: 6, height: b })
export const tabButtonSize = (width: number) => (width < 380 ? 44 : 50)

/** A screen sets `hidden` while its bottom sheet is open, and the tab bar drops away under the rising sheet. */
export const useTabBar = create<{ hidden: boolean }>(() => ({ hidden: false }))

/** The bottom bar: the five screens, then Speak. Stock, Staff, Entries and Speak light up as they're built. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const active = state.routes[state.index].name
  // Below 380dp the round buttons shrink so Speak keeps its word and mic.
  const b = tabButtonSize(useWindowDimensions().width)
  const hidden = useTabBar((t) => t.hidden)
  const down = useSharedValue(0)
  useEffect(() => {
    down.value = withTiming(hidden ? 1 : 0, SLIDE)
  }, [hidden, down])
  const drop = useAnimatedStyle(() => ({ opacity: 1 - down.value, transform: [{ translateY: down.value * (b + 12 + insets.bottom + 12) }] }))
  const tabs: { label: string; Icon: typeof HomeIcon; to?: string }[] = [
    { label: "Home", Icon: HomeIcon, to: "home" },
    { label: "Ledger", Icon: BookIcon, to: "khata" },
    { label: "Stock", Icon: BoxIcon, to: "stock" },
    { label: "Staff", Icon: UsersIcon, to: "staff" },
    { label: "Entries", Icon: ListIcon },
  ]
  return (
    <Animated.View pointerEvents={hidden ? "none" : "auto"} style={[{ position: "absolute", left: 12, right: 12, bottom: insets.bottom + 12 }, drop]}>
    <View
      className="flex-row items-center gap-1 rounded-full border p-1.5"
      style={{ height: b + 12, backgroundColor: "rgba(20,20,20,0.94)", borderColor: "rgba(255,255,255,0.1)" }}
    >
      {tabs.map(({ label, Icon, to }) => {
        const on = to === active
        return (
          <RoundButton key={label} size={b} bg={on ? "#ffffff" : tokens.surface} label={label} onPress={to && !on ? () => navigateToTab(state.routes.find((r) => r.name === to)!.key) : undefined}>
            <Icon size={20} color={on ? "#000" : tokens.ink} />
          </RoundButton>
        )
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="Speak" style={{ height: b }} className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full bg-lime active:opacity-85">
        <Text weight="medium" className="text-base text-black">Speak</Text>
        <MicIcon size={18} color="#000" />
      </Pressable>
    </View>
    </Animated.View>
  )
}

/** A balance as the web shows it: −₹ in red-ink when they owe, +₹ in green-ink when paid ahead, "Clear" at zero. */
export function Signed({ amount, className, ...props }: ComponentProps<typeof Text> & { amount: number }) {
  const tone = amount > 0 ? "text-red-ink" : amount < 0 ? "text-green-ink" : "text-ink"
  return (
    <Text weight="light" {...props} className={`${tone} ${className ?? ""}`}>
      {amount === 0 ? "Clear" : signed(amount)}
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
