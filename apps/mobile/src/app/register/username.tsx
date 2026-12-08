import { router } from "expo-router"
import { useState } from "react"

import { ErrorNote, Input, PrimaryButton } from "@/components/form"
import { Step } from "@/components/step"
import { useI18n } from "@/lib/i18n"
import { useRegister } from "@/lib/register"

// The API's rule for usernames (RegisterSerializer).
const USERNAME = /^[\w.@+-]+$/

export default function UsernameStep() {
  const { t } = useI18n()
  const { username, taken, set } = useRegister()
  const [error, setError] = useState("")
  const shown = error || (taken ? t("auth.taken") : "")
  const next = () => {
    if (!USERNAME.test(username)) return setError(t("auth.userRule"))
    router.push("/register/password")
  }
  return (
    <Step step={2} title={t("auth.userTitle")} sub={t("auth.userSub")} action={<PrimaryButton label={t("form.next")} onPress={next} />}>
      <Input
        autoFocus
        placeholder={t("login.username")}
        value={username}
        onChangeText={(v) => {
          set({ username: v, taken: false })
          setError("")
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        maxLength={150}
        returnKeyType="next"
        onSubmitEditing={next}
        invalid={!!shown}
      />
      <ErrorNote text={shown} />
    </Step>
  )
}
