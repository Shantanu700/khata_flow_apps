import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { Pressable, View } from "react-native"

import { ErrorNote, Input, PrimaryButton, errorText } from "@/components/form"
import { TrashIcon } from "@/components/icons"
import { PhotoField, photoSrc, savePhoto, type PhotoChange } from "@/components/photo"
import { Text } from "@/components/text"
import { ApiError, del, post, put, type Party, type WithPhoto } from "@/lib/api"
import { inr } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import tokens from "../../tokens"

const MAX = 1_000_000

/** "pandey, Pandey  Uncle" → ["pandey", "pandey uncle"]: lower case, single spaces, no repeats, as on the web. */
const parseAliases = (raw: string) => [
  ...new Set(
    raw
      .split(",")
      .map((a) => a.trim().toLowerCase().replace(/\s+/g, " "))
      .filter(Boolean),
  ),
]

/** A new customer (name, the names they go by, any credit they already owe), an existing one's names, or their
 *  removal, which is offered only once the account is clear. The balance changes only through entries, so old
 *  credit is written as a credit entry. `onDone` gets the customer's id, or null once removed. */
export function CustomerForm({ c, token, onDone }: { c: (Party & WithPhoto) | null; token: string; onDone: (id: number | null) => void }) {
  const { t } = useI18n()
  const [name, setName] = useState("")
  const [aliases, setAliases] = useState(c?.aliases.join(", ") ?? "")
  const [opening, setOpening] = useState("0")
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)
  const [photo, setPhoto] = useState<PhotoChange>()
  const owed = c?.balance ?? 0
  const clear = !!c && owed === 0
  const clean = name.trim().replace(/\s+/g, " ")

  const save = useMutation({
    mutationFn: async () => {
      // Updates send the whole customer (PUT); only the other names change. The photo has its own call after.
      const saved = c
        ? await put<Party>(`parties/${c.id}/`, { name: c.name, aliases: parseAliases(aliases), kind: "CUSTOMER", is_active: c.is_active }, token)
        : await post<Party>("parties/", { name: clean, aliases: parseAliases(aliases), kind: "CUSTOMER" }, token)
      if (!c && Number(opening) > 0) await post("entries/", { kind: "CREDIT_GIVEN", party: saved.id, amount: Number(opening) }, token)
      await savePhoto(`parties/${saved.id}`, photo, token)
      return saved.id
    },
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError && e.details.name ? t("error.duplicateName", { name: clean }) : errorText(e)),
  })
  const remove = useMutation({ mutationFn: () => del(`parties/${c!.id}/`, token), onSuccess: () => onDone(null), onError: (e) => setError(errorText(e)) })

  const submit = () => {
    if (!c && !clean) return setError(t("form.nameMissing"))
    if (Number(opening) > MAX) return setError(t("form.max", { max: inr(MAX) }))
    setError("")
    save.mutate()
  }

  if (c && removing)
    return (
      <View className="gap-5">
        <View className="gap-1">
          <Text weight="light" className="text-[26px] leading-[32px] text-ink">
            {t("form.removeTitle", { name: c.name })}
          </Text>
          <Text className="text-sm text-ink-muted">{t("khata.deleteBody")}</Text>
        </View>
        <ErrorNote text={error} />
        <Pressable
          accessibilityRole="button"
          disabled={remove.isPending}
          onPress={() => remove.mutate()}
          className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-danger-soft active:opacity-85 disabled:opacity-60"
        >
          <TrashIcon size={18} color={tokens.deep} />
          <Text weight="medium" className="text-base text-deep">
            {remove.isPending ? t("form.removing") : t("form.confirmDelete")}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(false), setError(""))} className="h-12 items-center justify-center rounded-full active:opacity-70">
          <Text className="text-base text-ink-muted">{t("form.keepThem")}</Text>
        </Pressable>
      </View>
    )

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">
          {c ? c.name : t("khata.new")}
        </Text>
        <Text className="text-sm text-ink-muted">{!c ? t("khata.newBody") : clear ? t("khata.editBody") : owed < 0 ? t("khata.advanceNow", { amount: inr(-owed) }) : t("khata.editBodyOwing", { amount: inr(owed) })}</Text>
      </View>
      <PhotoField name={c?.name ?? clean} src={c ? photoSrc(`parties/${c.id}`, c.photo_key) : null} change={photo} onChange={setPhoto} token={token} />
      {!c && <Input accessibilityLabel={t("form.name")} placeholder={t("khata.namePlaceholder")} value={name} onChangeText={(v) => (setName(v), setError(""))} maxLength={40} autoFocus invalid={!!error && !clean} />}
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">{t("khata.aliasesLabel")}</Text>
        <Input accessibilityLabel={t("khata.aliasesLabel")} placeholder={t("khata.aliasesPlaceholder")} value={aliases} onChangeText={setAliases} maxLength={120} autoCorrect={false} autoFocus={!!c} />
        <Text className="px-1 text-xs text-ink-muted">{t("khata.aliasesHint")}</Text>
      </View>
      {!c && (
        <View className="gap-2">
          <Text className="text-[13px] text-ink-muted">{t("khata.opening")}</Text>
          <Input accessibilityLabel={t("khata.opening")} value={opening} onChangeText={(v) => setOpening(v.replace(/\D/g, "").slice(0, 7))} keyboardType="number-pad" selectTextOnFocus />
        </View>
      )}
      <ErrorNote text={error} />
      <PrimaryButton label={c ? t("form.save") : t("form.add")} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
      {clear && (
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(true), setError(""))} className="h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70">
          <TrashIcon size={16} color={tokens["red-ink"]} />
          <Text className="text-base text-red-ink">{t("khata.remove")}</Text>
        </Pressable>
      )}
    </View>
  )
}
