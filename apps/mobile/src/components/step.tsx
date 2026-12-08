import { router } from "expo-router"
import type { ReactNode } from "react"
import { Pressable, ScrollView, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { BackIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { useI18n } from "@/lib/i18n"
import { KeyboardRoom, useKeyboardLift } from "@/lib/keyboard"
import { ENTER } from "@/lib/motion"

export const STEPS = 3

/** One register step: back button and progress on top, the question and its fields centred, the action at the
 *  bottom, lifted above the keyboard. */
export function Step({ step, title, sub, children, action }: { step: number; title: string; sub: string; children: ReactNode; action: ReactNode }) {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardLift()
  return (
    <View className="flex-1 bg-canvas">
      <KeyboardRoom {...keyboard}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
          <View className="flex-row items-center gap-4">
            <Pressable accessibilityRole="button" accessibilityLabel={t("nav.back")} onPress={() => router.back()} className="size-[52px] items-center justify-center rounded-full bg-raised active:opacity-80">
              <BackIcon size={20} />
            </Pressable>
            <View accessibilityLabel={t("auth.step", { step, count: STEPS })} className="flex-1 flex-row gap-1.5">
              {Array.from({ length: STEPS }, (_, i) => (
                <View key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-lime" : "bg-raised"}`} />
              ))}
            </View>
            <Text className="text-[15px] text-ink-muted">
              {step}/{STEPS}
            </Text>
          </View>

          <View className="grow justify-center gap-8 py-8">
            <Animated.View entering={FadeInDown.duration(ENTER.duration).easing(ENTER.easing)}>
              <View className="gap-2">
                <Text weight="light" className="text-[32px] leading-[38px] tracking-[-0.32px] text-ink">
                  {title}
                </Text>
                <Text className="text-base text-ink-muted">{sub}</Text>
              </View>
            </Animated.View>
            <View className="gap-5">{children}</View>
          </View>

          {action}
        </ScrollView>
      </KeyboardRoom>
    </View>
  )
}
