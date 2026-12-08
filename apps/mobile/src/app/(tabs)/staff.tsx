import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { Redirect, router } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { FlatList, Pressable, RefreshControl, useWindowDimensions, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Input } from "@/components/form"
import { CalendarCheckIcon, CheckIcon, CloseIcon, CoinsIcon, PlusIcon, SearchIcon, WalletIcon } from "@/components/icons"
import { Rise, RoundButton, Skeleton, tabButtonSize, usePull, useTabBar } from "@/components/screen"
import { Segmented } from "@/components/segmented"
import { Sheet } from "@/components/sheet"
import { ADVANCE, DayDot, DayPicker, MARK_LABEL, Face, PayForm, SALARY, StaffForm, dueLabel, dueOf, lastDays, refreshStaff, salaryLeft, useMarkToday, useSetDay, type DayMark, type Money } from "@/components/staff"
import { Text } from "@/components/text"
import { get, type Page, type Staff, type Summary } from "@/lib/api"
import { dayLabel, inr } from "@/lib/format"
import { ENTER, STAGGER } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../../tokens"

const PAGE = 20
type Show = "all" | "yes" | "no"
const SHOW = [
  { value: "all", label: "All" },
  { value: "yes", label: "Took advance" },
  { value: "no", label: "No advance" },
] as const

const markOf = (s: Staff, iso: string): DayMark => (!s.attendance_14d?.includes(iso) ? "absent" : s.half_days_14d?.includes(iso) ? "half" : "present")

/** One staff member: the due after advance, what's gone out of this month's salary, the last 14 days, and the
 *  day's three actions. The card opens their full account. */
function StaffCard({
  s,
  token,
  marking,
  onOpen,
  onDay,
  onMark,
  onPay,
}: {
  s: Staff
  token: string
  marking: boolean
  onOpen: () => void
  onDay: (on: string, current: DayMark) => void
  onMark: () => void
  onPay: (kind: Money) => void
}) {
  const due = dueOf(s)
  const left = salaryLeft(s)
  const salary = s.monthly_salary ?? 0
  const advances = s.staff_due?.advances ?? 0
  const paid = s.staff_due?.salary_paid ?? 0
  const days = lastDays(14)
  const here = s.present_today !== null
  const present = (s.attendance_14d?.length ?? 0) - (s.half_days_14d?.length ?? 0) / 2
  // What has gone out of this month's salary: advance, then salary paid, as one rounded fill.
  const part = (n: number) => (salary > 0 ? Math.min(100, (n / salary) * 100) : 0)

  return (
    <View className="gap-4 rounded-[32px] bg-surface p-5">
      <Pressable accessibilityRole="button" accessibilityLabel={`${s.name}'s full account`} onPress={onOpen} className="flex-row items-center gap-3 active:opacity-80">
        <Face s={s} size={44} token={token} />
        <View className="flex-1">
          <Text numberOfLines={1} className="text-xl text-ink">
            {s.name}
          </Text>
          <Text numberOfLines={1} className="text-[13px] text-ink-muted">{`${inr(salary)} / month`}</Text>
        </View>
        <View className="items-end">
          <Text weight="light" className={`text-[26px] leading-[30px] ${due < 0 ? "text-red-ink" : "text-ink"}`}>
            {inr(due)}
          </Text>
          <Text className="text-xs text-ink-muted">{dueLabel(due)}</Text>
        </View>
      </Pressable>

      <View className="gap-2">
        {(advances > 0 || paid > 0) && (
          <View className="flex-row flex-wrap gap-x-4 gap-y-1">
            {advances > 0 && <Given color={ADVANCE} text={`${inr(advances)} advance given`} />}
            {paid > 0 && <Given color={SALARY} text={`${inr(paid)} salary paid`} />}
          </View>
        )}
        <View accessible={false} className="h-2 flex-row overflow-hidden rounded-full bg-canvas">
          <View style={{ width: `${part(advances)}%`, backgroundColor: ADVANCE }} />
          <View style={{ width: `${Math.min(part(paid), 100 - part(advances))}%`, backgroundColor: SALARY }} />
        </View>
      </View>

      <View className="gap-2">
        <View className="flex-row justify-between">
          <Text className="text-xs text-ink-muted">Last 14 days</Text>
          <Text className="text-xs text-ink-muted">{`${present} / 14 days`}</Text>
        </View>
        <View accessibilityLabel="Attendance, last 14 days" className="flex-row gap-1">
          {days.map((iso, i) => {
            const mark = markOf(s, iso)
            return (
              <Pressable key={iso} accessibilityRole="button" accessibilityLabel={`${dayLabel(iso)}, ${MARK_LABEL[mark]}. Change.`} onPress={() => onDay(iso, mark)} hitSlop={{ top: 8, bottom: 8 }} className="flex-1">
                <DayDot mark={mark} ground={tokens.canvas} today={i === 13} style={{ height: 22 }} />
              </Pressable>
            )
          })}
        </View>
      </View>

      <View className="flex-row gap-2">
        <Action
          label={here ? "Present" : "Attendance"}
          a11y={here ? "Remove today's attendance" : "Mark today's attendance"}
          pressed={here}
          disabled={marking}
          onPress={onMark}
          className={here ? "border-[1.5px] border-lime bg-transparent" : "bg-lime"}
          dark={!here}
          wide
          Icon={here ? CheckIcon : CalendarCheckIcon}
        />
        <Action label="Advance" a11y={left <= 0 ? "This month's full salary is paid" : "Gave advance"} disabled={left <= 0} onPress={() => onPay("STAFF_ADVANCE")} className="bg-raised" Icon={CoinsIcon} />
        <Action label="Salary" a11y={left <= 0 ? "This month's full salary is paid" : "Paid salary"} disabled={left <= 0} onPress={() => onPay("SALARY_PAID")} className="bg-raised" Icon={WalletIcon} />
      </View>
    </View>
  )
}

function Given({ color, text }: { color: string; text: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="size-2 rounded-full" style={{ backgroundColor: color }} />
      <Text className="text-[13px] text-ink">{text}</Text>
    </View>
  )
}

function Action({
  label,
  a11y,
  pressed,
  disabled,
  onPress,
  className,
  dark,
  wide,
  Icon,
}: {
  label: string
  a11y: string
  pressed?: boolean
  disabled?: boolean
  onPress: () => void
  className: string
  dark?: boolean
  /** Attendance: the longest word, so a little more of the row. */
  wide?: boolean
  Icon: typeof CheckIcon
}) {
  const color = dark ? "#000000" : tokens.ink
  // Below 380dp the icons go, so the three words stay whole.
  const icon = useWindowDimensions().width >= 380
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled, selected: pressed }}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: wide ? 1.3 : 1 }}
      className={`h-11 flex-row items-center justify-center gap-1.5 rounded-full px-2 active:opacity-80 disabled:opacity-40 ${className}`}
    >
      {icon && <Icon size={16} color={color} />}
      <Text numberOfLines={1} className="shrink text-[13px]" style={{ color }}>
        {label}
      </Text>
    </Pressable>
  )
}

function CardSkeleton() {
  return (
    <View className="gap-4 rounded-[32px] bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <Skeleton width={44} height={44} />
        <View className="flex-1 gap-2">
          <Skeleton width={90} height={16} />
          <Skeleton width={70} height={11} />
        </View>
        <Skeleton width={80} height={24} radius={10} />
      </View>
      <Skeleton width="100%" height={8} />
      <Skeleton width="100%" height={22} />
      <View className="flex-row gap-2">
        {[0, 1, 2].map((i) => (
          <View key={i} className="flex-1">
            <Skeleton width="100%" height={44} />
          </View>
        ))}
      </View>
    </View>
  )
}

export default function StaffScreen() {
  const insets = useSafeAreaInsets()
  const width = useWindowDimensions().width
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const [show, setShow] = useState<Show>("all")
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])

  const summary = useQuery({ queryKey: ["summary"], queryFn: () => get<Summary>("summary/", token), enabled: !!token, staleTime: 5 * 60_000 })
  const list = useInfiniteQuery({
    queryKey: ["staff", q, show],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ kind: "STAFF", ordering: "name", page: String(pageParam), page_size: String(PAGE) })
      if (q) params.set("q", q)
      if (show !== "all") params.set("advance", show)
      return get<Page<Staff>>(`parties/?${params}`, token)
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const pull = usePull(() => Promise.all([summary.refetch(), list.refetch()]))
  const setDay = useSetDay(token)
  const mark = useMarkToday(token)

  // The sheet keeps its last form while it slides away; `n` gives each opening a fresh one.
  type Form = { mode: "pay"; s: Staff; kind: Money } | { mode: "day"; s: Staff; on: string; current: DayMark } | { mode: "new" }
  const [form, setForm] = useState<(Form & { n: number }) | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const open = (f: Form) => (setForm({ ...f, n: (form?.n ?? 0) + 1 }), setSheetOpen(true))
  const done = () => (refreshStaff(qc), closeSheet())
  useEffect(() => {
    useTabBar.setState({ hidden: sheetOpen })
    return () => useTabBar.setState({ hidden: false })
  }, [sheetOpen])

  if (!token) return <Redirect href="/" />

  const rows = list.data?.pages.flatMap((pg) => pg.results) ?? []
  const dues = summary.data?.staff_dues
  const owed = (dues ?? []).reduce((a, d) => a + Math.max(0, d.due), 0)
  const closeSearch = () => (setSearching(false), setQuery(""))

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-[14px] px-4 pb-3.5" style={{ paddingTop: insets.top + 10 }}>
        <Rise i={0}>
          <View className="flex-row items-end justify-between gap-3 pt-1">
            <View className="shrink">
              <Text weight="light" className="text-[34px] leading-[39px] tracking-[-0.34px] text-ink">
                Staff
              </Text>
              {dues ? (
                <Text className="mt-1 text-[17px] text-ink-muted">{`${dues.length} ${dues.length === 1 ? "person" : "people"} · ${inr(owed)} due`}</Text>
              ) : (
                <Skeleton width={150} height={14} style={{ marginTop: 9, marginBottom: 5 }} />
              )}
            </View>
            <View className="flex-row gap-1.5">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={searching ? "Close search" : "Search staff"}
                onPress={searching ? closeSearch : () => setSearching(true)}
                className="size-12 items-center justify-center rounded-full border border-raised active:opacity-80"
              >
                {searching ? <CloseIcon size={18} /> : <SearchIcon size={18} />}
              </Pressable>
              <RoundButton size={48} bg={tokens.surface} label="New staff" onPress={() => open({ mode: "new" })}>
                <PlusIcon size={18} />
              </RoundButton>
            </View>
          </View>
        </Rise>
        {searching ? (
          <Input placeholder="Search name" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" className="h-12" />
        ) : (
          <Rise i={1}>
            <View className="self-start">
              <Segmented label="Show" options={SHOW} value={show} onChange={setShow} />
            </View>
          </Rise>
        )}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(s) => `${q}|${show}|${s.id}`}
        renderItem={({ item, index }) => (
          <Animated.View
            entering={FadeInDown.delay(index < 6 ? (index + 2) * STAGGER : 0)
              .duration(ENTER.duration)
              .easing(ENTER.easing)}
          >
            <StaffCard
              s={item}
              token={token}
              marking={mark.isPending && mark.variables?.id === item.id}
              onOpen={() => router.push({ pathname: "/staff/[id]", params: { id: item.id } })}
              onDay={(on, current) => open({ mode: "day", s: item, on, current })}
              onMark={() => mark.mutate(item)}
              onPay={(kind) => open({ mode: "pay", s: item, kind })}
            />
          </Animated.View>
        )}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={
          list.isPending ? (
            <View className="gap-2.5">
              <CardSkeleton />
              <CardSkeleton />
            </View>
          ) : list.isError ? (
            <Pressable onPress={() => list.refetch()} className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
              <Text className="text-sm text-red-ink">Couldn&apos;t load. Tap to retry.</Text>
            </Pressable>
          ) : (
            <Text className="py-6 text-center text-[15px] text-ink-muted">{q || show !== "all" ? "No staff found." : "No staff yet. Add one with +."}</Text>
          )
        }
        ListFooterComponent={
          list.hasNextPage ? (
            <View className="pt-2.5">
              <CardSkeleton />
            </View>
          ) : undefined
        }
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        // The last card clears the floating tab bar.
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12 + tabButtonSize(width) + 12 + 16 }}
        refreshControl={<RefreshControl {...pull} />}
      />

      <Sheet open={sheetOpen} onClose={closeSheet}>
        {form?.mode === "pay" && <PayForm key={form.n} s={form.s} kind={form.kind} token={token} onDone={done} />}
        {form?.mode === "new" && <StaffForm key={form.n} s={null} token={token} onDone={done} />}
        {form?.mode === "day" && <DayPicker key={form.n} name={form.s.name} on={form.on} current={form.current} onPick={(m) => (setDay(form.s, form.on, m), closeSheet())} />}
      </Sheet>
    </View>
  )
}
