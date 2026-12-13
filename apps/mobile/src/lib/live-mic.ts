import { useAudioStream, type AudioStreamBuffer } from "expo-audio"
import { useEffect, useRef, useState } from "react"

import { LEVEL_MS } from "@/components/waveform"
import { post } from "@/lib/api"
import { framer } from "@/lib/pcm"

// Silence that ends a recording: sent if something was said, dropped if not.
const QUIET_MS = 4000

type Session = { ws: WebSocket | null; timer: ReturnType<typeof setInterval>; take: (b: AudioStreamBuffer) => void; next?: () => void }

/** The microphone while recording: a WAV file to upload, loudness for the waveform, `onQuiet` after 4 s of
 *  silence, and the live transcript phrase by phrase from the API's WebSocket bridge to Gnani. Live text is a
 *  nicety: if the stream cannot open, recording carries on without it. */
export function useLiveMic(token: string) {
  const [phrases, setPhrases] = useState<string[]>([])
  const [levels, setLevels] = useState<number[]>([])
  const [elapsed, setElapsed] = useState(0)
  const said = useRef<string[]>([])
  const session = useRef<Session | null>(null)
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: "int16", onBuffer: (b) => session.current?.take(b) })

  const start = async (language: string, onQuiet: (heard: boolean) => void) => {
    if (!stream) throw new Error("AUDIO_STREAM") // the web build has no native stream
    said.current = []
    setPhrases([])
    setLevels([])
    setElapsed(0)
    let loud = 0
    let seconds = 0
    const early: ArrayBuffer[] = []
    // Speech is a level well above the room's running noise floor, so a noisy shop doesn't count as talking.
    const quiet = { since: Date.now(), heard: false, noise: 0.03 }
    const frames = framer((f) => (s.ws?.readyState === WebSocket.OPEN ? s.ws.send(f) : early.length < 150 && early.push(f)))
    const s: Session = {
      ws: null,
      take: (b) => {
        const pcm = new Int16Array(b.data)
        let sum = 0
        for (const v of pcm) sum += v * v
        loud = Math.max(loud, Math.min(1, (Math.sqrt(sum / (pcm.length || 1)) / 32768) * 5))
        seconds = b.timestamp
        frames(pcm, b.sampleRate)
      },
      timer: setInterval(() => {
        const level = loud
        loud = 0
        setLevels((v) => [...v.slice(-79), level])
        setElapsed(Math.floor(seconds))
        const now = Date.now()
        if (level > Math.max(0.1, quiet.noise * 3)) {
          quiet.since = now
          quiet.heard = true
        } else quiet.noise = quiet.noise * 0.95 + level * 0.05
        if (now - quiet.since > QUIET_MS) {
          quiet.since = Infinity
          onQuiet(quiet.heard)
        }
      }, LEVEL_MS),
    }
    session.current = s
    try {
      await stream.start()
      await stream.startFileRecordingAsync({ format: "wav" })
    } catch (e) {
      clearInterval(s.timer)
      session.current = null
      stream.stop()
      throw e
    }
    post<{ ticket: string; url: string }>("voice/stream-ticket/", {}, token)
      .then(({ ticket, url }) => {
        if (session.current !== s) return
        const ws = new WebSocket(`${url}?ticket=${encodeURIComponent(ticket)}&language=${encodeURIComponent(language)}`)
        ws.binaryType = "arraybuffer"
        // Frames captured while the ticket and socket were on their way, so the first words are heard too.
        ws.onopen = () => early.splice(0).forEach((f) => ws.send(f))
        ws.onmessage = (e) => {
          const text = (JSON.parse(String(e.data)) as { text?: string }).text?.trim()
          if (text) setPhrases((said.current = [...said.current, text]))
          s.next?.()
        }
        s.ws = ws
      })
      .catch(() => {})
  }

  /** Ends the recording: the WAV's uri, after Gnani finishes the phrase being spoken (at most 0.7 s). Null when
   *  nothing was recording. */
  const stop = async (): Promise<string | null> => {
    const s = session.current
    session.current = null
    if (!s || !stream) return null
    clearInterval(s.timer)
    const file = await stream.stopFileRecordingAsync().catch(() => null)
    const ws = s.ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send("commit")
      await new Promise<void>((done) => {
        const wait = setTimeout(done, 700)
        s.next = () => (clearTimeout(wait), done())
      })
    }
    ws?.close()
    stream.stop()
    return file?.uri ?? null
  }

  useEffect(
    () => () => {
      const s = session.current
      session.current = null
      if (s) (clearInterval(s.timer), s.ws?.close(), stream?.stop())
    },
    [stream],
  )

  return { phrases, levels, elapsed, start, stop, on: () => !!session.current, text: () => said.current.join(" ") }
}
