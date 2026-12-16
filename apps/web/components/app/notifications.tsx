"use client"

import * as React from "react"
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query"
import { Popover } from "radix-ui"
import { toast } from "sonner"

import { dayLabel, useI18n } from "@/components/app/i18n"
import {
  BellIcon,
  BookIcon,
  BoxIcon,
  CalendarIcon,
  ListIcon,
  UsersIcon,
} from "@/components/app/icons"
import { Tip } from "@/components/app/parts"
import { useShell } from "@/components/app/shell"
import { data, isoDay, type Page } from "@/lib/api"
import { client } from "@/lib/client/client.gen"
import { enablePush, pushSupported } from "@/lib/push"
import { cn } from "@/lib/utils"

/** An inbox row from GET /api/v1/notifications/: its words are notify.<kind>.title/body filled with params,
 *  and target is the app route it opens (/stock, /customer/12, …), the same on the phone. */
type Notice = {
  id: number
  kind: string
  params: Record<string, string>
  target: string
  read_at: string | null
  created_at: string
}
type Inbox = InfiniteData<Page<Notice> & { unread: number }, number>

const KEY = ["notifications"]
const ICON: Record<string, typeof BellIcon> = {
  LOW_STOCK: BoxIcon,
  ATTENDANCE: CalendarIcon,
  DAY_SUMMARY: ListIcon,
  SALARY_DUE: UsersIcon,
  COLLECT_PAYMENTS: BookIcon,
}

function useInbox() {
  return useInfiniteQuery({
    queryKey: KEY,
    queryFn: ({ pageParam }) =>
      data(
        client.get({
          url: "/api/v1/notifications/",
          query: { page: pageParam, page_size: 20 },
        })
      ) as Promise<Page<Notice> & { unread: number }>,
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      last.next ? pages.length + 1 : undefined,
    // The app's default skips focus refetches; the bell wants them, to catch pushes this tab missed.
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
}

/** Shift the bell's count (and mark rows read) at once. A fetch already under way is dropped, so it can't
 *  bring back the old count; callers refetch once their write is done. */
function adjust(qc: QueryClient, by: number, read?: (n: Notice) => boolean) {
  void qc.cancelQueries({ queryKey: KEY })
  qc.setQueryData<Inbox>(KEY, (old) => {
    if (!old) return old
    const now = new Date().toISOString()
    const pages = old.pages.map((p, i) => ({
      ...p,
      unread: i === 0 ? Math.max(0, p.unread + by) : p.unread,
      results: read
        ? p.results.map((n) =>
            !n.read_at && read(n) ? { ...n, read_at: now } : n
          )
        : p.results,
    }))
    return { ...old, pages }
  })
}

const refetch = (qc: QueryClient) => qc.invalidateQueries({ queryKey: KEY })
const put = (url: string, qc: QueryClient) =>
  client
    .put({ url })
    .catch(() => {})
    .finally(() => refetch(qc))

/** The header's bell: a live unread count, and the inbox in a popover. A row opens its screen and is marked read. */
export function NotificationBell() {
  const { t, locale } = useI18n()
  const { go, openCustomer } = useShell()
  const qc = useQueryClient()
  const inbox = useInbox()
  const [open, setOpen] = React.useState(false)
  const [permission, setPermission] = React.useState<string>("unsupported")
  const rows = inbox.data?.pages.flatMap((p) => p.results) ?? []
  const unread = inbox.data?.pages[0]?.unread ?? 0

  const visit = React.useCallback(
    (target: string) => {
      const [, screen, id] = target.split("/")
      if (screen === "customer" && id) openCustomer(Number(id))
      else if (["khata", "stock", "staff", "entries"].includes(screen))
        go(screen as "khata" | "stock" | "staff" | "entries")
      else go("dash")
    },
    [go, openCustomer]
  )
  const openNotice = (n: Pick<Notice, "id" | "read_at" | "target">) => {
    if (!n.read_at) {
      adjust(qc, -1, (row) => row.id === n.id)
      void put(`/api/v1/notifications/${n.id}/read/`, qc)
    }
    setOpen(false)
    visit(n.target)
  }
  const foreground = React.useCallback(
    (title: string, body: string) => toast(title, { description: body }),
    []
  )
  const turnOn = async () => {
    const on = await enablePush(foreground).catch(() => false)
    setPermission(on ? "granted" : Notification.permission)
  }

  // Pushes are already allowed: refresh this browser's token (it can change). Every push makes the service
  // worker message the open tabs, so the count moves at once.
  React.useEffect(() => {
    if (!pushSupported()) return
    queueMicrotask(() => setPermission(Notification.permission))
    if (Notification.permission === "granted")
      enablePush(foreground).catch(() => {})
    const arrived = (e: MessageEvent) =>
      e.data?.type === "kf-notification" && (adjust(qc, 1), refetch(qc))
    navigator.serviceWorker.addEventListener("message", arrived)
    return () => navigator.serviceWorker.removeEventListener("message", arrived)
  }, [qc, foreground])

  // A clicked push opens /?open=<target>&n=<id>: go there, mark it read, and tidy the address.
  React.useEffect(() => {
    const url = new URL(window.location.href)
    const target = url.searchParams.get("open")
    const id = Number(url.searchParams.get("n"))
    if (!target) return
    window.history.replaceState(null, "", url.pathname)
    if (id) void put(`/api/v1/notifications/${id}/read/`, qc)
    visit(target)
  }, [qc, visit])

  const label = unread ? `${t("notify.title")} (${unread})` : t("notify.title")
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tip label={label}>
        <Popover.Trigger
          aria-label={label}
          className="relative grid size-[52px] cursor-pointer place-items-center rounded-full bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-raised"
        >
          <BellIcon />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-background bg-lime px-1 text-[11px] leading-none font-semibold text-black tabular-nums">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="kf-app z-50 flex max-h-[min(560px,calc(100dvh-120px))] w-[min(380px,calc(100vw-24px))] flex-col gap-3 rounded-[28px] bg-card p-3 text-foreground shadow-[0_24px_60px_rgb(0_0_0/0.35)] outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center justify-between gap-3 pt-1 pl-2">
            <h2 className="text-lg">{t("notify.title")}</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => {
                  adjust(qc, -Infinity, () => true)
                  void put("/api/v1/notifications/read-all/", qc)
                }}
                className="h-9 cursor-pointer rounded-full bg-background px-4 text-[13px] text-lime transition-colors duration-150 hover:bg-raised"
              >
                {t("notify.markAll")}
              </button>
            )}
          </div>
          <div
            className="-mx-1 flex min-h-0 flex-col gap-1.5 overflow-y-auto px-1"
            onScroll={(e) => {
              const el = e.currentTarget
              if (
                el.scrollTop + el.clientHeight > el.scrollHeight - 80 &&
                inbox.hasNextPage &&
                !inbox.isFetchingNextPage
              )
                void inbox.fetchNextPage()
            }}
          >
            {inbox.isPending ? (
              [0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-[76px] animate-pulse rounded-[20px] bg-background motion-reduce:animate-none"
                />
              ))
            ) : rows.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                {t("notify.empty")}
              </p>
            ) : (
              rows.map((n) => {
                const Icon = ICON[n.kind] ?? BellIcon
                const fresh = !n.read_at
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => openNotice(n)}
                    className="flex cursor-pointer items-start gap-3 rounded-[20px] bg-background p-3 text-left transition-colors duration-150 hover:bg-raised"
                  >
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-full",
                        fresh ? "bg-lime text-black" : "bg-card"
                      )}
                    >
                      <Icon size={18} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm",
                            fresh && "font-semibold"
                          )}
                        >
                          {t(`notify.${n.kind}.title`)}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                          {dayLabel(isoDay(new Date(n.created_at)), t, locale)}
                          {fresh && (
                            <span className="size-2 rounded-full bg-lime" />
                          )}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-[13px] leading-5",
                          !fresh && "text-muted-foreground"
                        )}
                      >
                        {t(`notify.${n.kind}.body`, n.params)}
                      </span>
                    </span>
                  </button>
                )
              })
            )}
          </div>
          {permission === "default" && (
            <button
              type="button"
              onClick={turnOn}
              className="h-11 shrink-0 cursor-pointer rounded-full bg-lime text-sm font-medium text-black transition-transform duration-150 active:scale-[0.98]"
            >
              {t("notify.enable")}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
