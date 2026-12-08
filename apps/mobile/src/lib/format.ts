import { tr, trLocale } from "@/lib/i18n"

/** ₹1,25,000 (Indian grouping), paise only when non-zero, like the backend's format_inr. */
export function inr(amount: number): string {
  const sign = amount < 0 ? "-" : ""
  const [rupees, paise] = Math.abs(amount).toFixed(2).split(".")
  const grouped = rupees.replace(/(\d)(?=(\d{2})*\d{3}$)/g, "$1,")
  return `${sign}₹${grouped}${paise === "00" ? "" : `.${paise}`}`
}

/** "GS" for "Gupta General Store": the first and last words' initials. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase()
}

/** Whole days from a "YYYY-MM-DD" date to today, on the phone's calendar. */
export function daysAgo(iso: string, today = new Date()): number {
  const [y, m, d] = iso.split("-").map(Number)
  return Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(y, m - 1, d).getTime()) / 86_400_000)
}

/** "Last entry today / yesterday / 3 days ago" (the API's customer.last* copy). */
export function lastLabel(iso: string | null | undefined, today = new Date()): string {
  if (!iso) return tr("customer.noEntries")
  const ago = daysAgo(iso, today)
  return ago === 0 ? tr("customer.lastToday") : ago === 1 ? tr("customer.lastYesterday") : tr("customer.lastDaysAgo", { days: ago })
}

/** A balance as the web shows it: −₹ when they owe the shop, +₹ when they've paid ahead. */
export const signed = (n: number) => (n > 0 ? `−${inr(n)}` : n < 0 ? `+${inr(-n)}` : inr(0))

const dateOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/** "Today", "Yesterday", else "5 Dec", in the shop's language (the API's day.* copy, then a short date). */
export function dayLabel(iso: string, today = new Date()): string {
  const ago = daysAgo(iso, today)
  if (ago === 0) return tr("day.today")
  if (ago === 1) return tr("day.yesterday")
  return dateOf(iso).toLocaleDateString(trLocale(), { day: "numeric", month: "short" })
}

/** A stock quantity as the web shows it: 2.5, 12, never 12.000. */
export const qty = (n: number | null | undefined) => String(Number(n ?? 0))

/** A local calendar day as the API writes it: 2026-12-08. */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** "December 2026" for "2026-12", in the shop's language. */
export const monthLabel = (month: string) => dateOf(`${month}-01`).toLocaleDateString(trLocale(), { month: "long", year: "numeric" })
