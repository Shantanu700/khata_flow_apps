import { useEffect, useState } from "react"
import { View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

// The web app's waveform (apps/web/components/app/waveform.tsx): 3px bars 7px apart, a new one every 60ms,
// the oldest fading out over the left 30%.
const BAR = 3
const PITCH = 7
const FADE = 0.3
export const LEVEL_MS = 60

/** A recorder's metering (dB, 0 = loudest) as 0–1, scaled as the web scales the mic's RMS. */
export const levelOf = (db: number | undefined) => (db === undefined ? 0 : Math.min(1, 10 ** (db / 20) * 5))

/** The microphone's loudness as bars, newest at the right edge, flowing left and fading out. */
export function Waveform({ levels, color, height = 28 }: { levels: number[]; color: string; height?: number }) {
  const [width, setWidth] = useState(0)
  const slide = useSharedValue(0)
  // Each new level slides the bars one pitch left over one sampling interval, so the scroll is continuous.
  useEffect(() => {
    slide.value = 0
    slide.value = withTiming(PITCH, { duration: LEVEL_MS, easing: Easing.linear })
  }, [levels, slide])
  const flow = useAnimatedStyle(() => ({ transform: [{ translateX: -slide.value }] }))

  const shown = levels.slice(-(Math.ceil(width / PITCH) + 1))
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flex: 1, height, overflow: "hidden" }}
    >
      <Animated.View style={[{ position: "absolute", right: 0, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: PITCH - BAR }, flow]}>
        {shown.map((v, i) => {
          const x = width - (shown.length - 1 - i) * PITCH
          return (
            <View
              key={levels.length - shown.length + i}
              style={{ width: BAR, height: BAR + v * (height - BAR), borderRadius: BAR / 2, backgroundColor: color, opacity: Math.max(0, Math.min(1, x / (width * FADE))) }}
            />
          )
        })}
      </Animated.View>
    </View>
  )
}
