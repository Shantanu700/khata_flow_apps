import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { Pressable, View } from "react-native"

import { ErrorNote, errorText } from "@/components/form"
import { UndoIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { post } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import tokens from "../../tokens"

/** Undo, after a yes: the server writes a reversal, and the entry stays in the list, struck through. `detail`
 *  says which entry ("Sharma ji · Credit · ₹500"). */
export function UndoForm({ id, detail, token, onDone, onKeep }: { id: number; detail: string; token: string; onDone: () => void; onKeep: () => void }) {
  const { t } = useI18n()
  const [error, setError] = useState("")
  const undo = useMutation({ mutationFn: () => post(`entries/${id}/undo/`, {}, token), onSuccess: onDone, onError: (err) => setError(errorText(err)) })
  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">
          {t("entry.undoTitle", { id })}
        </Text>
        <Text className="text-sm text-ink-muted">{t("entry.undoBody", { detail })}</Text>
      </View>
      <ErrorNote text={error} />
      <Pressable accessibilityRole="button" disabled={undo.isPending} onPress={() => undo.mutate()} className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-lime active:opacity-85 disabled:opacity-60">
        <UndoIcon size={18} color={tokens.deep} />
        <Text weight="medium" className="text-base text-deep">
          {undo.isPending ? t("entry.undoing") : t("entry.undoYes")}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onKeep} className="h-12 items-center justify-center rounded-full active:opacity-70">
        <Text className="text-base text-ink-muted">{t("form.keepIt")}</Text>
      </Pressable>
    </View>
  )
}
