import { useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { Redirect, router, useLocalSearchParams } from "expo-router"
import { useCallback, useState } from "react"
import { Pressable, RefreshControl, ScrollView, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { BackIcon, ChevronIcon, PencilIcon } from "@/components/icons"
import { Dot, Rise, RoundButton, Skeleton, usePull } from "@/components/screen"
import { Sheet } from "@/components/sheet"
import { ADVANCE, DayDot, DayMenu, Face, MARK_LABEL, PRESENT, SALARY, StaffForm, dueLabel, editFrom, refreshStaff, useSetDay, type DayMark } from "@/components/staff"
import { Text } from "@/components/text"
import { get, type Page, type Staff, type StaffEntry, type StaffMonth } from "@/lib/api"
import { dayLabel, inr, isoDay, monthLabel } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { sourceOf } from "@/lib/entry"
import { tr, useI18n } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

type Mark = DayMark | "none" | "future"
const DOT: Record<StaffEntry["kind"], string> = { STAFF_ADVANCE: ADVANCE, SALARY_PAID: SALARY, REVERSAL: tokens.hairline }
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
function Day({ day, iso, mark, today, onPick }: { day: number; iso: string; mark: Mark; today: boolean; onPick?: (mark: DayMark) => void }) {
  const fill = mark === "present" || mark === "half" || mark === "absent"
  const label = `${dayLabel(iso)}, ${mark === "future" ? "" : MARK_LABEL[mark]}`
  const style = { width: CELL + 6, height: CELL + 6, borderColor: today ? tokens.lime : "transparent" }
  const className = "items-center justify-center rounded-full border active:opacity-70"
  const face = (
    <>
      {fill ? (
        <DayDot mark={mark} ground={tokens.raised} style={{ width: CELL, height: CELL, position: "absolute" }} />
      ) : (
        <View style={{ width: CELL, height: CELL, position: "absolute" }} className={`rounded-full ${mark === "none" ? "border border-dashed border-hairline" : ""}`} />
      )}
      <Text className={`text-[13px] ${mark === "present" || mark === "half" ? "text-black" : mark === "absent" ? "text-ink" : "text-ink-muted"} ${mark === "future" ? "opacity-40" : ""}`}>{day}</Text>
    </>
  )
  return (
    <View style={{ width: `${100 / 7}%` }} className="items-center py-1">
      {onPick ? (
        <DayMenu on={iso} current={mark as DayMark} onPick={onPick} label={label} style={style} className={className}>
          {face}
        </DayMenu>
      ) : (
        <View accessibilityLabel={label} style={style} className={className}>
          {face}
        </View>
      )}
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
  useI18n() // re-render when the language changes; `t` here is the month's figures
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

  type Form = { mode: "edit" }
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
            <RoundButton size={52} bg={tokens.surface} label={tr("staff.back")} onPress={() => router.back()}>
              <BackIcon size={20} />
            </RoundButton>
            {s && (
              <RoundButton size={52} bg={tokens.surface} label={tr("form.edit", { name: s.name })} onPress={() => open({ mode: "edit" })}>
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
                  <Text className="text-sm text-ink-muted">{tr("staff.salaryLine", { salary: inr(s.monthly_salary ?? 0) })}</Text>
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
          <View accessibilityLabel={tr("staff.pickMonth")} className="h-[52px] flex-row items-center justify-between rounded-full bg-surface p-1.5">
            <MonthButton label={tr("range.prevMonth")} disabled={month <= since.slice(0, 7)} onPress={() => step(-1)}>
              <BackIcon size={16} color="#000" />
            </MonthButton>
            <Text accessibilityLiveRegion="polite" className="text-base text-ink">
              {monthLabel(month)}
            </Text>
            <MonthButton label={tr("range.nextMonth")} disabled={month >= today.slice(0, 7)} onPress={() => step(1)}>
              <ChevronIcon size={16} color="#000" />
            </MonthButton>
          </View>
        </Rise>

        <Rise i={3}>
          <View className="gap-2.5">
            <View className="flex-row gap-2.5">
              <Tile value={t && tr("staff.days", { count: t.days_present })} label={recorded ? tr("staff.recorded", { count: recorded }) : tr("staff.noRecord")} />
              <Tile value={t && inr(t.advances)} label={tr("staff.advanceMonth")} />
            </View>
            <View className="flex-row gap-2.5">
              <Tile value={t && inr(t.earned)} label={tr("staff.earned")} />
              <Tile value={t && inr(t.due)} label={dueLabel(t?.due ?? 0)} paper />
            </View>
          </View>
        </Rise>

        <Rise i={4}>
          <View className="gap-3 rounded-[28px] bg-surface p-4">
            <View className="flex-row items-baseline justify-between px-1">
              <Text className="text-base text-ink">{tr("staff.attendance")}</Text>
              {t ? <Text className="text-sm text-ink-muted">{tr("staff.presentOf", { present: t.days_present, count: recorded })}</Text> : <Skeleton width={70} height={12} />}
            </View>
            <View className="flex-row flex-wrap">
              {tr("weekday.short")
                .split(",")
                .map((w) => (
                  <Text key={w} style={{ width: `${100 / 7}%` }} className="pb-1 text-center text-[11px] text-ink-muted">
                    {w}
                  </Text>
                ))}
              {lead > 0 && <View style={{ width: `${(100 / 7) * lead}%` }} />}
              {days.map((d) =>
                t ? (
                  <Day key={d.iso} {...d} today={d.iso === today} onPick={s && d.iso >= from && d.mark !== "future" ? (mark) => setDay(s, d.iso, mark) : undefined} />
                ) : (
                  <View key={d.iso} style={{ width: `${100 / 7}%` }} className="items-center py-1">
                    <Skeleton width={CELL} height={CELL} />
                  </View>
                ),
              )}
            </View>
            <View className="flex-row flex-wrap gap-4 px-1">
              <Legend label={MARK_LABEL.present}>
                <Dot color={PRESENT} />
              </Legend>
              <Legend label={MARK_LABEL.half}>
                <DayDot mark="half" ground={tokens.raised} style={{ width: 8, height: 8 }} />
              </Legend>
              <Legend label={MARK_LABEL.absent}>
                <Dot color={tokens.raised} />
              </Legend>
              <Legend label={MARK_LABEL.none}>
                <View className="size-2 rounded-full border border-dashed border-ink-muted" />
              </Legend>
            </View>
          </View>
        </Rise>

        <Rise i={5}>
          <View className="gap-1.5">
            <Text className="mb-1.5 text-sm text-ink-muted">{tr("staff.monthAccount")}</Text>
            {moves.isPending ? (
              [0, 1].map((i) => (
                <View key={i} className="gap-2 rounded-[18px] bg-surface px-4 py-3.5">
                  <Skeleton width={80} height={13} />
                  <Skeleton width={140} height={10} />
                </View>
              ))
            ) : rows.length === 0 ? (
              <Text className="rounded-[18px] bg-surface px-4 py-5 text-[15px] leading-[21px] text-ink-muted">{tr("staff.monthNone")}</Text>
            ) : (
              rows.map((e, i) => {
                const undo = e.kind === "REVERSAL"
                const meta = [`#${e.id}`, dayLabel(e.occurred_on), sourceOf(e.voice_command_input_mode) ?? tr("src.MANUAL"), e.is_reversed ? tr("entry.undone") : undo ? tr("entry.undid", { id: e.reverses }) : ""]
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
                          <View className="size-[7px] rounded-full" style={{ backgroundColor: DOT[e.kind] }} />
                          <Text weight="medium" className="text-sm text-ink">
                            {tr(`kind.${e.kind}`)}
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
