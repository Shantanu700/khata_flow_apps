import "../global.css"

import { Urbanist_300Light, Urbanist_400Regular, Urbanist_500Medium, Urbanist_600SemiBold, useFonts } from "@expo-google-fonts/urbanist"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"

import tokens from "../../tokens"

const queryClient = new QueryClient()

export default function RootLayout() {
  const [fontsReady] = useFonts({ Urbanist_300Light, Urbanist_400Regular, Urbanist_500Medium, Urbanist_600SemiBold })
  if (!fontsReady) return null
  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tokens.canvas } }} />
    </QueryClientProvider>
  )
}
