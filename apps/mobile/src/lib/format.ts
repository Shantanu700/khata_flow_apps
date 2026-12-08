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
  if (!iso) return "No entries"
  const ago = daysAgo(iso, today)
  return ago === 0 ? "Last entry today" : ago === 1 ? "Last entry yesterday" : `Last entry ${ago} days ago`
}
