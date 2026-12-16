import { createContext, useContext, useEffect, useRef, type ReactNode } from "react"
import { Dimensions, Keyboard } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated"

import { MORPH } from "@/lib/motion"

const Lift = createContext<() => void>(() => {})

/** Calls the screen's keyboard lift when a field takes focus, before the keyboard is up. */
export const useLiftOnFocus = () => useContext(Lift)

/** Android draws edge to edge, so the window doesn't shrink for the keyboard: the screen makes room itself, on
 *  the morph curve. It starts as a field takes focus (the keyboard is on its way) and keeps the tallest keyboard
 *  seen, so moving to a password field, whose keyboard drops the suggestion strip, doesn't shift the form. */
export function useKeyboardLift() {
  const open = useSharedValue(0)
  const height = useSharedValue(Keyboard.metrics?.()?.height ?? Dimensions.get("window").height * 0.4)
  const measured = useRef(!!Keyboard.metrics?.())

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      const h = e.endCoordinates.height
      if (!measured.current || h > height.value) height.value = withTiming(h, MORPH)
      measured.current = true
      open.value = withTiming(1, MORPH)
    })
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      open.value = withTiming(0, MORPH)
    })
    return () => {
      show.remove()
      hide.remove()
    }
  }, [height, open])

  const lift = () => {
    // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are written through .value
    open.value = withTiming(1, MORPH)
  }
  return { open, height, lift }
}

/** Room for the keyboard at the bottom of the screen; `lift` is what fields call on focus. */
export function KeyboardRoom({ open, height, lift, children }: { open: SharedValue<number>; height: SharedValue<number>; lift: () => void; children: ReactNode }) {
  const room = useAnimatedStyle(() => ({ height: open.value * height.value }))
  return (
    <Lift.Provider value={lift}>
      {children}
      <Animated.View style={room} />
    </Lift.Provider>
  )
}
