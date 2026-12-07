export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://khataflow-api-leaq.onrender.com").replace(/\/$/, "")

export type Session = { token: string; username: string; shop: { name: string; preferred_language: string } }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {}
  ) {
    super(code)
  }
}

/** POST to the API; a non-2xx answer throws ApiError with the API's error code and field details. */
export async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API_URL}/api/v1/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token && { authorization: `Token ${token}` }) },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? "", json?.error?.details ?? {})
  return json as T
}
