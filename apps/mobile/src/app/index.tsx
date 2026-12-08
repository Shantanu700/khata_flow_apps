import { useMutation } from "@tanstack/react-query"
import { Image } from "expo-image"
import { Redirect, router } from "expo-router"
import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ErrorNote, Input, PasswordInput, PrimaryButton, errorText } from "@/components/form"
import { LanguageList } from "@/components/language-picker"
import { Logo } from "@/components/logo"
import { Notch } from "@/components/notch"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { post, type Session } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { KeyboardRoom, useKeyboardLift } from "@/lib/keyboard"
import { useSession } from "@/lib/session"

export default function Login() {
  const { t, code } = useI18n()
  const [picking, setPicking] = useState(false)
  const insets = useSafeAreaInsets()
  const { session, set: setSession } = useSession()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const keyboard = useKeyboardLift()
  // With the keyboard up the photo folds away on the same curve, so the form has the screen to itself.
  const photo = useAnimatedStyle(() => {
    const o = keyboard.open.value
    return { flexGrow: 1 - o, minHeight: 96 * (1 - o), opacity: 1 - o }
  })

  const logIn = useMutation({
    mutationFn: () => post<Session>("auth/login/", { username, password }),
    onSuccess: (session) => {
      setSession(session)
      router.replace("/home")
    },
    onError: (e) => setError(errorText(e)),
  })

  const submit = () => {
    if (!username.trim() || !password) return setError(t("login.missing"))
    setError("")
    logIn.mutate()
  }

  if (session) return <Redirect href="/home" />
  return (
    // The photo and the form's surroundings share the height the form leaves, so the form sits centred in its part.
    <View className="flex-1 bg-canvas">
      <KeyboardRoom {...keyboard}>
        <ScrollView className="flex-1 bg-canvas" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 4, paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
          <Animated.View style={[{ flexShrink: 1, flexBasis: 0, marginHorizontal: 10, overflow: "hidden" }, photo]}>
            {/* Only the photo is clipped to the rounded panel; the notch sits on top, so its button keeps its full circle. */}
            <View className="absolute inset-0 overflow-hidden rounded-[32px] bg-surface">
              <Image source={require("@/assets/images/auth-shopkeeper.jpg")} contentFit="cover" contentPosition={{ left: "44%", top: "35%" }} style={{ position: "absolute", inset: 0 }} />
              <View pointerEvents="none" className="absolute inset-0 rounded-[32px] border" style={{ borderColor: "rgba(255,255,255,0.14)" }} />
            </View>
            <Notch corner="tr">
              <Pressable accessibilityRole="button" accessibilityLabel={t("header.language")} onPress={() => setPicking(true)} className="size-16 items-center justify-center rounded-full bg-raised active:opacity-80">
                <Text weight="medium" className="text-[15px] text-ink">
                  {code.split("-")[0].toUpperCase()}
                </Text>
              </Pressable>
            </Notch>
          </Animated.View>

          <View className="grow justify-center gap-8 px-5 py-6">
            <View className="flex-row items-center justify-between gap-3">
              <Logo />
              <Segmented
                label={t("auth.modeLabel")}
                options={[
                  { value: "login", label: t("auth.tabLogin") },
                  { value: "register", label: t("auth.tabRegister") },
                ]}
                value="login"
                onChange={() => router.push("/register")}
              />
            </View>

            <View className="gap-5">
              <Input
                placeholder={t("login.username")}
                value={username}
                onChangeText={(v) => (setUsername(v), setError(""))}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                maxLength={150}
                returnKeyType="next"
              />
              <PasswordInput placeholder={t("login.password")} value={password} onChangeText={(v) => (setPassword(v), setError(""))} returnKeyType="go" onSubmitEditing={submit} />
              <ErrorNote text={error} />
            </View>

            <PrimaryButton label={t("auth.loginSubmit")} busyLabel={t("login.busy")} busy={logIn.isPending} onPress={submit} />
          </View>
        </ScrollView>
      </KeyboardRoom>
      <Sheet open={picking} onClose={() => setPicking(false)}>
        <LanguageList onDone={() => setPicking(false)} />
      </Sheet>
    </View>
  )
}
