import { useState } from "react"
import { Pressable, View } from "react-native"

import { Dot, Skeleton } from "@/components/screen"
import { Text } from "@/components/text"
import { daysAgo, dayLabel, inr } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import tokens from "../../tokens"

export type DayRow = { date: string; credit: number; payment: number }

const HEIGHT = 200

/** The web's 14-day chart: credit and payment bars per day on a ₹ scale. Touch has no hover, so tapping a day
 *  shows its two figures under the totals. */
export function ActivityChart({ days }: { days: DayRow[] | undefined }) {
  const { t } = useI18n()
  const [picked, setPicked] = useState<string | null>(null)
  if (!days)
    return (
      <View className="gap-5 rounded-[32px] bg-surface p-5">
        <Skeleton width={180} height={18} />
        <Skeleton width="100%" height={HEIGHT} radius={20} />
      </View>
    )

  const max = Math.max(1, ...days.flatMap((d) => [d.credit, d.payment]))
  const unit = 10 ** Math.floor(Math.log10(max))
  const step = Math.ceil(max / unit) > 5 ? unit * 2 : unit
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => top - i * step)
  const pct = (n: number) => (n / top) * 100
  const total = (k: "credit" | "payment") => days.reduce((a, d) => a + d[k], 0)
  const day = days.find((d) => d.date === picked)

  return (
    <View className="gap-5 rounded-[32px] bg-surface p-5">
      <View className="gap-4">
        <View>
          <Text className="text-xl text-ink">{t("chart.title")}</Text>
          <Text className="text-[15px] leading-[21px] text-ink-muted">{t("chart.sub")}</Text>
        </View>
        <View className="flex-row gap-2.5">
          <Total label={t("chart.credit")} value={inr(day ? day.credit : total("credit"))} color={tokens["chart-udhaar"]} />
          <Total label={t("chart.payment")} value={inr(day ? day.payment : total("payment"))} color={tokens["chart-vasooli"]} />
        </View>
        <Text className="text-[15px] leading-[21px] text-ink-muted">{day ? t("chart.showing", { day: dayLabel(day.date) }) : t("chart.tapHint")}</Text>
      </View>

      <View style={{ height: HEIGHT }}>
        <View pointerEvents="none" className="absolute inset-x-0 top-0 justify-between" style={{ bottom: 28 }}>
          {ticks.map((v) => (
            <View key={v} className="h-0 flex-row items-center gap-2">
              <View className="h-px flex-1" style={{ backgroundColor: v ? tokens.raised : tokens.hairline }} />
              <Text className="w-11 text-right text-[10px] text-ink-muted">{inr(v)}</Text>
            </View>
          ))}
        </View>
        <View className="flex-1 flex-row gap-0.5" style={{ marginRight: 52 }}>
          {days.map((d) => {
            const ago = daysAgo(d.date)
            const on = d.date === picked
            return (
              <Pressable
                key={d.date}
                accessibilityRole="button"
                accessibilityLabel={t("chart.day", { day: dayLabel(d.date), credit: inr(d.credit), payment: inr(d.payment) })}
                accessibilityState={{ selected: on }}
                onPress={() => setPicked(on ? null : d.date)}
                className="flex-1 items-center gap-2"
              >
                <View className={`w-full flex-1 flex-row items-end justify-center gap-0.5 rounded-xl px-px ${on ? "bg-raised/60" : ""}`}>
                  <Bar pct={pct(d.credit)} color={tokens["chart-udhaar"]} />
                  <Bar pct={pct(d.payment)} color={tokens["chart-vasooli"]} />
                  {!d.credit && !d.payment && <View className="mb-0.5 size-1.5 rounded-full bg-raised" />}
                </View>
                <View className={`h-5 min-w-5 items-center justify-center rounded-full px-1 ${ago === 0 ? "bg-lime" : ""}`}>
                  <Text className={`text-[11px] ${ago === 0 ? "text-black" : on ? "text-ink" : "text-ink-muted"}`}>{ago === 0 || ago % 2 === 0 || on ? Number(d.date.slice(8)) : ""}</Text>
                </View>
              </Pressable>
            )
          })}
        </View>
      </View>
    </View>
  )
}

function Bar({ pct, color }: { pct: number; color: string }) {
  if (!pct) return null
  return (
    <View style={{ height: `${pct}%`, backgroundColor: color, maxWidth: 8, minWidth: 3, borderTopLeftRadius: 99, borderTopRightRadius: 99, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} className="flex-1" />
  )
}

function Total({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View className="flex-1 rounded-3xl bg-raised px-4 py-2.5">
      <Text weight="light" numberOfLines={1} adjustsFontSizeToFit className="text-2xl text-ink">
        {value}
      </Text>
      <View className="flex-row items-center gap-1.5">
        <Dot color={color} />
        <Text numberOfLines={1} className="shrink text-xs text-ink-muted">
          {label}
        </Text>
      </View>
    </View>
  )
}
