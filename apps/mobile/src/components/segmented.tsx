import { use, useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import Animated, { useSharedValue, withTiming } from "react-native-reanimated"

import { InSheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { SLIDE } from "@/lib/motion"
import tokens from "../../tokens"

/** Pill toggle whose lime highlight slides to the chosen option. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string }) {
  const [boxes, setBoxes] = useState<Record<string, { x: number; width: number }>>({})
  const left = useSharedValue(0)
  const width = useSharedValue(0)
  const at = boxes[value]
  const track = use(InSheet) ? tokens.raised : tokens.surface

  useEffect(() => {
    if (!at) return
    // The first placement jumps; after that the pill slides.
    const first = width.value === 0
    left.value = first ? at.x : withTiming(at.x, SLIDE)
    width.value = first ? at.width : withTiming(at.width, SLIDE)
  }, [at, left, width])

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ backgroundColor: track }} className="flex-row gap-1 rounded-full p-1">
      <Animated.View style={{ position: "absolute", top: 4, bottom: 4, left, width, borderRadius: 999, backgroundColor: tokens.lime }} />
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => on || onChange(o.value)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout
              setBoxes((b) => ({ ...b, [o.value]: { x, width } }))
            }}
            className="rounded-full px-3 py-1.5"
          >
            <Text weight="medium" className={`text-sm ${on ? "text-black" : "text-ink-muted"}`}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
