import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query"
import { Image } from "expo-image"
import { useState } from "react"
import { Alert, Pressable, TextInput, View, type ViewStyle } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"

import { ErrorNote, Input, PrimaryButton, errorText } from "@/components/form"
import { CheckIcon, TrashIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { API_URL, ApiError, del, post, put, type Page, type Staff, type StaffMonth } from "@/lib/api"
import { dayLabel, initials, inr, isoDay } from "@/lib/format"
import { useLiftOnFocus } from "@/lib/keyboard"
import { FADE } from "@/lib/motion"
import tokens from "../../tokens"

// The web's entry colours (apps/web/components/app/khata-data.ts KIND_DOT).
export const PRESENT = tokens.cyan
export const ADVANCE = tokens["heat-3"]
export const SALARY = tokens["heat-2"]

export type DayMark = "present" | "half" | "absent"
export type Money = "STAFF_ADVANCE" | "SALARY_PAID"
export const MARK_LABEL: Record<DayMark | "none", string> = { present: "Present", half: "Half day", absent: "Absent", none: "No record" }
const MAX_SALARY = 1_000_000
const TODAY_RING = "rgba(255,255,255,0.55)"

/** What can still be handed over this month, as advance or salary (the server refuses more). */
export const salaryLeft = (s: Staff) => Math.max(0, (s.monthly_salary ?? 0) - (s.staff_due?.advances ?? 0) - (s.staff_due?.salary_paid ?? 0) - (s.staff_due?.carried ?? 0))
export const dueOf = (s: Staff) => s.staff_due?.due ?? 0
export const dueLabel = (due: number) => (due < 0 ? "advance more than earned" : "due, after advance")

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
      Alert.alert("Couldn't change attendance", errorText(e))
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
      Alert.alert("Couldn't change attendance", e instanceof ApiError && e.code === "ATTENDANCE_WINDOW" ? "Attendance can be changed only for this month and last month." : errorText(e))
    },
    onSettled: (_d, _e, { s }) => refreshStaff(qc, s.id),
  })
  return (s: Staff, on: string, mark: DayMark) => m.mutate({ s, on, mark })
}

/** The sheet for one day: Present, Half day or Absent, the current one ticked. */
export function DayPicker({ name, on, current, onPick }: { name: string; on: string; current: DayMark; onPick: (mark: DayMark) => void }) {
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">{`Change ${dayLabel(on)}`}</Text>
        <Text className="text-sm text-ink-muted">{name}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={`Change ${dayLabel(on)}`} className="gap-1.5">
        {(["present", "half", "absent"] as const).map((mark) => (
          <Pressable
            key={mark}
            accessibilityRole="radio"
            accessibilityState={{ checked: mark === current }}
            onPress={() => onPick(mark)}
            className={`h-14 flex-row items-center gap-3 rounded-full px-5 active:opacity-80 ${mark === current ? "bg-raised" : "bg-canvas"}`}
          >
            <DayDot mark={mark} ground={tokens.hairline} style={{ width: 14, height: 14 }} />
            <Text className="flex-1 text-base text-ink">{MARK_LABEL[mark]}</Text>
            {mark === current && <CheckIcon size={16} />}
          </Pressable>
        ))}
      </View>
    </View>
  )
}

/** A face: the staff member's photo when they have one, else their initials. */
export function Face({ s, size, token, bg = tokens.raised }: { s: Staff; size: number; token: string; bg?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg }} className="items-center justify-center overflow-hidden">
      {s.photo_key ? (
        <Image
          accessibilityIgnoresInvertColors
          // The photo is served only to the shop's owner, so it is fetched with the session's token.
          source={{ uri: `${API_URL}/api/v1/parties/${s.id}/photo/?v=${s.photo_key}`, headers: { Authorization: `Token ${token}` } }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={FADE}
        />
      ) : (
        <Text weight="semibold" className="text-sm text-ink">
          {initials(s.name)}
        </Text>
      )}
    </View>
  )
}

/** Advance (STAFF_ADVANCE) or salary (SALARY_PAID): both come out of this month's salary. */
export function PayForm({ s, kind, token, onDone }: { s: Staff; kind: Money; token: string; onDone: () => void }) {
  const lift = useLiftOnFocus()
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const left = salaryLeft(s)
  const earnedDue = Math.max(0, Math.min(left, dueOf(s)))
  const advance = kind === "STAFF_ADVANCE"
  const cap = advance ? left : earnedDue
  const refusal = advance ? `Only ${inr(cap)} of this month's salary is left.` : `Only ${inr(cap)} of this month's earned salary is still unpaid.`
  const val = Number(amount) || 0
  const over = val > cap

  const save = useMutation({
    mutationFn: () => post("entries/", { kind, party: s.id, amount: val }, token),
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError && (e.code === "EXCEEDS_SALARY" || e.code === "EXCEEDS_EARNED") ? refusal : errorText(e)),
  })
  const submit = () => {
    if (val <= 0) return setError("Enter an amount.")
    if (over) return
    setError("")
    save.mutate()
  }

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">{`${advance ? "Advance" : "Salary"} to ${s.name}`}</Text>
        <Text className="text-sm text-ink-muted">{`Salary ${inr(s.monthly_salary ?? 0)}. This month, ${inr(s.staff_due?.advances ?? 0)} advance and ${inr(s.staff_due?.salary_paid ?? 0)} salary given.`}</Text>
      </View>
      <View className="gap-3">
        <View className={`h-16 flex-row items-center gap-2 rounded-full border-2 bg-raised px-[22px] ${over ? "border-red-ink" : "border-transparent"}`}>
          <Text weight="light" className="text-2xl text-ink-muted">
            ₹
          </Text>
          <TextInput
            accessibilityLabel="Amount"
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
              <Text className="text-[13px] text-ink">{`Earned so far ${inr(earnedDue)}`}</Text>
            </Pressable>
          </Animated.View>
        )}
      </View>
      <View accessibilityLiveRegion="polite" className="flex-row items-center justify-between rounded-[20px] bg-canvas px-5 py-4">
        {over ? (
          <Text className="flex-1 text-sm text-red-ink">{refusal}</Text>
        ) : (
          <>
            <Text className="text-sm text-ink-muted">Salary left</Text>
            <Text className="text-[17px] text-ink">{inr(cap - val)}</Text>
          </>
        )}
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={advance ? "Write advance" : "Write salary"} busyLabel="Saving…" busy={save.isPending} onPress={submit} />
    </View>
  )
}

/** A new staff member (name and salary), an existing one's salary, or their removal. Attendance and money change
 *  only through entries. */
export function StaffForm({ s, token, onDone }: { s: Staff | null; token: string; onDone: (removed?: boolean) => void }) {
  const [name, setName] = useState("")
  const [salary, setSalary] = useState(String(s?.monthly_salary ?? 8000))
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)

  const save = useMutation({
    // Updates send the whole person (PUT); only the salary changes.
    mutationFn: () => {
      const body = { name: s?.name ?? name.trim().replace(/\s+/g, " "), aliases: s?.aliases ?? [], kind: "STAFF", monthly_salary: Number(salary) || 0, is_active: s?.is_active ?? true }
      return s ? put(`parties/${s.id}/`, body, token) : post("parties/", body, token)
    },
    onSuccess: () => onDone(),
    onError: (e) => setError(e instanceof ApiError && e.details.name ? `"${name.trim()}" is already in the list.` : errorText(e)),
  })
  const remove = useMutation({ mutationFn: () => del(`parties/${s!.id}/`, token), onSuccess: () => onDone(true), onError: (e) => setError(errorText(e)) })

  const submit = () => {
    if (!s && !name.trim()) return setError("Write a name.")
    if (Number(salary) > MAX_SALARY) return setError(`Enter at most ${inr(MAX_SALARY)}.`)
    setError("")
    save.mutate()
  }

  if (s && removing)
    return (
      <View className="gap-5">
        <View className="gap-1">
          <Text weight="light" className="text-[26px] leading-[32px] text-ink">{`Remove ${s.name}?`}</Text>
          <Text className="text-sm text-ink-muted">They&apos;ll be removed from the staff list. Their past attendance and payments stay in Entries, nothing is erased.</Text>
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
            {remove.isPending ? "Removing…" : "Yes, remove"}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(false), setError(""))} className="h-12 items-center justify-center rounded-full active:opacity-70">
          <Text className="text-base text-ink-muted">Keep them</Text>
        </Pressable>
      </View>
    )

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" numberOfLines={2} className="text-[26px] leading-[32px] text-ink">
          {s ? s.name : "New staff"}
        </Text>
        {s && <Text className="text-sm text-ink-muted">Change the monthly salary. Attendance and advance change only through entries.</Text>}
      </View>
      {!s && <Input accessibilityLabel="Name" placeholder="Like Mohan" value={name} onChangeText={(v) => (setName(v), setError(""))} maxLength={30} autoFocus invalid={!!error && !name.trim()} />}
      <View className="gap-2">
        <Text className="text-[13px] text-ink-muted">Salary (₹ / month)</Text>
        <Input accessibilityLabel="Salary (₹ / month)" value={salary} onChangeText={(v) => setSalary(v.replace(/\D/g, "").slice(0, 7))} keyboardType="number-pad" selectTextOnFocus autoFocus={!!s} />
      </View>
      <ErrorNote text={error} />
      <PrimaryButton label={s ? "Save" : "Add"} busyLabel="Saving…" busy={save.isPending} onPress={submit} />
      {s && (
        <Pressable accessibilityRole="button" onPress={() => (setRemoving(true), setError(""))} className="h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70">
          <TrashIcon size={16} color={tokens["red-ink"]} />
          <Text className="text-base text-red-ink">Remove from staff</Text>
        </Pressable>
      )}
    </View>
  )
}
