import { useMutation } from "@tanstack/react-query"
import { router } from "expo-router"
import { useState } from "react"

import { ErrorNote, PasswordInput, PrimaryButton, errorText } from "@/components/form"
import { Step } from "@/components/step"
import { ApiError, post, type Session } from "@/lib/api"
import { useRegister } from "@/lib/register"
import { useSession } from "@/lib/session"

export default function PasswordStep() {
  const { shop, username, set, reset } = useRegister()
  const setSession = useSession((s) => s.set)
  // The password stays in this screen only.
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState("")
  const [mismatch, setMismatch] = useState(false)

  const open = useMutation({
    mutationFn: () => post<Session>("auth/register/", { shop_name: shop, username, password, preferred_language: "en-IN" }),
    onSuccess: (session) => {
      setSession(session)
      reset()
      router.dismissAll()
      router.replace("/home")
    },
    onError: (e) => {
      if (e instanceof ApiError && e.details.username) {
        set({ taken: true })
        return router.back()
      }
      setError(errorText(e))
    },
  })

  const submit = () => {
    if (password.length < 8) return setError("Use at least 8 characters, and nothing too easy to guess.")
    if (password !== confirm) {
      setMismatch(true)
      return setError("The two passwords don't match. Type them again.")
    }
    setMismatch(false)
    setError("")
    open.mutate()
  }

  const edit = (fn: (v: string) => void) => (v: string) => {
    fn(v)
    setError("")
    setMismatch(false)
  }

  return (
    <Step step={3} title="Set a password" sub="At least 8 characters." action={<PrimaryButton label="Open my shop" busyLabel="Opening your shop…" busy={open.isPending} onPress={submit} />}>
      <PasswordInput autoFocus newPassword placeholder="Password" value={password} onChangeText={edit(setPassword)} invalid={mismatch} returnKeyType="next" />
      <PasswordInput newPassword placeholder="Confirm password" value={confirm} onChangeText={edit(setConfirm)} invalid={mismatch} returnKeyType="done" onSubmitEditing={submit} />
      <ErrorNote text={error} />
    </Step>
  )
}
