import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { Redirect, router, useLocalSearchParams } from "expo-router"
import { useCallback, useState } from "react"
import { FlatList, Pressable, RefreshControl, TextInput, View } from "react-native"
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { CustomerForm } from "@/components/customer-form"
import { ErrorNote, PrimaryButton, errorText } from "@/components/form"
import { BackIcon, PencilIcon, UndoIcon } from "@/components/icons"
import { Face, photoSrc } from "@/components/photo"
import { Dot, Rise, RoundButton, Signed, Skeleton, usePull } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { SpeakBar } from "@/components/speak-bar"
import { Text } from "@/components/text"
import { UndoForm } from "@/components/undo"
import { get, post, type Entry, type Page, type Party, type WithPhoto } from "@/lib/api"
import { dayLabel, inr, lastLabel, signed } from "@/lib/format"
import { KIND, sourceOf } from "@/lib/entry"
import { useI18n } from "@/lib/i18n"
import { useLiftOnFocus } from "@/lib/keyboard"
import { ENTER, FADE, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../../tokens"

const PAGE = 20

/** One ledger line: what happened and when on the left, the amount and the balance after it on the right, then
 *  undo for a line that can still be undone. */
function EntryRow({ e, onUndo }: { e: Entry; onUndo: () => void }) {
  const { t } = useI18n()
  const undo = e.kind === "REVERSAL"
  const meta = [dayLabel(e.occurred_on), sourceOf(e.voice_command_input_mode) ?? t("src.MANUAL"), e.is_reversed ? t("entry.undone") : undo ? t("entry.undid", { id: e.reverses }) : ""]
  return (
    <View className="flex-row items-center gap-3 py-3.5">
      <View className={`flex-1 flex-row items-center gap-3 ${e.is_reversed || undo ? "opacity-50" : ""}`}>
        <View className="size-10 items-center justify-center rounded-full bg-raised">
          <View className="size-[9px] rounded-full" style={{ backgroundColor: KIND[e.kind].dot }} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base text-ink">{KIND[e.kind].label}</Text>
          <Text numberOfLines={1} className="text-[13px] text-ink-muted">
            {meta.filter(Boolean).join(" · ")}
          </Text>
        </View>
        <View className="items-end gap-0.5">
          <Text className={`text-[17px] text-ink ${e.is_reversed ? "line-through" : ""}`}>{undo ? `#${e.reverses}` : inr(e.amount ?? 0)}</Text>
          {e.running_balance !== null && <Text className="text-[13px] text-ink-muted">{`${t("col.balance")} ${signed(e.running_balance)}`}</Text>}
        </View>
      </View>
      {!undo && !e.is_reversed ? (
        <RoundButton size={40} bg={tokens.raised} label={t("entry.undoLabel", { id: e.id })} onPress={onUndo}>
          <UndoIcon size={16} color={tokens["ink-muted"]} />
        </RoundButton>
      ) : (
        <View className="w-10" />
      )}
    </View>
  )
}

function RowSkeleton() {
  return (
    <View className="flex-row items-center gap-3 py-3.5">
      <Skeleton width={40} height={40} />
      <View className="flex-1 gap-2">
        <Skeleton width={70} height={14} />
        <Skeleton width={120} height={11} />
      </View>
      <View className="items-end gap-2">
        <Skeleton width={56} height={15} />
        <Skeleton width={90} height={11} />
      </View>
      <Skeleton width={40} height={40} />
    </View>
  )
}

const Divider = () => <View className="h-px bg-raised" />

type Money = "CREDIT_GIVEN" | "PAYMENT_RECEIVED"
const MAX = 1_000_000

/** Write credit or a payment in the sheet: the amount, and the balance it leaves. */
function EntryForm({ c, first, token, onDone }: { c: Party; first: Money; token: string; onDone: () => void }) {
  const { t } = useI18n()
  const lift = useLiftOnFocus()
  const [kind, setKind] = useState<Money>(first)
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const val = Number(amount) || 0
  const owed = c.balance ?? 0
  const paying = kind === "PAYMENT_RECEIVED"
  const next = owed + (paying ? -val : val)

  const save = useMutation({
    mutationFn: () => post("entries/", { kind, party: c.id, amount: val }, token),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  })
  const submit = () => {
    if (val <= 0) return setError(t("form.enterAmount"))
    if (val > MAX) return setError(t("form.max", { max: inr(MAX) }))
    setError("")
    save.mutate()
  }

  return (
    <View className="gap-5">
      <View className="flex-row items-center justify-between gap-3">
        <Text weight="light" numberOfLines={1} className="shrink text-[26px] leading-[32px] text-ink">
          {c.name}
        </Text>
        <Segmented label={t("khata.whatToWrite")} options={(["CREDIT_GIVEN", "PAYMENT_RECEIVED"] as const).map((k) => ({ value: k, label: KIND[k].label }))} value={kind} onChange={(k) => (setKind(k), setError(""))} />
      </View>

      <View className="gap-3">
        <View className="h-16 flex-row items-center gap-2 rounded-full bg-raised px-[22px]">
          <Text weight="light" className="text-2xl text-ink-muted">
            ₹
          </Text>
          <TextInput
            accessibilityLabel={t("col.amount")}
            value={amount}
            // Whole rupees, as on the web.
            onChangeText={(v) => (setAmount(v.replace(/\D/g, "").slice(0, 7)), setError(""))}
            onFocus={lift}
            keyboardType="number-pad"
            autoFocus
            placeholder="0"
            placeholderTextColor={tokens["ink-muted"]}
            className="h-full flex-1 font-sans-light text-2xl text-ink"
          />
        </View>
        {paying && owed > 0 && (
          <Animated.View entering={FadeIn.duration(FADE)} exiting={FadeOut.duration(FADE)} style={{ alignSelf: "flex-start" }}>
            <Pressable accessibilityRole="button" onPress={() => (setAmount(String(owed)), setError(""))} className="rounded-full bg-raised px-4 py-2 active:opacity-80">
              <Text className="text-[13px] text-ink">{t("khata.payAll", { amount: inr(owed) })}</Text>
            </Pressable>
          </Animated.View>
        )}
      </View>

      <View accessibilityLiveRegion="polite" className="flex-row items-center justify-between rounded-[20px] bg-canvas px-5 py-4">
        <View className="flex-row items-center gap-2">
          <Dot color={KIND[kind].dot} />
          <Text className="text-sm text-ink-muted">{t("khata.newBalance")}</Text>
        </View>
        {next === 0 ? <Text className="text-[17px] text-ink">{t("khata.settledShort")}</Text> : <Signed amount={next} className="text-[17px]" />}
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={paying ? t("khata.writePayment") : t("khata.writeCredit")} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
    </View>
  )
}

export default function Customer() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const party = useQuery({
    queryKey: ["party", id],
    queryFn: () => get<Party & WithPhoto>(`parties/${id}/`, token),
    enabled: !!token,
    // The list already has this customer, so the screen opens filled in and refreshes behind it. (Home's top-customers
    // query shares the key but isn't paged, hence `pages?`.)
    placeholderData: () =>
      qc
        .getQueriesData<InfiniteData<Page<Party>>>({ queryKey: ["customers"] })
        .flatMap(([, d]) => d?.pages?.flatMap((p) => p.results) ?? [])
        .find((p) => p.id === id),
  })
  const entries = useInfiniteQuery({
    queryKey: ["entries", id],
    queryFn: ({ pageParam }) => get<Page<Entry>>(`entries/?party=${id}&kind=CREDIT_GIVEN,PAYMENT_RECEIVED,REVERSAL&page=${pageParam}&page_size=${PAGE}`, token),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([party.refetch(), entries.refetch()]))
  // The sheet keeps its last form while it slides away; `n` gives each opening a fresh one.
  const [form, setForm] = useState<{ kind: Money | "edit" | "undo"; e?: Entry; n: number } | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const refresh = () => {
    for (const key of [["party", id], ["entries", id], ["customers"], ["summary"]]) qc.invalidateQueries({ queryKey: key })
  }
  if (!token) return <Redirect href="/" />

  const c = party.data
  const rows = entries.data?.pages.flatMap((p) => p.results) ?? []
  const count = entries.data?.pages[0]?.count
  const write = (kind: Money | "edit" | "undo", e?: Entry) => (setForm({ kind, e, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))

  const header = (
    <View className="gap-[18px] pb-[18px]">
      <Rise i={0}>
        <View className="flex-row items-center justify-between gap-3">
          <RoundButton size={52} bg={tokens.surface} label={t("khata.back")} onPress={() => router.back()}>
            <BackIcon size={20} />
          </RoundButton>
          {c ? (
            <View className="shrink flex-row items-center gap-2.5">
              <Face name={c.name} src={photoSrc(`parties/${c.id}`, c.photo_key)} size={32} token={token} bg={tokens.surface} />
              <Text numberOfLines={1} className="shrink text-xl text-ink">
                {c.name}
              </Text>
            </View>
          ) : (
            <Skeleton width={140} height={18} />
          )}
          <RoundButton size={52} bg={tokens.surface} label={t("form.edit", { name: c?.name ?? "" })} onPress={c ? () => write("edit") : undefined}>
            <PencilIcon size={18} />
          </RoundButton>
        </View>
      </Rise>

      <Rise i={1}>
        <View className="gap-[18px] rounded-[32px] bg-surface px-6 py-[22px]">
          <View className="gap-1">
            {c ? (
              <Signed amount={c.balance ?? 0} numberOfLines={1} adjustsFontSizeToFit className="text-[56px] leading-[60px] tracking-[-1.1px]" />
            ) : (
              <Skeleton width={160} height={44} radius={14} style={{ marginVertical: 8 }} />
            )}
            {c ? <Text className="text-[15px] text-ink-muted">{lastLabel(c.last_entry_on)}</Text> : <Skeleton width={140} height={12} style={{ marginVertical: 4 }} />}
          </View>
          <View className="flex-row gap-2">
            {(["CREDIT_GIVEN", "PAYMENT_RECEIVED"] as const).map((k) => (
              <Pressable key={k} accessibilityRole="button" disabled={!c} onPress={() => write(k)} className="h-[50px] flex-1 flex-row items-center justify-center gap-2 rounded-full bg-raised active:opacity-80">
                <Dot color={KIND[k].dot} />
                <Text weight="medium" className="text-[15px] text-ink">
                  {KIND[k].label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Rise>

      <Rise i={2}>
        <View className="flex-row items-baseline px-1.5">
          <Text className="text-xl text-ink">{t("screen.entries.title")}</Text>
          {count !== undefined && <Text className="text-sm text-ink-muted"> · {count}</Text>}
        </View>
      </Rise>
    </View>
  )

  return (
    <View className="flex-1 bg-canvas">
      <FlatList
        data={rows}
        keyExtractor={(e) => String(e.id)}
        ListHeaderComponent={header}
        // The rows sit in one rounded panel: the first and last rows carry its top and bottom.
        renderItem={({ item, index }) => (
          <Animated.View
            entering={FadeInDown.delay(index < 8 ? (index + 3) * STAGGER : 0)
              .duration(ENTER.duration)
              .easing(ENTER.easing)}
          >
            <View className={`bg-surface pl-5 pr-2.5 ${index === 0 ? "rounded-t-[32px] pt-1.5" : ""} ${index === rows.length - 1 && !entries.hasNextPage ? "rounded-b-[32px] pb-1.5" : ""}`}>
              {index > 0 && <Divider />}
              <EntryRow e={item} onUndo={() => write("undo", item)} />
            </View>
          </Animated.View>
        )}
        ListEmptyComponent={
          entries.isPending ? (
            <View className="rounded-[32px] bg-surface px-5 py-1.5">
              {[0, 1, 2, 3].map((i) => (
                <View key={i}>
                  {i > 0 && <Divider />}
                  <RowSkeleton />
                </View>
              ))}
            </View>
          ) : entries.isError ? (
            <Pressable onPress={() => entries.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
              <Text className="text-sm text-red-ink">{t("error.loadRetry")}</Text>
            </Pressable>
          ) : (
            <Text className="mt-6 text-center text-[15px] text-ink-muted">{t("customer.noEntries")}</Text>
          )
        }
        ListFooterComponent={
          entries.hasNextPage ? (
            <View className="rounded-b-[32px] bg-surface px-5 pb-1.5">
              <Divider />
              <RowSkeleton />
            </View>
          ) : undefined
        }
        onEndReached={() => entries.hasNextPage && !entries.isFetchingNextPage && entries.fetchNextPage()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        // Room for the speak bar.
        contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
        refreshControl={<RefreshControl {...pull} />}
      />
      {c && <SpeakBar about={c.name} token={token} onLanded={refresh} />}
      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form?.kind === "undo" && form.e && (
          <UndoForm key={form.n} id={form.e.id} detail={`${KIND[form.e.kind].label} · ${inr(form.e.amount ?? 0)}`} token={token} onDone={() => (refresh(), closeSheet())} onKeep={closeSheet} />
        )}
        {form && c && (form.kind === "CREDIT_GIVEN" || form.kind === "PAYMENT_RECEIVED") && <EntryForm key={form.n} c={c} first={form.kind} token={token} onDone={() => (refresh(), closeSheet())} />}
        {form?.kind === "edit" && c && (
          <CustomerForm
            key={form.n}
            c={c}
            token={token}
            // Removed: back to the list, which no longer has them.
            onDone={(left) => (refresh(), closeSheet(), left === null && router.back())}
          />
        )}
      </Sheet>
    </View>
  )
}
