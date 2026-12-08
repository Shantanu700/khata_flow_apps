import { router } from "expo-router"
import { useState } from "react"

import { ErrorNote, Input, PrimaryButton } from "@/components/form"
import { Step } from "@/components/step"
import { useI18n } from "@/lib/i18n"
import { useRegister } from "@/lib/register"

export default function ShopStep() {
  const { t } = useI18n()
  const { shop, set } = useRegister()
  const [error, setError] = useState("")
  const next = () => {
    if (!shop.trim()) return setError(t("auth.shopMissing"))
    router.push("/register/username")
  }
  return (
    <Step step={1} title={t("auth.shopTitle")} sub={t("auth.registerSub")} action={<PrimaryButton label={t("form.next")} onPress={next} />}>
      <Input
        autoFocus
        placeholder={t("auth.shopPlaceholder")}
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
