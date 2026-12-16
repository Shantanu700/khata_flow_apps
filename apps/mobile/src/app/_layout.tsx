import "../global.css"

import { Urbanist_300Light, Urbanist_400Regular, Urbanist_500Medium, Urbanist_600SemiBold, useFonts } from "@expo-google-fonts/urbanist"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"

import { I18nProvider } from "@/lib/i18n"
import { usePush } from "@/lib/push"
import { useSession } from "@/lib/session"

import tokens from "../../tokens"

const queryClient = new QueryClient()

function Push() {
  usePush()
  return null
}

export default function RootLayout() {
  const [fontsReady] = useFonts({ Urbanist_300Light, Urbanist_400Regular, Urbanist_500Medium, Urbanist_600SemiBold })
  const { ready, load } = useSession()
  useEffect(() => {
    load()
  }, [load])
  if (!fontsReady || !ready) return null
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tokens.canvas } }}>
          {/* Fades in, so its speak bar is seen growing out of the tab bar's Speak button. */}
          <Stack.Screen name="customer/[id]/index" options={{ animation: "fade" }} />
          <Stack.Screen name="staff/[id]" options={{ animation: "fade" }} />
          <Stack.Screen name="speak" options={{ animation: "fade" }} />
        </Stack>
        <Push />
      </I18nProvider>
    </QueryClientProvider>
  )
}
