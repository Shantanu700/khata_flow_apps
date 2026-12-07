import { Redirect, router } from "expo-router"
import { Pressable, View } from "react-native"

import { Logo } from "@/components/logo"
import { Text } from "@/components/text"
import { useSession } from "@/lib/session"

// Placeholder until the Home screen (02) is built: shows the login worked.
export default function Home() {
  const { session, set } = useSession()
  if (!session) return <Redirect href="/" />
  return (
    <View className="flex-1 items-center justify-center gap-5 bg-canvas px-8">
      <Logo />
      <Text weight="light" className="text-center text-[32px] text-ink">Welcome, {session.shop.name}</Text>
      <Text className="text-center text-[15px] text-ink-muted">You're logged in. The Home screen comes next.</Text>
      <Pressable
        onPress={() => {
          set(null)
          router.replace("/")
        }}
        className="h-14 items-center justify-center rounded-full bg-raised px-8"
      >
        <Text weight="medium" className="text-base text-ink">Back to login</Text>
      </Pressable>
    </View>
  )
}
