import { useState } from "react"
import { Pressable, View } from "react-native"

import { ErrorNote, errorText } from "@/components/form"
import { CheckIcon } from "@/components/icons"
import { Skeleton } from "@/components/screen"
import { Text } from "@/components/text"
import { useI18n, useLanguages } from "@/lib/i18n"
import tokens from "../../tokens"

/** The languages, each in its own script, two to a row, as the web's globe menu. Picking one switches the
 *  screens and the spoken replies; `onDone` runs once it's saved. */
export function LanguageList({ onDone }: { onDone: () => void }) {
  const { t, code, setLanguage } = useI18n()
  const languages = useLanguages()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const pick = (next: string) => {
    if (next === code) return onDone()
    setBusy(next)
    setError("")
    setLanguage(next).then(onDone, (e) => (setBusy(null), setError(errorText(e))))
  }
  return (
    <View className="gap-4">
      <Text weight="light" className="text-[26px] leading-[32px] text-ink">
        {t("header.language")}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("header.language")} className="flex-row flex-wrap gap-1.5">
        {languages.data
          ? languages.data.map((l) => {
              const on = l.code === code
              return (
                <Pressable
                  key={l.code}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, busy: busy === l.code }}
                  accessibilityLabel={`${l.native_name} (${l.name})`}
                  disabled={!!busy}
                  onPress={() => pick(l.code)}
                  style={{ width: "49%" }}
                  className={`h-14 flex-row items-center justify-between rounded-full px-5 active:opacity-80 ${on ? "bg-raised" : "bg-canvas"} ${busy && busy !== l.code ? "opacity-50" : ""}`}
                >
                  <View className="shrink">
                    <Text numberOfLines={1} className="text-base text-ink">
                      {l.native_name}
                    </Text>
                    {l.native_name !== l.name && (
                      <Text numberOfLines={1} className="text-xs text-ink-muted">
                        {l.name}
                      </Text>
                    )}
                  </View>
                  {busy === l.code ? <Text className="text-xs text-ink-muted">{t("form.saving")}</Text> : on && <CheckIcon size={16} color={tokens.lime} />}
                </Pressable>
              )
            })
          : Array.from({ length: 10 }, (_, i) => <Skeleton key={i} width="49%" height={56} />)}
      </View>
      <ErrorNote text={error} />
    </View>
  )
}
