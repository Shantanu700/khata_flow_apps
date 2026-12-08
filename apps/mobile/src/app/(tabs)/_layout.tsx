import { Tabs } from "expo-router/js-tabs"

import { TabBar } from "@/components/screen"
import tokens from "../../../tokens"

// One bar for every tab, drawn once here, so switching tabs swaps only the screen above it, at once.
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      backBehavior="firstRoute"
      screenOptions={{ headerShown: false, animation: "none", sceneStyle: { backgroundColor: tokens.canvas } }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="khata" />
      <Tabs.Screen name="stock" />
      <Tabs.Screen name="staff" />
    </Tabs>
  )
}
