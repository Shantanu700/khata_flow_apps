import type { AnyEntry } from "@/lib/api"
import { inr, qty } from "@/lib/format"
import { tr } from "@/lib/i18n"
import tokens from "../../tokens"

// Words are read when shown, so they follow the shop's language.
const kind = (k: AnyEntry["kind"], dot: string) => ({
  get label() {
    return tr(`kind.${k}`)
  },
  dot,
})

/** Each entry kind's word and dot colour, as on the web. */
export const KIND: Record<AnyEntry["kind"], { label: string; dot: string }> = {
  CREDIT_GIVEN: kind("CREDIT_GIVEN", tokens["chart-udhaar"]),
  PAYMENT_RECEIVED: kind("PAYMENT_RECEIVED", tokens["chart-vasooli"]),
  STOCK_IN: kind("STOCK_IN", tokens["chart-single"]),
  STOCK_OUT: kind("STOCK_OUT", tokens["chart-quiet"]),
  ATTENDANCE: kind("ATTENDANCE", tokens.cyan),
  STAFF_ADVANCE: kind("STAFF_ADVANCE", tokens["heat-3"]),
  SALARY_PAID: kind("SALARY_PAID", tokens["heat-2"]),
  REVERSAL: kind("REVERSAL", tokens.hairline),
}
/** "Spoken" / "Typed" for an entry's voice command, as on the web (src.*). */
export const sourceOf = (mode: string | null | undefined) => (mode === "AUDIO" || mode === "TEXT" ? tr(`src.${mode}`) : undefined)

/** What an entry moved: ₹ for money, a quantity for stock, the undone entry's # for an undo. */
export const amountOf = (e: AnyEntry) =>
  e.kind === "REVERSAL"
    ? `#${e.reverses}`
    : e.quantity !== null && e.product_name
      ? `${qty(e.quantity)} ${e.product_unit ? tr(`unit.${e.product_unit}.short`) : ""}`
      : e.kind === "ATTENDANCE"
        ? tr("entry.present")
        : inr(e.amount ?? 0)
