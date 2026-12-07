import { router } from "expo-router"
import { useState } from "react"

import { ErrorNote, Input, PrimaryButton } from "@/components/form"
import { Step } from "@/components/step"
import { useRegister } from "@/lib/register"

export default function ShopStep() {
  const { shop, set } = useRegister()
  const [error, setError] = useState("")
  const next = () => {
    if (!shop.trim()) return setError("Enter your shop's name.")
    router.push("/register/username")
  }
  return (
    <Step step={1} title="Name your shop" sub="Credit, stock and staff in one place." action={<PrimaryButton label="Next" onPress={next} />}>
      <Input
        autoFocus
        placeholder="e.g. Gupta General Store"
        value={shop}
        onChangeText={(v) => {
          set({ shop: v })
          setError("")
        }}
        autoComplete="organization"
        maxLength={200}
        returnKeyType="next"
        onSubmitEditing={next}
        invalid={!!error}
      />
      <ErrorNote text={error} />
    </Step>
  )
}
