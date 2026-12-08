import { useSession } from "@/lib/session"

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://khataflow-api-leaq.onrender.com").replace(/\/$/, "")

export type Session = { token: string; username: string; shop: { name: string; preferred_language: string } }

/** The parts of GET /api/v1/summary/ the Home screen shows (full shape: apps/web/lib/client/types.gen.ts). */
export type Summary = {
  total_outstanding: number
  owing_count: number
  week_credit: number
  week_payment: number
  low_stock: { id: number; name: string }[]
  /** One per staff member: this month's due after advance (below zero: advance has outrun earnings). */
  staff_dues: { id: number; due: number }[]
}

/** A customer from GET /api/v1/parties/ (the fields the app shows). balance > 0: they owe the shop; < 0: advance. */
export type Party = { id: number; name: string; aliases: string[]; is_active: boolean; balance: number | null; last_entry_on: string | null }

export type Unit = "PACKET" | "KG" | "LITRE" | "PIECE"

/** An item from GET /api/v1/products/; it is low once stock_level is at or below low_stock_threshold. */
export type Product = { id: number; name: string; aliases: string[]; unit: Unit; stock_level: number; low_stock_threshold: number; is_active: boolean; is_low: boolean }

export type EntryKind = "CREDIT_GIVEN" | "PAYMENT_RECEIVED" | "REVERSAL"

/** A customer's ledger line from GET /api/v1/entries/?party=…; running_balance is what they owed after it
 *  (null on undone entries and undos). */
export type Entry = {
  id: number
  kind: EntryKind
  amount: number | null
  occurred_on: string
  reverses: number | null
  is_reversed: boolean
  running_balance: number | null
  voice_command_input_mode: string
}

/** Any entry, from GET /api/v1/entries/ (the Entries tab): money, stock, staff, or an undo. */
export type AnyEntry = Omit<Entry, "kind"> & {
  kind: EntryKind | "STOCK_IN" | "STOCK_OUT" | "ATTENDANCE" | "STAFF_ADVANCE" | "SALARY_PAID"
  party_name: string | null
  product_name: string | null
  product_unit: Unit | null
  quantity: number | null
}

/** A typed or spoken message from POST /api/v1/voice/text-commands/ or voice/commands/, and Khata's reply.
 *  clarification: the question Khata is asking, with answers to tap; timings_ms: each pipeline step's time. */
export type VoiceCommand = {
  detected_language?: string | null
  id: number
  chat: number | null
  stage: string
  input_mode: "AUDIO" | "TEXT"
  transcript: string
  response_text: string
  response_audio_url: string | null
  clarification: { kind: string; options: { id: string; label: string }[]; expires_at: string } | null
  timings_ms: Record<string, number> | null
  created_at: string
  updated_at: string
}

/** A Speak conversation from GET /api/v1/voice/chats/. */
export type Chat = { id: number; title: string; last_message_at: string; message_count: number; last_stage: string | null; last_reply: string | null }

/** This month's pay so far for a staff member (the same shape as GET parties/{id}/month/, less the days). */
export type StaffDue = { days_present: number; days_in_month: number; earned: number; advances: number; salary_paid: number; carried: number; due: number }

/** A staff member from GET /api/v1/parties/?kind=STAFF. present_today is today's attendance entry id (null: not
 *  marked); attendance_14d lists the last 14 days present (full or half), half_days_14d which of them were half. */
export type Staff = {
  id: number
  name: string
  aliases: string[]
  is_active: boolean
  monthly_salary: number | null
  staff_due: StaffDue | null
  present_today: number | null
  attendance_14d: string[] | null
  half_days_14d: string[] | null
  created_at: string
  first_entry_on: string | null
  photo_key: string | null
}

/** GET /api/v1/parties/{id}/month/?month=YYYY-MM: the month's pay, and its days present for the calendar. */
export type StaffMonth = StaffDue & { month: string; monthly_salary: number | null; present_days: string[]; half_days: string[] }

/** An advance, a salary payment, or an undo of one, from GET entries/?party=…&kind=STAFF_ADVANCE,SALARY_PAID,REVERSAL. */
export type StaffEntry = Omit<Entry, "kind"> & { kind: "STAFF_ADVANCE" | "SALARY_PAID" | "REVERSAL" }

export type Page<T> = { count: number; next?: string | null; results: T[] }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code)
  }
}

/** A call to the API; a non-2xx answer throws ApiError with the API's error code and field details. A 401 on a
 *  signed-in call means the token was revoked (signed out elsewhere), so the session ends. */
async function request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, token?: string): Promise<T> {
  // FormData (a recording) sets its own multipart content type.
  const form = body instanceof FormData
  const res = await fetch(`${API_URL}/api/v1/${path}`, {
    method,
    headers: { ...(!form && { "content-type": "application/json" }), ...(token && { authorization: `Token ${token}` }) },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (res.status === 401 && token) useSession.getState().set(null)
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? "", json?.error?.details ?? {})
  return json as T
}

export const get = <T>(path: string, token: string) => request<T>("GET", path, undefined, token)
export const post = <T>(path: string, body: unknown, token?: string) => request<T>("POST", path, body, token)
/** Updates send the whole object: the API takes PUT, never PATCH. */
export const put = <T>(path: string, body: unknown, token: string) => request<T>("PUT", path, body, token)
export const del = (path: string, token: string) => request<unknown>("DELETE", path, undefined, token)

/** Customers, staff and the shop carry a photo key: the photo is at <path>/photo/?v=<photo_key>; null when none. */
export type WithPhoto = { photo_key?: string | null }
