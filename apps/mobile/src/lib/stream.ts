import { fetch } from "expo/fetch"

import { API_URL, ApiError, type VoiceCommand } from "@/lib/api"
import { useSession } from "@/lib/session"

export type Progress = { signal: AbortSignal; onId: (id: number) => void; onStage: (stage: string, ms: number) => void }

/** A spoken or typed line for Khata with live progress, as on the web. With ?progress=1 the API streams one JSON line
 *  per event: the command's id first ({"id": 42}, so it can be cancelled), then {"stage", "ms"} as each step
 *  finishes, then {"command": …} or {"error": …}. expo/fetch reads the body as it arrives, on Android as on the web. */
export async function sendCommand(path: string, body: FormData | object, token: string, { signal, onId, onStage }: Progress): Promise<VoiceCommand> {
  const form = body instanceof FormData
  const res = await fetch(`${API_URL}/api/v1/${path}?progress=1`, {
    method: "POST",
    signal,
    // Uncompressed: Cloudflare brotli-compresses when asked (expo/fetch on Android asks), which holds the lines back
    // until the end, so every step would arrive at once with the reply.
    headers: { ...(!form && { "content-type": "application/json" }), authorization: `Token ${token}`, "accept-encoding": "identity" },
    body: form ? body : JSON.stringify(body),
  })
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}))
    if (res.status === 401) useSession.getState().set(null)
    throw new ApiError(res.status, json?.error?.code ?? "", json?.error?.details ?? {})
  }
  const lines = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  for (;;) {
    const { value, done } = await lines.read()
    if (done) break
    buffer += value
    for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
      const event = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      if (event.command) return event.command as VoiceCommand
      if (event.error) throw new ApiError(409, event.error.code ?? "")
      if (event.id) onId(event.id)
      else onStage(event.stage, event.ms)
    }
  }
  throw new ApiError(502, "")
}
