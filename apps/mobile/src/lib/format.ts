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
