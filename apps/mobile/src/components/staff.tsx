import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query"
import { useRef, useState, type ComponentRef, type ReactNode } from "react"
import { Alert, Modal, Pressable, StyleSheet, TextInput, useWindowDimensions, View, type PressableProps, type ViewStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"

import { ErrorNote, Input, PrimaryButton, errorText } from "@/components/form"
import { CheckIcon, TrashIcon } from "@/components/icons"
import { Face as PhotoFace, PhotoField, photoSrc, savePhoto, type PhotoChange } from "@/components/photo"
import { Text } from "@/components/text"
import { ApiError, del, post, put, type Page, type Staff, type StaffMonth } from "@/lib/api"
import { dayLabel, inr, isoDay } from "@/lib/format"
import { useLiftOnFocus } from "@/lib/keyboard"
import { tr, useI18n } from "@/lib/i18n"
import { FADE } from "@/lib/motion"
import tokens from "../../tokens"

// The web's entry colours (apps/web/components/app/khata-data.ts KIND_DOT).
export const PRESENT = tokens.cyan
export const ADVANCE = tokens["heat-3"]
export const SALARY = tokens["heat-2"]

export type DayMark = "present" | "half" | "absent"
export type Money = "STAFF_ADVANCE" | "SALARY_PAID"
// Read when shown, so the words follow the shop's language.
export const MARK_LABEL: Record<DayMark | "none", string> = Object.defineProperties(
  {} as Record<DayMark | "none", string>,
  Object.fromEntries((["present", "half", "absent", "none"] as const).map((m) => [m, { enumerable: true, get: () => tr(`staff.mark.${m}`) }])),
)
const MAX_SALARY = 1_000_000
const TODAY_RING = "rgba(255,255,255,0.55)"

/** What can still be handed over this month, as advance or salary (the server refuses more). */
export const salaryLeft = (s: Staff) => Math.max(0, (s.monthly_salary ?? 0) - (s.staff_due?.advances ?? 0) - (s.staff_due?.salary_paid ?? 0) - (s.staff_due?.carried ?? 0))
export const dueOf = (s: Staff) => s.staff_due?.due ?? 0
export const dueLabel = (due: number) => (due < 0 ? tr("staff.overAdvance") : tr("staff.dueAfter"))

/** The last n days, oldest first, as ISO dates. */
export const lastDays = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (n - 1 - i))
    return isoDay(d)
  })

/** The first day attendance can be changed: the 1st of last month (the server holds the same line). */
export const editFrom = () => {
  const now = new Date()
  return isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1))
}

/** A day's mark: cyan when present, half cyan when half, the ground's tint when absent. Today gets a ring, so an
 *  unmarked today still shows where it is. The caller sets the size. */
export function DayDot({ mark, ground, today, style }: { mark: DayMark; ground: string; today?: boolean; style: ViewStyle }) {
  return (
    <View
      style={[
        style,
        {
          borderRadius: 999,
          overflow: "hidden",
          backgroundColor: mark === "present" ? PRESENT : mark === "absent" && today ? "transparent" : ground,
          borderWidth: today ? 2 : 0,
          borderColor: TODAY_RING,
        },
      ]}
    >
      {mark === "half" && <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "50%", backgroundColor: PRESENT }} />}
    </View>
  )
}

/** Shows a day's mark at once on every cached staff card and month calendar, before the server answers; the
 *  refetch after the write confirms it. Returns a function that puts the caches back if the write is refused. */
function showDay(qc: QueryClient, id: number, on: string, mark: DayMark) {
  const lists = qc.getQueriesData<InfiniteData<Page<Staff>>>({ queryKey: ["staff"] })
  const months = qc.getQueriesData<StaffMonth>({ queryKey: ["staffMonth", id] })
  const ones = qc.getQueriesData<Staff>({ queryKey: ["staffOne", id] })
  // A refetch already in flight would land after this and wipe the change.
  for (const key of [["staff"], ["staffMonth", id], ["staffOne", id]]) void qc.cancelQueries({ queryKey: key })
  const set = (days: string[] | null | undefined, has: boolean) => {
    const rest = (days ?? []).filter((d) => d !== on)
    return has ? [...rest, on].sort() : rest
  }
  const present = mark !== "absent"
  const half = mark === "half"
  const person = (s: Staff): Staff =>
    s.id !== id
      ? s
      : {
          ...s,
          attendance_14d: set(s.attendance_14d, present),
          half_days_14d: set(s.half_days_14d, half),
          // Today's entry id is for undo; 0 stands in until the refetch brings the real one.
          ...(on === isoDay() && { present_today: present ? (s.present_today ?? 0) : null }),
        }
  for (const [key, d] of lists) if (d) qc.setQueryData(key, { ...d, pages: d.pages.map((p) => ({ ...p, results: p.results.map(person) })) })
  for (const [key, s] of ones) if (s) qc.setQueryData(key, person(s))
  for (const [key, m] of months) if (m) qc.setQueryData(key, { ...m, present_days: set(m.present_days, present), half_days: set(m.half_days, half) })
  return () => {
    for (const [key, d] of [...lists, ...ones, ...months]) qc.setQueryData(key, d)
  }
}

/** Refetches everything a staff write can change. */
export const refreshStaff = (qc: QueryClient, id?: number) =>
  Promise.all(
    [
      ["staff"],
      ["summary"],
      ...(id
        ? [
            ["staffMonth", id],
            ["staffOne", id],
            ["staffMoves", id],
          ]
        : []),
    ].map((key) => qc.invalidateQueries({ queryKey: key })),
  )

/** Today's attendance button, as on the web: an ATTENDANCE entry, or the undo of today's when already marked.
 *  Pending until the refetch brings the real entry id, so a second tap never undoes the stand-in. */
export function useMarkToday(token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (s: Staff) => (s.present_today ? post(`entries/${s.present_today}/undo/`, {}, token) : post("entries/", { kind: "ATTENDANCE", party: s.id }, token)),
    onMutate: (s) => showDay(qc, s.id, isoDay(), s.present_today ? "absent" : "present"),
    onError: (e, _s, restore) => {
      restore?.()
      Alert.alert(tr("staff.dayError"), errorText(e))
    },
    onSettled: (_d, _e, s) => refreshStaff(qc, s.id),
  })
}

/** Sets one day (PUT parties/{id}/attendance/), shown at once and put back if the server refuses it. */
export function useSetDay(token: string) {
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: ({ s, on, mark }: { s: Staff; on: string; mark: DayMark }) => put(`parties/${s.id}/attendance/`, { on, mark }, token),
    onMutate: ({ s, on, mark }) => showDay(qc, s.id, on, mark),
    onError: (e, _v, restore) => {
      restore?.()
      Alert.alert(tr("staff.dayError"), errorText(e))
    },
    onSettled: (_d, _e, { s }) => refreshStaff(qc, s.id),
  })
  return (s: Staff, on: string, mark: DayMark) => m.mutate({ s, on, mark })
}

const MENU_W = 208
const MENU_H = 192 // 6 padding, the 36 date, three 48 rows, 6 padding

/** A day's dot (or calendar date) that opens a small menu beside it, as a dropdown: the date, then Present,
 *  Half day and Absent, the current one ticked. One tap sets the day and closes it; a tap anywhere else
 *  just closes it. */
export function DayMenu({
  on,
  current,
  onPick,
  label,
  style,
  className,
  hitSlop,
  children,
}: {
  on: string
  current: DayMark
  onPick: (mark: DayMark) => void
  label: string
  style?: ViewStyle
  className?: string
  hitSlop?: PressableProps["hitSlop"]
  children: ReactNode
}) {
  const anchor = useRef<ComponentRef<typeof View>>(null)
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const close = () => setAt(null)
  const pick = (mark: DayMark) => (close(), mark === current || onPick(mark))
  // A dropdown: under the day, lined up with it; above it when the screen runs out below.
  const left = at ? Math.min(Math.max(12, at.x), width - 12 - MENU_W) : 0
  const top = !at ? 0 : at.y + at.h + 4 + MENU_H <= height - insets.bottom - 8 ? at.y + at.h + 4 : at.y - MENU_H - 4
  return (
    <>
      <Pressable
        ref={anchor}
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${tr("staff.changeDay", { date: "" }).trim()}`}
        onPress={() => anchor.current?.measureInWindow((x, y, w, h) => setAt({ x, y, w, h }))}
        hitSlop={hitSlop}
        style={style}
        className={className}
      >
        {children}
      </Pressable>
      <Modal visible={!!at} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("form.close")} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", left, top, width: MENU_W, boxShadow: "0 8px 24px rgba(0,0,0,0.5)" }} className="rounded-2xl border border-hairline bg-raised py-1.5">
          <Text className="h-9 px-4 pt-2.5 text-xs text-ink-muted">{dayLabel(on)}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={tr("staff.changeDay", { date: dayLabel(on) })}>
            {(["present", "half", "absent"] as const).map((mark) => (
              <Pressable key={mark} accessibilityRole="radio" accessibilityState={{ checked: mark === current }} onPress={() => pick(mark)} className="h-12 flex-row items-center gap-3 px-4 active:bg-surface">
                <DayDot mark={mark} ground={tokens.hairline} style={{ width: 12, height: 12 }} />
                <Text className="flex-1 text-[15px] text-ink">{MARK_LABEL[mark]}</Text>
                {mark === current && <CheckIcon size={16} color={tokens.lime} />}
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </>
  )
}

/** A face: the staff member's photo when they have one, else their initials. */
export const Face = ({ s, size, token, bg }: { s: Staff; size: number; token: string; bg?: string }) => <PhotoFace name={s.name} src={photoSrc(`parties/${s.id}`, s.photo_key)} size={size} token={token} bg={bg} />

/** Advance (STAFF_ADVANCE) or salary (SALARY_PAID): both come out of this month's salary. */
export function PayForm({ s, kind, token, onDone }: { s: Staff; kind: Money; token: string; onDone: () => void }) {
  const { t } = useI18n()
  const lift = useLiftOnFocus()
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const left = salaryLeft(s)
  const earnedDue = Math.max(0, Math.min(left, dueOf(s)))
  const advance = kind === "STAFF_ADVANCE"
  const cap = advance ? left : earnedDue
  const refusal = t(advance ? "error.EXCEEDS_SALARY" : "error.EXCEEDS_EARNED", { amount: inr(cap) })
  const val = Number(amount) || 0
  const over = val > cap

  const save = useMutation({
    mutationFn: () => post("entries/", { kind, party: s.id, amount: val }, token),
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError && (e.code === "EXCEEDS_SALARY" || e.code === "EXCEEDS_EARNED") ? refusal : errorText(e)),
  })
  const submit = () => {
    if (val <= 0) return setError(t("form.enterAmount"))
    if (over) return
    setError("")
    save.mutate()
  }

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">
          {t(advance ? "staff.advanceTitle" : "staff.salaryTitle", { name: s.name })}
        </Text>
        <Text className="text-sm text-ink-muted">{t("staff.payBody", { salary: inr(s.monthly_salary ?? 0), advance: inr(s.staff_due?.advances ?? 0), paid: inr(s.staff_due?.salary_paid ?? 0) })}</Text>
      </View>
      <View className="gap-3">
        <View className={`h-16 flex-row items-center gap-2 rounded-full border-2 bg-raised px-[22px] ${over ? "border-red-ink" : "border-transparent"}`}>
          <Text weight="light" className="text-2xl text-ink-muted">
            ₹
          </Text>
          <TextInput
            accessibilityLabel={t("col.amount")}
            value={amount}
            onChangeText={(v) => (setAmount(v.replace(/\D/g, "").slice(0, 7)), setError(""))}
            onFocus={lift}
            keyboardType="number-pad"
            autoFocus
            placeholder="0"
            placeholderTextColor={tokens["ink-muted"]}
            className="h-full flex-1 font-sans-light text-2xl text-ink"
          />
        </View>
        {!advance && earnedDue > 0 && (
          <Animated.View entering={FadeIn.duration(FADE)} exiting={FadeOut.duration(FADE)} style={{ alignSelf: "flex-start" }}>
            <Pressable accessibilityRole="button" onPress={() => (setAmount(String(earnedDue)), setError(""))} className="rounded-full bg-raised px-4 py-2 active:opacity-80">
              <Text className="text-[13px] text-ink">{t("staff.payEarned", { amount: inr(earnedDue) })}</Text>
            </Pressable>
          </Animated.View>
        )}
      </View>
      <View accessibilityLiveRegion="polite" className="flex-row items-center justify-between rounded-[20px] bg-canvas px-5 py-4">
        {over ? (
          <Text className="flex-1 text-sm text-red-ink">{refusal}</Text>
        ) : (
          <>
            <Text className="text-sm text-ink-muted">{t("staff.leftAfter")}</Text>
            <Text className="text-[17px] text-ink">{inr(cap - val)}</Text>
          </>
        )}
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={advance ? t("staff.writeAdvance") : t("staff.writeSalary")} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
    </View>
  )
}

/** A new staff member (name and salary), an existing one's salary, or their removal. Attendance and money change
 *  only through entries. */
export function StaffForm({ s, token, onDone }: { s: Staff | null; token: string; onDone: (removed?: boolean) => void }) {
  const { t } = useI18n()
  const [name, setName] = useState("")
  const [salary, setSalary] = useState(String(s?.monthly_salary ?? 8000))
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)
  const [photo, setPhoto] = useState<PhotoChange>()

  const save = useMutation({
    // Updates send the whole person (PUT); only the salary changes. The photo has its own call after.
    mutationFn: async () => {
      const body = { name: s?.name ?? name.trim().replace(/\s+/g, " "), aliases: s?.aliases ?? [], kind: "STAFF", monthly_salary: Number(salary) || 0, is_active: s?.is_active ?? true }
      const saved = await (s ? put<Staff>(`parties/${s.id}/`, body, token) : post<Staff>("parties/", body, token))
      await savePhoto(`parties/${saved.id}`, photo, token)
    },
    onSuccess: () => onDone(),
    onError: (e) => setError(e instanceof ApiError && e.details.name ? t("error.duplicateName", { name: name.trim() }) : errorText(e)),
  })
  const remove = useMutation({ mutationFn: () => del(`parties/${s!.id}/`, token), onSuccess: () => onDone(true), onError: (e) => setError(errorText(e)) })

  const submit = () => {
    if (!s && !name.trim()) return setError(t("form.nameMissing"))
    if (Number(salary) > MAX_SALARY) return setError(t("form.max", { max: inr(MAX_SALARY) }))
    setError("")
    save.mutate()
  }

  if (s && removing)
    return (
      <View className="gap-5">
        <View className="gap-1">
          <Text weight="light" className="text-[26px] leading-[32px] text-ink">
            {t("form.removeTitle", { name: s.name })}
          </Text>
          <Text className="text-sm text-ink-muted">{t("staff.deleteBody")}</Text>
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
          {s ? s.name : t("staff.new")}
        </Text>
        <Text className="text-sm text-ink-muted">{s ? t("staff.editBody") : t("staff.newBody")}</Text>
      </View>
      <PhotoField name={s?.name ?? name} src={s ? photoSrc(`parties/${s.id}`, s.photo_key) : null} change={photo} onChange={setPhoto} token={token} />
      {!s && (
        <Input accessibilityLabel={t("form.name")} placeholder={t("staff.namePlaceholder")} value={name} onChangeText={(v) => (setName(v), setError(""))} maxLength={30} autoFocus invalid={!!error && !name.trim()} />
      )}
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">{t("staff.salaryLabel")}</Text>
        <Input accessibilityLabel={t("staff.salaryLabel")} value={salary} onChangeText={(v) => setSalary(v.replace(/\D/g, "").slice(0, 7))} keyboardType="number-pad" selectTextOnFocus autoFocus={!!s} />
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={s ? t("form.save") : t("form.add")} busyLabel={t("form.saving")} busy={save.isPending} onPress={submit} />
      {s && (
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(true), setError(""))} className="h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70">
          <TrashIcon size={16} color={tokens["red-ink"]} />
          <Text className="text-base text-red-ink">{t("staff.remove")}</Text>
        </Pressable>
      )}
    </View>
  )
}
