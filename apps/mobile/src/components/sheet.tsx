import { createContext, useEffect, useState, type ReactNode } from "react"
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, View } from "react-native"
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { scheduleOnRN } from "react-native-worklets"

import { tr } from "@/lib/i18n"
import { KeyboardRoom, useKeyboardLift } from "@/lib/keyboard"
import { MORPH, SLIDE } from "@/lib/motion"

/** True inside a sheet, whose panel is `surface`: anything drawn in `surface` there uses `raised` to stay visible. */
export const InSheet = createContext(false)

/** A panel that slides up from the bottom over a dimmed screen. Drag it down, tap outside or press back to close.
 *  Drawn inside the screen (not a Modal), so the keyboard lifts it the same way it lifts every other form. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardLift()
  // Stays drawn while it slides away.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const p = useSharedValue(0) // 0 hidden, 1 up
  const drag = useSharedValue(0)
  const height = useSharedValue(800)

  useEffect(() => {
    if (open) {
      drag.value = 0
      p.value = withTiming(1, MORPH)
      if (Platform.OS !== "android") return
      const back = BackHandler.addEventListener("hardwareBackPress", () => (onClose(), true))
      return () => back.remove()
    }
    Keyboard.dismiss()
    p.value = withTiming(0, SLIDE, (done) => done && scheduleOnRN(setShown, false))
  }, [open, onClose, p, drag])

  const pan = usePanGesture({
    activeOffsetY: 8,
    onUpdate: (e) => {
      // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are written through .value
      drag.value = Math.max(0, e.translationY)
    },
    onDeactivate: (e) => {
      if (e.translationY > 100 || e.velocityY > 800) scheduleOnRN(onClose)
      // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are written through .value
      else drag.value = withTiming(0, SLIDE)
    },
  })

  const dim = useAnimatedStyle(() => ({ opacity: p.value * 0.6 }))
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * height.value + drag.value }] }))
  if (!shown) return null
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents={open ? "auto" : "none"}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, dim]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("form.close")} onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, panel]} onLayout={(e) => (height.value = e.nativeEvent.layout.height)}>
        <View className="rounded-t-[32px] bg-surface px-5 pt-2" style={{ paddingBottom: insets.bottom + 16 }}>
          <GestureDetector gesture={pan}>
            <View className="items-center pb-4 pt-1">
              <View className="h-1 w-9 rounded-full bg-raised" />
            </View>
          </GestureDetector>
          <KeyboardRoom {...keyboard}>
            <InSheet value>{children}</InSheet>
          </KeyboardRoom>
        </View>
      </Animated.View>
    </GestureHandlerRootView>
  )
}
