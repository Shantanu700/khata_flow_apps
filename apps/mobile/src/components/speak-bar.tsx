import { useMutation } from "@tanstack/react-query"
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio"
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import { Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native"
import Animated, { FadeIn, FadeInDown, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorText } from "@/components/form"
import { CloseIcon, MicIcon, SendIcon, StopIcon } from "@/components/icons"
import { Skeleton, speakButton } from "@/components/screen"
import { LEVEL_MS, levelOf, Waveform } from "@/components/waveform"
import { Text } from "@/components/text"
import { post, type VoiceCommand } from "@/lib/api"
import { useKeyboardLift } from "@/lib/keyboard"
import { ENTER, FADE, MORPH } from "@/lib/motion"
import tokens from "../../tokens"

const LIMIT_MS = 20_000 // the API takes clips of at most 20 seconds
const ON_LIME = "rgba(0,0,0,0.1)"
// NativeWind classes don't reach Reanimated views, so those take plain styles.
const ROW = { flexDirection: "row", alignItems: "center" } as const

export type Said = { text: string; audio?: boolean }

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
  ref?: Ref<{ say: (line: string) => void }>
}) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardLift()
  const mine = useSharedValue(0) // 1 while this bar's field has focus, so other fields' keyboards don't move it
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const sampler = useRef<ReturnType<typeof setInterval>>(undefined)
  // Loudness every LEVEL_MS while recording, for the waveform; the last 80 are plenty for the bar's width.
  const [levels, setLevels] = useState<number[]>([])
  const [elapsed, setElapsed] = useState(0)
  // Leaving the screen mid-recording: stop sampling a recorder that is being released.
  useEffect(() => () => (clearTimeout(timer.current), clearInterval(sampler.current)), [])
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

  const send = useMutation({
    mutationFn: (body: FormData | { text: string; chat?: number }) => post<VoiceCommand>(body instanceof FormData ? "voice/commands/" : "voice/text-commands/", body, token),
    onSuccess: (c) => {
      setChat(c.chat)
      if (c.transcript) setSaid((s) => s && { ...s, text: c.transcript })
      setReply({
        text: c.response_text || "Done.",
        asking: c.stage === "NEEDS_CLARIFICATION",
        error: c.stage === "FAILED",
      })
      onLanded(c)
    },
    onError: (e) => (setReply({ text: errorText(e), error: true }), onFailed?.(errorText(e))),
  })
  const busy = send.isPending

  const sendText = (typed = text) => {
    const line = typed.trim()
    if (!line || busy) return
    // An answer to Khata's question goes as it is; anything else is about this screen's person.
    const words = !about || reply?.asking || line.toLowerCase().includes(about.toLowerCase()) ? line : `${about}: ${line}`
    if (typed === text) setText("")
    setSaid({ text: line })
    onSent?.({ text: line })
    setReply(null)
    send.mutate({ text: words, ...(chat && { chat }) })
  }
  useImperativeHandle(ref, () => ({ say: sendText }))

  const startRecording = async () => {
    if (!(await requestRecordingPermissionsAsync()).granted) {
      const text = "Allow the microphone for KhataFlow in your phone's settings to speak."
      onFailed?.(text)
      return setReply({ text, error: true })
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
    await recorder.prepareToRecordAsync()
    recorder.record()
    setLevels([])
    setElapsed(0)
    sampler.current = setInterval(() => {
      const status = recorder.getStatus()
      setLevels((v) => [...v.slice(-79), levelOf(status.metering)])
      setElapsed(Math.floor(status.durationMillis / 1000))
    }, LEVEL_MS)
    setRecording(true)
    setReply(null)
    setSaid(null)
    timer.current = setTimeout(() => stopRecording(true), LIMIT_MS)
  }

  const stopRecording = async (keep: boolean) => {
    clearTimeout(timer.current)
    clearInterval(sampler.current)
    setRecording(false)
    await recorder.stop()
    // Back to playback, or iOS keeps replies on the earpiece.
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
    if (!keep || !recorder.uri) return
    const form = new FormData()
    // React Native uploads a { uri, name, type } part straight from the file.
    form.append("audio", {
      uri: recorder.uri,
      name: "speech.m4a",
      type: "audio/m4a",
    } as unknown as Blob)
    if (chat) form.append("chat", String(chat))
    setSaid({ text: "", audio: true })
    onSent?.({ text: "", audio: true })
    send.mutate(form)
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
      {bubbles && (said || reply) && (
        <Animated.View entering={FadeInDown.duration(ENTER.duration).easing(ENTER.easing)} exiting={FadeOut.duration(FADE)} style={{ marginBottom: 10, gap: 8 }}>
          {said && (
            <View className="max-w-[85%] flex-row items-center gap-2 self-start rounded-[20px] bg-raised px-3.5 py-2.5">
              {said.audio && <MicIcon size={15} />}
              {said.text ? <Text className="shrink text-sm text-ink">“{said.text}”</Text> : <Skeleton width={110} height={12} color={tokens.hairline} />}
            </View>
          )}
          {busy ? (
            <View className="self-end rounded-[20px] bg-paper px-3.5 py-3">
              <Skeleton width={150} height={12} color="rgba(0,0,0,0.12)" />
            </View>
          ) : (
            reply && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss reply"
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
              accessibilityLabel={recording ? "Stop without sending" : "Speak"}
              disabled={busy}
              onPress={recording ? () => stopRecording(false) : startRecording}
              style={{ backgroundColor: recording ? tokens.deep : ON_LIME }}
              className="size-[54px] items-center justify-center rounded-full active:opacity-80"
            >
              {recording ? <StopIcon size={18} color={tokens.lime} /> : <MicIcon size={20} color={tokens.deep} />}
            </Pressable>
            {recording ? (
              <Animated.View entering={FadeIn.duration(FADE)} accessibilityLabel={`Listening, ${elapsed} seconds. Tap send when done.`} style={[ROW, { flex: 1, gap: 12, paddingHorizontal: 4 }]}>
                <Text className="w-9 text-sm text-deep/60" style={{ fontVariant: ["tabular-nums"] }}>
                  {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                </Text>
                <Waveform levels={levels} color={tokens.deep} />
              </Animated.View>
            ) : (
              <TextInput
                accessibilityLabel={about ? `Type for ${about}` : "Type it"}
                value={text}
                onChangeText={setText}
                onFocus={() => ((mine.value = 1), keyboard.lift())}
                onBlur={() => (mine.value = 0)}
                onSubmitEditing={() => sendText()}
                editable={!busy}
                maxLength={400}
                returnKeyType="send"
                placeholder={busy ? "Writing it down…" : about ? `Speak or type for ${about}…` : "Speak or type…"}
                placeholderTextColor="rgba(0,0,0,0.55)"
                className="h-full flex-1 px-1 font-sans text-base text-deep"
              />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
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
