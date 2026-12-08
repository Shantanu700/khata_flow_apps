import { useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { Redirect, router, useLocalSearchParams } from "expo-router"
import { useCallback, useState } from "react"
import { Pressable, RefreshControl, ScrollView, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { BackIcon, ChevronIcon, PencilIcon } from "@/components/icons"
import { Dot, Rise, RoundButton, Skeleton, usePull } from "@/components/screen"
import { Sheet } from "@/components/sheet"
import { ADVANCE, DayDot, DayPicker, Face, MARK_LABEL, PRESENT, SALARY, StaffForm, dueLabel, editFrom, refreshStaff, useSetDay, type DayMark } from "@/components/staff"
import { Text } from "@/components/text"
import { get, type Page, type Staff, type StaffEntry, type StaffMonth } from "@/lib/api"
import { dayLabel, inr, isoDay, monthLabel } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

type Mark = DayMark | "none" | "future"
const KIND: Record<StaffEntry["kind"], { label: string; dot: string }> = {
  STAFF_ADVANCE: { label: "Advance", dot: ADVANCE },
  SALARY_PAID: { label: "Salary", dot: SALARY },
  REVERSAL: { label: "Undo", dot: tokens.hairline },
}
const SOURCE: Record<string, string> = { AUDIO: "Spoken", TEXT: "Typed" }
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
const CELL = 30

function Tile({ value, label, paper }: { value?: string; label?: string; paper?: boolean }) {
  return (
    <View className={`flex-1 gap-0.5 rounded-3xl px-4 py-3 ${paper ? "bg-paper" : "bg-surface"}`}>
      {value === undefined ? (
        <>
          <Skeleton width={80} height={22} radius={10} style={{ marginVertical: 4 }} />
          <Skeleton width={100} height={10} />
        </>
      ) : (
        <>
          <Text weight="light" numberOfLines={1} adjustsFontSizeToFit className={`text-2xl ${paper ? "text-black" : "text-ink"}`}>
            {value}
          </Text>
          <Text numberOfLines={1} className={`text-xs ${paper ? "text-[#434343]" : "text-ink-muted"}`}>
            {label}
          </Text>
        </>
      )}
    </View>
  )
}

/** One calendar day: its number on the mark's colour, a lime ring on today. Days from the 1st of last month up to
 *  today can be changed. */
function Day({ day, iso, mark, today, onPress }: { day: number; iso: string; mark: Mark; today: boolean; onPress?: () => void }) {
  const fill = mark === "present" || mark === "half" || mark === "absent"
  const label = `${dayLabel(iso)}, ${mark === "future" ? "" : MARK_LABEL[mark]}`
  return (
    <View style={{ width: `${100 / 7}%` }} className="items-center py-1">
      <Pressable
        accessibilityRole={onPress ? "button" : "text"}
        accessibilityLabel={onPress ? `${label}. Change.` : label}
        disabled={!onPress}
        onPress={onPress}
        style={{ width: CELL + 6, height: CELL + 6, borderColor: today ? tokens.lime : "transparent" }}
        className="items-center justify-center rounded-full border active:opacity-70"
      >
        {fill ? (
          <DayDot mark={mark} ground={tokens.raised} style={{ width: CELL, height: CELL, position: "absolute" }} />
        ) : (
          <View style={{ width: CELL, height: CELL, position: "absolute" }} className={`rounded-full ${mark === "none" ? "border border-dashed border-hairline" : ""}`} />
        )}
        <Text className={`text-[13px] ${mark === "present" || mark === "half" ? "text-black" : mark === "absent" ? "text-ink" : "text-ink-muted"} ${mark === "future" ? "opacity-40" : ""}`}>{day}</Text>
      </Pressable>
    </View>
  )
}

function Legend({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      {children}
      <Text className="text-xs text-ink-muted">{label}</Text>
    </View>
  )
}

/** A staff member's full account for one month: the figures, the attendance calendar, and the advances and salary. */
export default function StaffAccount() {
  const insets = useSafeAreaInsets()
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const today = isoDay()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [y, m] = month.split("-").map(Number)
  const first = `${month}-01`
  const last = isoDay(new Date(y, m, 0))

  const person = useQuery({
    queryKey: ["staffOne", id],
    queryFn: () => get<Staff>(`parties/${id}/`, token),
    enabled: !!token,
    // The list already has them, so the header shows at once.
    placeholderData: () =>
      qc
        .getQueriesData<InfiniteData<Page<Staff>>>({ queryKey: ["staff"] })
        .flatMap(([, d]) => d?.pages.flatMap((p) => p.results) ?? [])
        .find((s) => s.id === id),
  })
  const data = useQuery({ queryKey: ["staffMonth", id, month], queryFn: () => get<StaffMonth>(`parties/${id}/month/?month=${month}`, token), enabled: !!token })
  const moves = useQuery({
    queryKey: ["staffMoves", id, month],
    queryFn: () => get<Page<StaffEntry>>(`entries/?party=${id}&kind=STAFF_ADVANCE,SALARY_PAID,REVERSAL&date_from=${first}&date_to=${last}&page_size=100`, token),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([person.refetch(), data.refetch(), moves.refetch()]))
  const setDay = useSetDay(token)

  type Form = { mode: "day"; on: string; current: DayMark } | { mode: "edit" }
  const [form, setForm] = useState<(Form & { n: number }) | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const open = (f: Form) => (setForm({ ...f, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))

  if (!token) return <Redirect href="/" />

  const s = person.data
  const joined = s?.created_at.slice(0, 10) ?? first
  const since = [joined, s?.first_entry_on ?? joined].sort()[0]
  const present = new Set(data.data?.present_days ?? [])
  const half = new Set(data.data?.half_days ?? [])
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
    const iso = isoDay(new Date(y, m - 1, i + 1))
    const mark: Mark = iso > today ? "future" : present.has(iso) ? (half.has(iso) ? "half" : "present") : iso < joined ? "none" : "absent"
    return { day: i + 1, iso, mark }
  })
  const recorded = days.filter((d) => d.mark === "present" || d.mark === "half" || d.mark === "absent").length
  const step = (by: number) => {
    const d = new Date(y, m - 1 + by, 1)
    setMonth(isoDay(d).slice(0, 7))
  }
  const t = data.data
  const rows = moves.data?.results ?? []
  const from = editFrom()

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24, paddingHorizontal: 16, gap: 16 }} refreshControl={<RefreshControl {...pull} />}>
        <Rise i={0}>
          <View className="flex-row items-center justify-between">
            <RoundButton size={52} bg={tokens.surface} label="All staff" onPress={() => router.back()}>
              <BackIcon size={20} />
            </RoundButton>
            {s && (
              <RoundButton size={52} bg={tokens.surface} label={`Edit ${s.name}`} onPress={() => open({ mode: "edit" })}>
                <PencilIcon size={18} />
              </RoundButton>
            )}
          </View>
        </Rise>

        <Rise i={1}>
          <View className="flex-row items-center gap-3.5">
            {s ? <Face s={s} size={56} token={token} bg={tokens.surface} /> : <Skeleton width={56} height={56} />}
            <View className="flex-1 gap-1">
              {s ? (
                <>
                  <Text weight="light" numberOfLines={1} className="text-[28px] leading-[34px] text-ink">
                    {s.name}
                  </Text>
                  <Text className="text-sm text-ink-muted">{`Salary ${inr(s.monthly_salary ?? 0)} / month`}</Text>
                </>
              ) : (
                <>
                  <Skeleton width={120} height={22} />
                  <Skeleton width={150} height={12} />
                </>
              )}
            </View>
          </View>
        </Rise>

        <Rise i={2}>
          <View accessibilityLabel="Pick month" className="h-[52px] flex-row items-center justify-between rounded-full bg-surface p-1.5">
            <MonthButton label="Previous month" disabled={month <= since.slice(0, 7)} onPress={() => step(-1)}>
              <BackIcon size={16} color="#000" />
            </MonthButton>
            <Text accessibilityLiveRegion="polite" className="text-base text-ink">
              {monthLabel(month)}
            </Text>
            <MonthButton label="Next month" disabled={month >= today.slice(0, 7)} onPress={() => step(1)}>
              <ChevronIcon size={16} color="#000" />
            </MonthButton>
          </View>
        </Rise>

        <Rise i={3}>
          <View className="gap-2.5">
            <View className="flex-row gap-2.5">
              <Tile value={t && `${t.days_present} days`} label={recorded ? `attendance · ${recorded} days recorded` : "attendance · no record"} />
              <Tile value={t && inr(t.advances)} label="advance this month" />
            </View>
            <View className="flex-row gap-2.5">
              <Tile value={t && inr(t.earned)} label="earned so far" />
              <Tile value={t && inr(t.due)} label={dueLabel(t?.due ?? 0)} paper />
            </View>
          </View>
        </Rise>

        <Rise i={4}>
          <View className="gap-3 rounded-[28px] bg-surface p-4">
            <View className="flex-row items-baseline justify-between px-1">
              <Text className="text-base text-ink">Attendance</Text>
              {t ? <Text className="text-sm text-ink-muted">{`${t.days_present} / ${recorded} days`}</Text> : <Skeleton width={70} height={12} />}
            </View>
            <View className="flex-row flex-wrap">
              {WEEKDAYS.map((w) => (
                <Text key={w} style={{ width: `${100 / 7}%` }} className="pb-1 text-center text-[11px] text-ink-muted">
                  {w}
                </Text>
              ))}
              {lead > 0 && <View style={{ width: `${(100 / 7) * lead}%` }} />}
              {days.map((d) =>
                t ? (
                  <Day key={d.iso} {...d} today={d.iso === today} onPress={s && d.iso >= from && d.mark !== "future" ? () => open({ mode: "day", on: d.iso, current: d.mark as DayMark }) : undefined} />
                ) : (
                  <View key={d.iso} style={{ width: `${100 / 7}%` }} className="items-center py-1">
                    <Skeleton width={CELL} height={CELL} />
                  </View>
                ),
              )}
            </View>
            <View className="flex-row flex-wrap gap-4 px-1">
              <Legend label="Present">
                <Dot color={PRESENT} />
              </Legend>
              <Legend label="Half day">
                <DayDot mark="half" ground={tokens.raised} style={{ width: 8, height: 8 }} />
              </Legend>
              <Legend label="Absent">
                <Dot color={tokens.raised} />
              </Legend>
              <Legend label="No record">
                <View className="size-2 rounded-full border border-dashed border-ink-muted" />
              </Legend>
            </View>
          </View>
        </Rise>

        <Rise i={5}>
          <View className="gap-1.5">
            <Text className="mb-1.5 text-sm text-ink-muted">This month&apos;s account</Text>
            {moves.isPending ? (
              [0, 1].map((i) => (
                <View key={i} className="gap-2 rounded-[18px] bg-surface px-4 py-3.5">
                  <Skeleton width={80} height={13} />
                  <Skeleton width={140} height={10} />
                </View>
              ))
            ) : rows.length === 0 ? (
              <Text className="rounded-[18px] bg-surface px-4 py-5 text-sm text-ink-muted">No advance or salary this month.</Text>
            ) : (
              rows.map((e, i) => {
                const undo = e.kind === "REVERSAL"
                const meta = [`#${e.id}`, dayLabel(e.occurred_on), SOURCE[e.voice_command_input_mode] ?? "By hand", e.is_reversed ? "undone" : undo ? `entry #${e.reverses} undone` : ""]
                return (
                  <Animated.View
                    key={e.id}
                    entering={FadeInDown.delay(i * STAGGER)
                      .duration(ENTER.duration)
                      .easing(ENTER.easing)}
                  >
                    <View className={`flex-row items-center gap-3 rounded-[18px] bg-surface px-4 py-3 ${e.is_reversed || undo ? "opacity-50" : ""}`}>
                      <View className="flex-1 gap-px">
                        <View className="flex-row items-center gap-1.5">
                          <View className="size-[7px] rounded-full" style={{ backgroundColor: KIND[e.kind].dot }} />
                          <Text weight="medium" className="text-sm text-ink">
                            {KIND[e.kind].label}
                          </Text>
                        </View>
                        <Text numberOfLines={1} className="text-xs text-ink-muted">
                          {meta.filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Text weight="light" className={`text-[15px] text-ink ${e.is_reversed ? "line-through" : ""}`}>
                        {undo ? `#${e.reverses}` : inr(e.amount ?? 0)}
                      </Text>
                    </View>
                  </Animated.View>
                )
              })
            )}
          </View>
        </Rise>
      </ScrollView>

      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form?.mode === "day" && s && <DayPicker key={form.n} name={s.name} on={form.on} current={form.current} onPick={(mark) => (setDay(s, form.on, mark), closeSheet())} />}
        {form?.mode === "edit" && s && (
          <StaffForm
            key={form.n}
            s={s}
            token={token}
            onDone={(removed) => {
              refreshStaff(qc, id)
              closeSheet()
              if (removed) router.back()
            }}
          />
        )}
      </Sheet>
    </View>
  )
}

function MonthButton({ label, disabled, onPress, children }: { label: string; disabled: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="size-10 items-center justify-center rounded-full bg-lime active:opacity-80 disabled:opacity-40"
    >
      {children}
    </Pressable>
  )
}
