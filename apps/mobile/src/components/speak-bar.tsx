import { useQueryClient } from "@tanstack/react-query"
import { requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio"
import { File } from "expo-file-system"
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import { Alert, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native"
import Animated, { FadeIn, FadeInDown, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorText } from "@/components/form"
import { CheckIcon, CloseIcon, MicIcon, SendIcon, StopIcon } from "@/components/icons"
import { Skeleton, speakButton } from "@/components/screen"
import { Waveform } from "@/components/waveform"
import { Text } from "@/components/text"
import { post, type VoiceCommand } from "@/lib/api"
import { tr, useI18n, useLanguages } from "@/lib/i18n"
import { useKeyboardLift } from "@/lib/keyboard"
import { useLiveMic } from "@/lib/live-mic"
import { ENTER, FADE, MORPH } from "@/lib/motion"
import { sendCommand } from "@/lib/stream"
import tokens from "../../tokens"

const LIMIT_MS = 20_000 // the API takes clips of at most 20 seconds
const ON_LIME = "rgba(0,0,0,0.1)"
// NativeWind classes don't reach Reanimated views, so those take plain styles.
const ROW = { flexDirection: "row", alignItems: "center" } as const

export type Said = { text: string; audio?: boolean }
/** Steps the server has reported finished for the message in flight: timings_ms keys → ms. */
export type Ticks = Record<string, number>
/** The message in flight; its id arrives as the stream's first line, and a cancel waits for it. */
type Job = { abort: AbortController; id?: number; cancelled?: boolean; ticks: Ticks }

/** The pipeline's steps and the timings_ms keys each adds up, as on the web. */
export const STEPS = [
  { label: "bolo.stage.audio", keys: ["normalise"] },
  { label: "bolo.stage.heard", keys: ["stt"] },
  { label: "bolo.stage.understood", keys: ["intent"] },
  { label: "bolo.stage.ledger", keys: ["resolve", "commit"] },
  { label: "bolo.stage.reply", keys: ["tts"] },
]

/** A dot that breathes, for the step being worked on. */
function Pulse({ size, color }: { size: number; color: string }) {
  const pulse = useSharedValue(0.3)
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 700 }), -1, true)
  }, [pulse])
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }))
  return <Animated.View style={[{ width: size, height: size, borderRadius: 999, backgroundColor: color }, style]} />
}

/** The live queue, as the web's: each step ticks off with its time the moment the server reports it, and the step
 *  being worked on breathes. A step counts as done once all its timings are in, or once a later step has started (a
 *  question ends Khata after resolving, without a commit). A recording starts with Voice and Heard; a typed line at
 *  Understood. Reply isn't waited for: its audio is made when first played. `compact` is one wrapping line for a
 *  bubble on paper; otherwise a list on the dark ground. */
export function Steps({ ticks, audio, compact }: { ticks: Ticks; audio: boolean; compact?: boolean }) {
  const steps = STEPS.slice(audio ? 0 : 2, -1)
  const started = steps.map((s) => s.keys.some((k) => k in ticks))
  const done = steps.map((s, i) => s.keys.every((k) => k in ticks) || (started[i] && started.slice(i + 1).some(Boolean)))
  const running = done.indexOf(false)
  const ink = compact ? tokens.deep : tokens.ink
  const label = `${tr("bolo.working")} ${steps.map((s, i) => `${tr(s.label)} ${tr(done[i] ? "bolo.step.done" : i === running ? "bolo.step.running" : "bolo.step.waiting")}`).join(", ")}`
  return (
    <View accessibilityLabel={label} accessibilityLiveRegion="polite" className={compact ? "shrink flex-row flex-wrap items-center gap-x-3 gap-y-1" : "gap-3 rounded-[24px] bg-surface px-5 py-4"}>
      {steps.map((s, i) => (
        <View key={s.label} className={`flex-row items-center ${compact ? "gap-1.5" : "gap-3"} ${!done[i] && i !== running ? "opacity-40" : ""}`}>
          <View className={compact ? "size-3 items-center justify-center" : "size-4 items-center justify-center"}>
            {done[i] ? (
              <CheckIcon size={compact ? 12 : 16} color={compact ? tokens.deep : tokens["chart-vasooli"]} />
            ) : i === running ? (
              <Pulse size={compact ? 8 : 10} color={compact ? tokens.deep : tokens.lime} />
            ) : (
              <View style={{ width: compact ? 8 : 10, height: compact ? 8 : 10, borderRadius: 999, borderWidth: 1.5, borderColor: ink }} />
            )}
          </View>
          <Text className={compact ? "text-[13px] text-deep" : "flex-1 text-sm text-ink"}>{tr(s.label)}</Text>
          {!compact && done[i] && <Text className="text-xs text-ink-muted">{`${s.keys.reduce((a, k) => a + (ticks[k] ?? 0), 0).toLocaleString("en-IN")} ms`}</Text>}
        </View>
      ))}
    </View>
  )
}

/** The lime bar at the foot of a screen: type or speak a line for Khata, which writes it and answers above the bar.
 *  `about` is who the screen is for; a typed line that doesn't name them is sent as "<about>: <line>".
 *  The Speak screen shows the conversation itself: it passes the open `chat`, turns the bubbles off and follows
 *  the message through onSent / onLanded / onFailed; `ref.say` sends a tapped answer. */
export function SpeakBar({
  about,
  token,
  chat: openChat,
  bubbles = true,
  fade = tokens.canvas,
  onSent,
  onLanded,
  onFailed,
  onProgress,
  onCancelled,
  onListening,
  ref,
}: {
  about?: string
  token: string
  chat?: number | null
  bubbles?: boolean
  /** The ground the content fades into above the bar. */
  fade?: string
  onSent?: (said: Said) => void
  onLanded: (c: VoiceCommand) => void
  onFailed?: (message: string) => void
  /** Each step as the server finishes it, for a screen that shows the queue itself. */
  onProgress?: (ticks: Ticks) => void
  /** The message in flight was cancelled; the server reverses whatever it wrote. */
  onCancelled?: () => void
  /** The words heard so far while recording ("" at the start), then null once it stops. */
  onListening?: (heard: string | null) => void
  ref?: Ref<{ say: (line: string) => void; cancel: () => void }>
}) {
  const qc = useQueryClient()
  const { code, setLanguage } = useI18n()
  const languages = useLanguages()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardLift()

  // The words came in a language other than the one on the screens: offer to switch, as the web does.
  const offerLanguage = (c: VoiceCommand) => {
    const detected = c.detected_language
    if (!detected) return
    // Hinglish screens are Latin script, so Devanagari typed there is worth offering Hindi for; speech isn't.
    const from = code === "hi-Latn" && c.input_mode === "TEXT" ? code : code.split("-")[0]
    const to = detected.split("-")[0]
    if (from === to) return
    // Hindi and Marathi share a script, and English words inside Hinglish aren't a switch.
    if ((from === "hi" || from === "mr") && (to === "hi" || to === "mr")) return
    if (code === "hi-Latn" && to === "en") return
    const match = languages.data?.find((l) => l.code === detected)
    if (!match) return
    const language = match.native_name
    Alert.alert(tr("bolo.languageMismatch", { language }), tr("bolo.languageMismatchBody", { language }), [
      { text: tr("form.close"), style: "cancel" },
      { text: tr("bolo.languageMismatchAction"), onPress: () => void setLanguage(detected).catch(() => {}) },
    ])
  }
  const mine = useSharedValue(0) // 1 while this bar's field has focus, so other fields' keyboards don't move it
  const mic = useLiveMic(token)
  const { levels, elapsed } = mic
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const [text, setText] = useState("")
  const [recording, setRecording] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)
  const [reply, setReply] = useState<{
    text: string
    error?: boolean
    asking?: boolean
  } | null>(null)
  const [ownChat, setChat] = useState<number | null>(null)
  const chat = openChat !== undefined ? openChat : ownChat

  const [busy, setBusy] = useState(false)
  const [ticks, setTicks] = useState<Ticks>({})
  const job = useRef<Job | null>(null)
  // Leaving the screen stops reading the stream; the server still finishes the message.
  useEffect(
    () => () => {
      const mine = job.current
      if (mine && !mine.cancelled) ((mine.cancelled = true), mine.abort.abort())
    },
    [],
  )

  // The server reverses anything the message already wrote; only then stop reading its stream.
  const drop = (mine: Job) =>
    post(`voice/commands/${mine.id}/cancel/`, {}, token)
      .then(() => qc.invalidateQueries())
      .catch(() => {
        const text = tr("bolo.cancelFailed")
        setReply({ text, error: true })
        onFailed?.(text)
      })
      .finally(() => mine.abort.abort())

  const send = async (body: FormData | { text: string; chat?: number }) => {
    const mine: Job = { abort: new AbortController(), ticks: {} }
    job.current = mine
    setTicks({})
    setBusy(true)
    try {
      const c = await sendCommand(body instanceof FormData ? "voice/commands/" : "voice/text-commands/", body, token, {
        signal: mine.abort.signal,
        onId: (id) => {
          mine.id = id
          if (mine.cancelled) drop(mine)
        },
        onStage: (stage, ms) => {
          if (mine.cancelled) return
          mine.ticks = { ...mine.ticks, [stage]: ms }
          setTicks(mine.ticks)
          onProgress?.(mine.ticks)
        },
      })
      if (mine.cancelled) return
      setChat(c.chat)
      if (c.transcript) setSaid((s) => s && { ...s, text: c.transcript })
      setReply({
        text: c.response_text || tr("bolo.done"),
        asking: c.stage === "NEEDS_CLARIFICATION",
        error: c.stage === "FAILED",
      })
      onLanded(c)
      offerLanguage(c)
    } catch (e) {
      if (mine.cancelled) return
      setReply({ text: errorText(e), error: true })
      onFailed?.(errorText(e))
    } finally {
      if (job.current === mine) setBusy(false)
    }
  }

  const cancel = () => {
    const mine = job.current
    if (!mine || mine.cancelled || !busy) return
    mine.cancelled = true
    setBusy(false)
    setReply({ text: tr("bolo.cancelled") })
    onCancelled?.()
    if (mine.id) drop(mine)
  }

  const sendText = (typed = text) => {
    const line = typed.trim()
    if (!line || busy) return
    // An answer to Khata's question goes as it is; anything else is about this screen's person.
    const words = !about || reply?.asking || line.toLowerCase().includes(about.toLowerCase()) ? line : `${about}: ${line}`
    if (typed === text) setText("")
    setSaid({ text: line })
    onSent?.({ text: line })
    setReply(null)
    send({ text: words, ...(chat && { chat }) })
  }
  useImperativeHandle(ref, () => ({ say: sendText, cancel }))

  const startRecording = async () => {
    if (!(await requestRecordingPermissionsAsync()).granted) {
      const text = tr("bolo.noMicPhone")
      onFailed?.(text)
      return setReply({ text, error: true })
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
    try {
      // Four seconds of silence sends what was said, or drops a recording where nothing was.
      await mic.start(code, (heard) => void stopRecording(heard))
    } catch {
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
      return setReply({ text: tr("error.generic"), error: true })
    }
    setRecording(true)
    setReply(null)
    setSaid({ text: "", audio: true })
    onListening?.("")
    timer.current = setTimeout(() => stopRecording(true), LIMIT_MS)
  }

  // The live words as they come in, in the bar's bubble and on the Speak screen.
  const heard = mic.phrases.join(" ")
  const shown = recording && heard ? { text: heard, audio: true } : said
  useEffect(() => {
    if (recording && heard) onListening?.(heard)
  }, [heard, recording, onListening])

  const stopRecording = async (keep: boolean) => {
    // The silence check, the time limit and the stop button can all end one recording; only the first counts.
    if (!mic.on()) return
    clearTimeout(timer.current)
    // The bubble showed the live words while recording; they stay up while the recording is wrapped up.
    setSaid({ text: mic.text(), audio: true })
    setRecording(false)
    const uri = await mic.stop()
    // Back to playback, or iOS keeps replies on the earpiece.
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    onListening?.(null)
    if (!keep || !uri) return setSaid(null)
    const form = new FormData()
    // expo/fetch uploads a file it can read the bytes of, not a { uri } part.
    form.append("audio", new File(uri))
    if (chat) form.append("chat", String(chat))
    const said = { text: mic.text(), audio: true }
    setSaid(said)
    onSent?.(said)
    send(form)
  }

  // The bar rests 12 above the safe area and rises to sit 12 above the keyboard, the same gap as at its sides.
  // Android's keyboard height leaves out the navigation bar under it; iOS's includes the home indicator.
  const under = Platform.OS === "ios" ? insets.bottom : 0
  const lifted = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: -mine.value * keyboard.open.value * Math.max(keyboard.height.value - under, 0),
      },
    ],
  }))

  // Opening the screen, the floating Speak button grows into this bar: its spot and size to the bar's, on the
  // morph curve, its mic giving way to the bar's mic, field and send.
  const width = useWindowDimensions().width
  const from = speakButton(width)
  const grow = useSharedValue(0)
  useEffect(() => {
    grow.value = withTiming(1, MORPH)
  }, [grow])
  const pill = useAnimatedStyle(() => ({
    marginLeft: interpolate(grow.value, [0, 1], [from.left - 12, 0]),
    marginRight: interpolate(grow.value, [0, 1], [from.right - 12, 0]),
    marginBottom: interpolate(grow.value, [0, 1], [from.bottom, 0]),
    height: interpolate(grow.value, [0, 1], [from.height, 66]),
  }))
  const word = useAnimatedStyle(() => ({
    opacity: interpolate(grow.value, [0, 0.35], [1, 0], "clamp"),
  }))
  const controls = useAnimatedStyle(() => ({
    opacity: interpolate(grow.value, [0.35, 1], [0, 1], "clamp"),
  }))

  const ready = recording || !!text.trim()
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: 12,
          right: 12,
          bottom: insets.bottom + 12,
        },
        lifted,
      ]}
    >
      {bubbles && (shown || reply) && (
        <Animated.View entering={FadeInDown.duration(ENTER.duration).easing(ENTER.easing)} exiting={FadeOut.duration(FADE)} style={{ marginBottom: 10, gap: 8 }}>
          {shown && (
            <View className="max-w-[85%] flex-row items-center gap-2 self-start rounded-[20px] bg-raised px-3.5 py-2.5">
              {shown.audio && <MicIcon size={15} />}
              {shown.text ? <Text className="shrink text-sm text-ink">“{shown.text}”</Text> : <Skeleton width={110} height={12} color={tokens.hairline} />}
            </View>
          )}
          {busy ? (
            <View className="max-w-[92%] flex-row items-center gap-3 self-end rounded-[20px] bg-paper py-2 pl-3.5 pr-2">
              <Steps ticks={ticks} audio={!!shown?.audio} compact />
              <Pressable accessibilityRole="button" onPress={cancel} hitSlop={6} className="h-8 flex-row items-center gap-1 rounded-full bg-black/10 px-3 active:opacity-70">
                <CloseIcon size={12} color={tokens.deep} />
                <Text className="text-[13px] text-deep">{tr("bolo.cancel")}</Text>
              </Pressable>
            </View>
          ) : (
            reply && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("bolo.dismiss")}
                accessibilityLiveRegion="polite"
                onPress={() => (setReply(null), setSaid(null))}
                className={`max-w-[85%] flex-row items-start gap-2 self-end rounded-[20px] px-3.5 py-2.5 ${reply.error ? "bg-danger-soft" : "bg-paper"}`}
              >
                <Text className="shrink text-sm text-deep">{reply.text}</Text>
                <View className="pt-0.5 opacity-50">
                  <CloseIcon size={14} color={tokens.deep} />
                </View>
              </Pressable>
            )
          )}
        </Animated.View>
      )}

      {/* The design's fade: the list sinks into the canvas behind the bar. */}
      <Animated.View style={[{ boxShadow: `0 -20px 40px ${fade}`, borderRadius: 999 }, pill]}>
        <View className="flex-1 overflow-hidden rounded-full bg-lime">
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ROW, { justifyContent: "center", gap: 6 }, word]}>
            <MicIcon size={22} color={tokens.deep} />
          </Animated.View>
          {/* Laid out at the bar's full size from the start, pinned to the right, so the growing pill uncovers it. */}
          <Animated.View
            style={[
              {
                position: "absolute",
                right: 0,
                bottom: 0,
                width: width - 24,
                height: 66,
                gap: 8,
                padding: 6,
              },
              ROW,
              controls,
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={recording ? tr("bolo.discard") : tr("screen.bolo.title")}
              disabled={busy}
              onPress={recording ? () => stopRecording(false) : startRecording}
              style={{ backgroundColor: recording ? tokens.deep : ON_LIME }}
              className="size-[54px] items-center justify-center rounded-full active:opacity-80"
            >
              {recording ? <StopIcon size={18} color={tokens.lime} /> : <MicIcon size={20} color={tokens.deep} />}
            </Pressable>
            {recording ? (
              <Animated.View entering={FadeIn.duration(FADE)} accessibilityLabel={tr("bolo.listeningFor", { seconds: elapsed })} style={[ROW, { flex: 1, gap: 12, paddingHorizontal: 4 }]}>
                <Text className="w-9 text-sm text-deep/60" style={{ fontVariant: ["tabular-nums"] }}>
                  {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                </Text>
                <Waveform levels={levels} color={tokens.deep} />
              </Animated.View>
            ) : (
              <TextInput
                accessibilityLabel={about ? tr("bolo.typeFor", { name: about }) : tr("bolo.typeTitle")}
                value={text}
                onChangeText={setText}
                onFocus={() => ((mine.value = 1), keyboard.lift())}
                onBlur={() => (mine.value = 0)}
                onSubmitEditing={() => sendText()}
                editable={!busy}
                maxLength={400}
                returnKeyType="send"
                placeholder={busy ? tr("bolo.writing") : about ? tr("bolo.placeholderFor", { name: about }) : tr("bolo.placeholder")}
                placeholderTextColor="rgba(0,0,0,0.55)"
                className="h-full flex-1 px-1 font-sans text-base text-deep"
              />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("header.send")}
              disabled={!ready || busy}
              onPress={recording ? () => stopRecording(true) : () => sendText()}
              className="size-[54px] items-center justify-center rounded-full bg-deep active:opacity-80"
            >
              <SendIcon size={20} color={tokens.lime} />
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  )
}
