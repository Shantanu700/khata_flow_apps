import { useQueryClient } from "@tanstack/react-query"
import { Redirect, router } from "expo-router"
import type { ComponentType } from "react"
import { FlatList, Pressable, RefreshControl, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { BackIcon, CalendarCheckIcon, CoinsIcon, ListIcon, WalletIcon, WarningIcon } from "@/components/icons"
import { Dot, Rise, RoundButton, Skeleton, usePull } from "@/components/screen"
import { Text } from "@/components/text"
import { dayLabel, isoDay } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { markAllRead, openNotice, useInbox, type Notice } from "@/lib/push"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

const ICON: Record<string, ComponentType<{ size?: number; color?: string }>> = {
  LOW_STOCK: WarningIcon,
  ATTENDANCE: CalendarCheckIcon,
  DAY_SUMMARY: ListIcon,
  SALARY_DUE: WalletIcon,
  COLLECT_PAYMENTS: CoinsIcon,
}

/** The inbox: reminders and daily summaries, newest first. A tap marks one read and opens its screen. */
export default function Notifications() {
  const insets = useSafeAreaInsets()
  const { t } = useI18n()
  const qc = useQueryClient()
  const session = useSession((s) => s.session)
  const inbox = useInbox()
  const pull = usePull(inbox.refetch)
  if (!session) return <Redirect href="/" />

  const rows = inbox.data?.pages.flatMap((p) => p.results) ?? []
  const unread = inbox.data?.pages[0]?.unread ?? 0

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top + 10 }}>
      <Rise i={0} style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
        <View className="flex-row items-center justify-between">
          <RoundButton size={52} bg={tokens.surface} label={t("nav.back")} onPress={() => router.back()}>
            <BackIcon size={20} />
          </RoundButton>
          <Text className="text-xl text-ink">{t("notify.title")}</Text>
          <View className="size-[52px]" />
        </View>
        {unread > 0 && (
          <Pressable accessibilityRole="button" onPress={() => markAllRead(qc, session.token)} className="mt-3 self-end rounded-full bg-surface px-4 py-2.5 active:opacity-80">
            <Text weight="medium" className="text-sm text-lime">
              {t("notify.markAll")}
            </Text>
          </Pressable>
        )}
      </Rise>
      {inbox.isPending ? (
        <View className="gap-2.5 px-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width="100%" height={84} radius={24} color={tokens.surface} />
          ))}
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(n) => String(n.id)}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl {...pull} />}
          onEndReached={() => inbox.hasNextPage && !inbox.isFetchingNextPage && inbox.fetchNextPage()}
          ListEmptyComponent={<Text className="mt-16 px-6 text-center text-base text-ink-muted">{t("notify.empty")}</Text>}
          renderItem={({ item, index }) => (
            <Rise i={Math.min(index, 8) + 1}>
              <Row n={item} onPress={() => openNotice(qc, session.token, item)} />
            </Rise>
          )}
        />
      )}
    </View>
  )
}

function Row({ n, onPress }: { n: Notice; onPress: () => void }) {
  const { t } = useI18n()
  const Icon = ICON[n.kind] ?? ListIcon
  const unread = !n.read_at
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-start gap-3 rounded-[24px] bg-surface p-4 active:opacity-80">
      <View className="size-11 items-center justify-center rounded-full" style={{ backgroundColor: unread ? tokens.lime : tokens.raised }}>
        <Icon size={20} color={unread ? "#000" : tokens.ink} />
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text weight={unread ? "semibold" : "regular"} numberOfLines={1} className="shrink text-base text-ink">
            {t(`notify.${n.kind}.title`)}
          </Text>
          <View className="flex-row items-center gap-2">
            <Text className="text-xs text-ink-muted">{dayLabel(isoDay(new Date(n.created_at)))}</Text>
            {unread && <Dot color={tokens.lime} />}
          </View>
        </View>
        <Text className={`text-sm leading-5 ${unread ? "text-ink" : "text-ink-muted"}`}>{t(`notify.${n.kind}.body`, n.params)}</Text>
      </View>
    </Pressable>
  )
}
