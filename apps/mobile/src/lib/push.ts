import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query"
import * as Notifications from "expo-notifications"
import { AndroidImportance } from "expo-notifications"
import { router, useRootNavigationState, type Href } from "expo-router"
import { useEffect } from "react"
import { AppState } from "react-native"

import { get, put, type Page } from "@/lib/api"
import { tr } from "@/lib/i18n"
import { useSession } from "@/lib/session"

/** An inbox row from GET /api/v1/notifications/. Its words are notify.<kind>.title/body filled with params;
 *  target is the screen it opens, e.g. /customer/12. */
export type Notice = { id: number; kind: string; params: Record<string, string>; target: string; read_at: string | null; created_at: string }
type Inbox = InfiniteData<Page<Notice> & { unread: number }, number>

const KEY = ["notifications"]

/** The inbox, newest first; pages[0].unread is the bell's count. */
export function useInbox() {
  const token = useSession((s) => s.session?.token)
  return useInfiniteQuery({
    queryKey: KEY,
    queryFn: ({ pageParam }) => get<Page<Notice> & { unread: number }>(`notifications/?page=${pageParam}`, token!),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled: !!token,
  })
}

/** Shift the bell's count (and the rows' read state) at once. A fetch already under way is dropped, so it
 *  can't bring back the old count; callers refetch once their write is done. */
function adjust(qc: QueryClient, by: number, read?: (n: Notice) => boolean) {
  void qc.cancelQueries({ queryKey: KEY })
  qc.setQueryData<Inbox>(KEY, (old) => {
    if (!old) return old
    const now = new Date().toISOString()
    const pages = old.pages.map((p, i) => ({
      ...p,
      unread: i === 0 ? Math.max(0, p.unread + by) : p.unread,
      results: read ? p.results.map((n) => (!n.read_at && read(n) ? { ...n, read_at: now } : n)) : p.results,
    }))
    return { ...old, pages }
  })
}

const refetch = (qc: QueryClient) => qc.invalidateQueries({ queryKey: KEY })

export function markRead(qc: QueryClient, token: string, n: Pick<Notice, "id" | "read_at">) {
  if (n.read_at) return
  adjust(qc, -1, (row) => row.id === n.id)
  put(`notifications/${n.id}/read/`, {}, token)
    .catch(() => {})
    .finally(() => refetch(qc))
}

export function markAllRead(qc: QueryClient, token: string) {
  adjust(qc, -Infinity, () => true)
  put("notifications/read-all/", {}, token)
    .catch(() => {})
    .finally(() => refetch(qc))
}

/** Open a notification's screen, marking it read. */
export function openNotice(qc: QueryClient, token: string, n: Pick<Notice, "id" | "read_at" | "target">) {
  markRead(qc, token, n)
  router.push(n.target as Href)
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

async function register(token: string) {
  // Android 13+ shows the permission prompt only once a channel exists; the API sends to this one.
  await Notifications.setNotificationChannelAsync("default", { name: tr("notify.title"), importance: AndroidImportance.HIGH })
  const { granted } = await Notifications.requestPermissionsAsync()
  if (!granted) return
  const device = await Notifications.getDevicePushTokenAsync()
  await put("notifications/devices/", { token: device.data, platform: "ANDROID" }, token)
}

const opened = new Set<string>()

/** Mounted once while signed in: registers this phone for pushes, keeps the bell's count live, and opens the
 *  screen of a tapped notification (also one tapped while the app was closed). */
export function usePush() {
  const qc = useQueryClient()
  const token = useSession((s) => s.session?.token)
  const tapped = Notifications.useLastNotificationResponse()
  const ready = !!useRootNavigationState()?.key

  useEffect(() => {
    if (!token) return
    register(token).catch(() => {})
    // FCM may replace the token; the API must have the current one.
    const renewed = Notifications.addPushTokenListener((d) => put("notifications/devices/", { token: d.data, platform: "ANDROID" }, token).catch(() => {}))
    const arrived = Notifications.addNotificationReceivedListener(() => (adjust(qc, 1), refetch(qc)))
    const back = AppState.addEventListener("change", (s) => s === "active" && refetch(qc))
    return () => (renewed.remove(), arrived.remove(), back.remove())
  }, [token, qc])

  useEffect(() => {
    const request = tapped?.notification.request
    if (!ready || !token || !request || opened.has(request.identifier)) return
    opened.add(request.identifier)
    // A tap on a closed app carries the FCM data on the trigger rather than the content.
    const data = { ...(request.trigger as { remoteMessage?: { data?: Record<string, string> } } | null)?.remoteMessage?.data, ...request.content.data }
    if (typeof data.target === "string") openNotice(qc, token, { id: Number(data.id), read_at: null, target: data.target })
  }, [tapped, token, ready, qc])
}
