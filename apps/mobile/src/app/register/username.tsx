import { router } from "expo-router"
import { useState } from "react"

import { ErrorNote, Input, PrimaryButton } from "@/components/form"
import { Step } from "@/components/step"
import { useRegister } from "@/lib/register"

// The API's rule for usernames (RegisterSerializer).
const USERNAME = /^[\w.@+-]+$/

export default function UsernameStep() {
  const { username, taken, set } = useRegister()
  const [error, setError] = useState("")
  const shown = error || (taken ? "That username is already taken." : "")
  const next = () => {
    if (!USERNAME.test(username)) return setError("Use letters, numbers and . @ + - _ only, with no spaces.")
    router.push("/register/password")
  }
  return (
    <Step step={2} title="Pick a username" sub="You'll use it to log in." action={<PrimaryButton label="Next" onPress={next} />}>
      <Input
        autoFocus
        placeholder="Username"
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
