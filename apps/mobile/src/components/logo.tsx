import { Image } from "expo-image"
import { View } from "react-native"

import { Text } from "@/components/text"

/** The K mark on its near-black disc with a faint lime edge, then the wordmark: "Khata" in ink, "Flow" in lime. */
export function Logo() {
  return (
    <View className="flex-row items-center gap-2.5">
      <View className="size-11 items-center justify-center rounded-full border-[1.5px] border-lime/45 bg-logo-disc">
        <Image source={require("@/assets/images/khataflow-mark.png")} style={{ width: 32, height: 32 }} />
      </View>
      <Text weight="semibold" className="text-lg tracking-[-0.45px] text-ink">
        Khata<Text weight="semibold" className="text-lime">Flow</Text>
      </Text>
    </View>
  )
}
