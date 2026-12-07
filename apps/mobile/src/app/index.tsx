import { useQuery } from "@tanstack/react-query"
import { Text, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://khataflow-api-leaq.onrender.com"

// Placeholder screen: checks NativeWind, Reanimated and TanStack Query against the API's /health/.
export default function Index() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => {
      const res = await fetch(`${API_URL}/health/`)
      return (await res.json()) as { status: string }
    },
  })
  const status = health.isPending ? "waking the API…" : (health.data?.status ?? "unreachable")

  return (
    <View className="flex-1 items-center justify-center bg-neutral-900 px-8">
      <Animated.View entering={FadeInDown.duration(600)}>
        <View className="items-center gap-3">
          <Text className="text-4xl font-bold text-white">KhataFlow</Text>
          <Text className="text-base text-neutral-400">Android app: coming soon</Text>
          <Text className={status === "ok" ? "text-lime-400" : "text-amber-400"}>API: {status}</Text>
        </View>
      </Animated.View>
    </View>
  )
}
