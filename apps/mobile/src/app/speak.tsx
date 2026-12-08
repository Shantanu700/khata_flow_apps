import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio"
import { Redirect, router } from "expo-router"
import * as SecureStore from "expo-secure-store"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Pressable, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from "react-native"
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { create } from "zustand"

import { BackIcon, CheckIcon, CloseIcon, ListIcon, MicIcon, MutedIcon, PlayIcon, PlusIcon, VolumeIcon } from "@/components/icons"
import { RoundButton, Skeleton } from "@/components/screen"
import { Sheet } from "@/components/sheet"
import { SpeakBar, STEPS, Steps, type Said, type Ticks } from "@/components/speak-bar"
import { Text } from "@/components/text"
import { API_URL, get, type Chat, type Page, type VoiceCommand } from "@/lib/api"
import { dayLabel, isoDay } from "@/lib/format"
import { useKeyboardLift } from "@/lib/keyboard"
import { ENTER, FADE } from "@/lib/motion"
import { sourceOf } from "@/lib/entry"
import { tr, trLocale, useI18n } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

const PAGE = 20
const INK_SOFT = "#434343" // the design's muted text on paper
const STAGE: Record<string, { stage: string; dot: string }> = {
  COMMITTED: { stage: "COMMITTED", dot: tokens["chart-vasooli"] },
  ANSWERED: { stage: "ANSWERED", dot: tokens.cyan },
  NEEDS_CLARIFICATION: { stage: "NEEDS_CLARIFICATION", dot: tokens["heat-3"] },
  FAILED: { stage: "FAILED", dot: tokens.red },
  CANCELLED: { stage: "CANCELLED", dot: tokens.hairline },
}
const EXAMPLES = [1, 2, 3, 4]
const ms = (n: number) => `${Math.round(n).toLocaleString("en-IN")} ms`

// Replies speak unless muted; the choice is kept on the phone.
const MUTE_KEY = "kf.muted"
const useMuted = create<{ muted: boolean; toggle: () => void }>((set, get) => ({
  muted: false,
  toggle: () => {
    const muted = !get().muted
    set({ muted })
    SecureStore.setItemAsync(MUTE_KEY, muted ? "1" : "0").catch(() => {})
  },
}))
SecureStore.getItemAsync(MUTE_KEY)
  .then((v) => v && useMuted.setState({ muted: v === "1" }))
  .catch(() => {})

/** Playing a reply: its audio is made on first play and served only to the shop's owner, so it comes with the token.
 *  A cancel or answer can give a message a new reply, so the URL changes with updated_at. */
function useReplyAudio(token: string) {
  const player = useRef<AudioPlayer | null>(null)
  useEffect(() => () => player.current?.release(), [])
  const stop = useCallback(() => player.current?.pause(), [])
  const play = useCallback(
    (c: VoiceCommand) => {
      if (!c.response_audio_url) return
      player.current?.release()
      setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {})
      player.current = createAudioPlayer({ uri: `${API_URL}/api/v1/voice/commands/${c.id}/audio/?v=${encodeURIComponent(c.updated_at)}`, headers: { Authorization: `Token ${token}` } })
      player.current.play()
    },
    [token],
  )
  return { play, stop }
}

/** The shopkeeper's words, on the right. */
function UserBubble({ said, meta }: { said: Said; meta?: string }) {
  return (
    <Animated.View entering={FadeIn.duration(FADE)} style={{ alignSelf: "flex-end", maxWidth: "80%", alignItems: "flex-end", gap: 4 }}>
      <View className="flex-row items-center gap-2 rounded-[22px] rounded-br-[8px] bg-surface px-4 py-2.5">
        {said.audio && !said.text && <MicIcon size={15} />}
        {said.text ? <Text className="shrink text-base leading-[22px] text-ink">{said.text}</Text> : <Skeleton width={110} height={12} color={tokens.hairline} />}
      </View>
      {meta && <Text className="px-1 text-[11px] text-ink-muted">{meta}</Text>}
    </Animated.View>
  )
}

/** "Answer within 1:42", counting down to the question's expiry. */
function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  const left = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000))
  return <Text className="ml-1.5 text-[13px] text-[#434343]">{left ? tr("bolo.answerIn", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` }) : tr("bolo.expired")}</Text>
}

/** One exchange: the shopkeeper's message, then Khata's reply with its stage, the answers to tap when it's the open
 *  question, the reply's audio and how long each step took. */
function Message({ m, open, when, onAnswer, onPlay }: { m: VoiceCommand; open: boolean; when: string; onAnswer: (label: string) => void; onPlay: () => void }) {
  const [steps, setSteps] = useState(false)
  const stage = STAGE[m.stage] ?? STAGE.FAILED
  const timings = m.timings_ms ?? {}
  const done = STEPS.filter((s) => s.keys.some((k) => k in timings))
  const total = Object.values(timings).reduce((a, n) => a + n, 0)
  const asked = m.clarification
  // The brand keeps its two tones inside "KhataFlow said", whatever the language puts around it.
  const said = tr("bolo.replied").split("KhataFlow").concat("").slice(0, 2)
  return (
    <>
      <UserBubble said={{ text: m.transcript || "…", audio: m.input_mode === "AUDIO" }} meta={`${sourceOf(m.input_mode) ?? tr("src.TEXT")} · ${when}`} />
      <Animated.View entering={FadeInDown.duration(ENTER.duration).easing(ENTER.easing)}>
        <View className="gap-3 rounded-[24px] rounded-bl-[8px] bg-paper p-5">
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-xs" style={{ color: INK_SOFT }}>
              {said[0]}
              <Text weight="semibold" className="text-xs text-black">
                Khata
                <Text weight="semibold" className="text-xs text-[#467212]">
                  Flow
                </Text>
              </Text>
              {said[1]}
            </Text>
            <View className="flex-row items-center gap-1.5 rounded-full bg-black px-2.5 py-[5px]">
              <View className="size-2 rounded-full" style={{ backgroundColor: stage.dot }} />
              <Text className="text-[11px] text-white">{tr(`bolo.stage.${stage.stage}`)}</Text>
            </View>
          </View>
          {!!m.response_text && <Text className="text-lg leading-[24px] text-black">{m.response_text}</Text>}
          {open && m.stage === "NEEDS_CLARIFICATION" && asked && (
            <View className="flex-row flex-wrap items-center gap-2">
              {asked.options.map((o) => (
                <Pressable key={o.id} accessibilityRole="button" onPress={() => onAnswer(o.label)} className="h-10 justify-center rounded-full bg-black px-5 active:opacity-80">
                  <Text className="text-sm text-white">{o.label}</Text>
                </Pressable>
              ))}
              <Countdown until={asked.expires_at} />
              {asked.kind !== "choose" && (
                <Text className="w-full text-sm" style={{ color: INK_SOFT }}>
                  {asked.kind === "confirm_create" ? tr("bolo.changeHint") : tr("bolo.answerHint")}
                </Text>
              )}
            </View>
          )}
          {(!!m.response_audio_url || done.length > 0) && (
            <View className="flex-row items-center gap-3">
              {!!m.response_audio_url && (
                <Pressable accessibilityRole="button" accessibilityLabel={tr("bolo.replay")} onPress={onPlay} className="size-8 items-center justify-center rounded-full bg-black/10 active:opacity-70">
                  <PlayIcon size={12} color="#000" />
                </Pressable>
              )}
              {done.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: steps }} onPress={() => setSteps((v) => !v)} className="flex-1 py-1.5">
                  <Text className="text-xs" style={{ color: INK_SOFT }}>{`${tr("bolo.pipeline")} · ${ms(total)}`}</Text>
                </Pressable>
              )}
            </View>
          )}
          {steps && (
            <Animated.View entering={FadeIn.duration(FADE)} style={{ gap: 8, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.06)", padding: 14 }}>
              {done.map((s) => (
                <View key={s.label} className="flex-row items-center gap-2.5">
                  <CheckIcon size={14} color={tokens["chart-vasooli"]} />
                  <Text className="flex-1 text-[13px] text-black">{tr(s.label)}</Text>
                  <Text className="text-xs" style={{ color: INK_SOFT }}>
                    {ms(s.keys.reduce((a, k) => a + (timings[k] ?? 0), 0))}
                  </Text>
                </View>
              ))}
            </Animated.View>
          )}
        </View>
      </Animated.View>
    </>
  )
}

/** While Khata works: the mic in a breathing lime ring, Cancel, and the steps as the server finishes them. */
function Working({ ticks, audio, onCancel }: { ticks: Ticks; audio: boolean; onCancel: () => void }) {
  const pulse = useSharedValue(0.35)
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 700 }), -1, true)
  }, [pulse])
  const ring = useAnimatedStyle(() => ({ opacity: pulse.value }))
  return (
    <Animated.View entering={FadeIn.duration(FADE)} style={{ gap: 12 }}>
      <View className="flex-row items-center gap-3">
        <View className="size-9 items-center justify-center">
          <Animated.View style={[{ position: "absolute", inset: 0, borderRadius: 999, borderWidth: 3, borderColor: tokens.lime }, ring]} />
          <MicIcon size={14} />
        </View>
        <Text className="flex-1 text-sm text-ink-muted">{tr("bolo.working")}</Text>
        <Pressable accessibilityRole="button" onPress={onCancel} className="h-9 flex-row items-center gap-1.5 rounded-full bg-surface px-4 active:opacity-80">
          <CloseIcon size={14} />
          <Text className="text-[13px] text-ink">{tr("bolo.cancel")}</Text>
        </Pressable>
      </View>
      <Steps ticks={ticks} audio={audio} />
    </Animated.View>
  )
}

/** The empty chat's welcome: a greeting for the time of day, and an example that changes every few seconds. */
function Greeting() {
  const [at, setAt] = useState(0)
  useEffect(() => {
    const next = setInterval(() => setAt((i) => (i + 1) % EXAMPLES.length), 3500)
    return () => clearInterval(next)
  }, [])
  const hour = new Date().getHours()
  const hello = tr(hour < 12 ? "bolo.hello.morning" : hour < 17 ? "bolo.hello.afternoon" : "bolo.hello.evening")
  return (
    <Animated.View entering={FadeIn.duration(ENTER.duration)} style={{ alignItems: "center", gap: 10, marginTop: 6 }}>
      <Text weight="light" className="text-center text-2xl leading-[29px] text-ink">
        <Text weight="light" className="text-2xl text-ink-muted">{`${hello}!`}</Text> {tr("bolo.ask")}
      </Text>
      <Animated.View key={at} entering={FadeInDown.duration(500)}>
        <Text className="text-center text-[15px] text-ink-muted">{tr("bolo.try", { text: tr(`bolo.example.${EXAMPLES[at]}`) })}</Text>
      </Animated.View>
    </Animated.View>
  )
}

/** The chat list in the sheet: New chat, then chats under their days, newest first. */
function ChatList({ chats, openId, onOpen, more, onMore }: { chats: Chat[]; openId: number | null; onOpen: (id: number | null) => void; more: boolean; onMore: () => void }) {
  const height = useWindowDimensions().height
  const days: [string, Chat[]][] = []
  for (const c of chats) {
    const day = isoDay(new Date(c.last_message_at))
    if (days.at(-1)?.[0] === day) days.at(-1)![1].push(c)
    else days.push([day, [c]])
  }
  const clock = (iso: string) => new Date(iso).toLocaleTimeString(trLocale(), { hour: "numeric", minute: "2-digit" })
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">
          {tr("bolo.chatsTitle")}
        </Text>
        <Text className="text-sm text-ink-muted">{tr("bolo.chatsSub")}</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => onOpen(null)} className="h-12 flex-row items-center justify-center gap-2 rounded-full bg-lime active:opacity-85">
        <PlusIcon size={16} color="#000" />
        <Text className="text-[15px] text-black">{tr("bolo.newChat")}</Text>
      </Pressable>
      <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={{ gap: 4 }}>
        {days.map(([day, rows]) => (
          <View key={day} className="gap-1 pb-2">
            <Text className="px-3 pb-1 pt-2 text-xs text-ink-muted">{dayLabel(day)}</Text>
            {rows.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                accessibilityState={{ selected: c.id === openId }}
                onPress={() => onOpen(c.id)}
                className={`flex-row items-start gap-3 rounded-[20px] px-3 py-2.5 active:opacity-80 ${c.id === openId ? "border-[1.5px] border-lime/45 bg-raised" : ""}`}
              >
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-[15px] text-ink">
                    {c.title || tr("bolo.newChat")}
                  </Text>
                  {!!c.last_reply && (
                    <Text numberOfLines={1} className="mt-0.5 text-[13px] text-ink-muted">
                      {c.last_reply}
                    </Text>
                  )}
                </View>
                <View className="items-end gap-1.5 pt-0.5">
                  <Text className="text-[11px] text-ink-muted">{clock(c.last_message_at)}</Text>
                  <View className="flex-row items-center gap-1.5">
                    {c.last_stage && <View className="size-[7px] rounded-full" style={{ backgroundColor: (STAGE[c.last_stage] ?? STAGE.FAILED).dot }} />}
                    <Text className="min-w-5 rounded-full bg-white/10 px-1.5 text-center text-[11px] leading-[18px] text-ink">{c.message_count}</Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        ))}
        {chats.length === 0 && <Text className="px-3 py-4 text-sm text-ink-muted">{tr("bolo.chatsNone")}</Text>}
        {more && (
          <Pressable accessibilityRole="button" onPress={onMore} className="h-10 items-center justify-center self-center rounded-full bg-raised px-4 active:opacity-80">
            <Text className="text-[13px] text-ink">{tr("bolo.more")}</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  )
}

/** Speak: one conversation with Khata. Lines go in through the lime bar (spoken or typed); each reply says what was
 *  written or answers the question, and speaks unless muted. Earlier chats are in the sheet. */
export default function Speak() {
  useI18n() // re-render when the language changes
  const insets = useSafeAreaInsets()
  const token = useSession((s) => s.session?.token) ?? ""
  const qc = useQueryClient()
  const { muted, toggle } = useMuted()
  const audio = useReplyAudio(token)
  const bar = useRef<{ say: (line: string) => void; cancel: () => void }>(null)
  const scroller = useRef<ScrollViewInstance>(null)
  const follow = useRef(true)
  const keyboard = useKeyboardLift()

  // undefined until the chat list arrives: then the newest chat, or none (the first message starts one).
  const [openId, setOpenId] = useState<number | null | undefined>(undefined)
  const [pending, setPending] = useState<Said | null>(null)
  const [landed, setLanded] = useState<VoiceCommand | null>(null)
  const [error, setError] = useState("")
  const [ticks, setTicks] = useState<Ticks>({})
  const [cancelled, setCancelled] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  const chats = useInfiniteQuery({
    queryKey: ["chats"],
    queryFn: ({ pageParam }) => get<Page<Chat>>(`voice/chats/?page=${pageParam}&page_size=${PAGE}`, token),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token,
  })
  const chatRows = chats.data?.pages.flatMap((p) => p.results) ?? []
  useEffect(() => {
    if (openId === undefined && chats.data) setOpenId(chats.data.pages[0]?.results[0]?.id ?? null)
  }, [openId, chats.data])

  // Newest page first; each further page is older.
  const messages = useInfiniteQuery({
    queryKey: ["chat", openId],
    queryFn: ({ pageParam }) => get<Page<VoiceCommand>>(`voice/chats/${openId}/messages/?page=${pageParam}&page_size=${PAGE}`, token),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !!token && !!openId,
  })
  // A just-finished message shows at once, before the chat refetches.
  const thread = useMemo(() => {
    const rows = new Map((messages.data?.pages ?? []).flatMap((p) => p.results).map((m) => [m.id, m]))
    const known = landed && rows.get(landed.id)
    if (landed && landed.chat === openId && (!known || known.updated_at < landed.updated_at)) rows.set(landed.id, landed)
    return [...rows.values()].sort((a, b) => a.id - b.id)
  }, [messages.data, landed, openId])
  const lastId = thread.at(-1)?.id
  const busy = !!pending

  // Follow the conversation to its newest line (not when earlier messages load above).
  useEffect(() => {
    follow.current = true
  }, [lastId, pending, error, openId, ticks, cancelled])

  const openChat = (id: number | null) => {
    if (busy) return
    audio.stop()
    setOpenId(id)
    setLanded(null)
    setError("")
    setCancelled(false)
    setSheetOpen(false)
  }
  const when = (iso: string) => {
    const at = new Date(iso)
    return isoDay(at) === isoDay() ? at.toLocaleTimeString(trLocale(), { hour: "numeric", minute: "2-digit" }) : dayLabel(isoDay(at))
  }
  const room = useAnimatedStyle(() => ({ height: keyboard.open.value * keyboard.height.value }))

  if (!token) return <Redirect href="/" />

  const title = chatRows.find((c) => c.id === openId)?.title
  const loading = openId === undefined || (!!openId && messages.isPending)
  return (
    <View className="flex-1 bg-paper">
      <StatusBar style="dark" />
      <View className="flex-row items-center justify-between px-4" style={{ paddingTop: insets.top + 10 }}>
        <RoundButton size={56} bg="#ffffff" label={tr("nav.back")} onPress={() => (audio.stop(), router.back())}>
          <BackIcon size={20} color="#000" />
        </RoundButton>
        <Text className="text-[22px] text-black">{tr("screen.bolo.title")}</Text>
        <RoundButton size={56} bg="#ffffff" label={muted ? tr("bolo.unmute") : tr("bolo.mute")} onPress={() => (muted || audio.stop(), toggle())}>
          {muted ? <MutedIcon size={20} color="#000" /> : <VolumeIcon size={20} color="#000" />}
        </RoundButton>
      </View>

      <View className="mt-[18px] flex-1 rounded-t-[32px] bg-deep px-5 pt-6">
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="text-xl leading-[25px] text-ink">{tr("screen.bolo.title")}</Text>
            <Text numberOfLines={1} className="text-sm text-ink-muted">
              {title || tr("bolo.sub")}
            </Text>
          </View>
          <RoundButton size={44} bg={tokens.surface} label={tr("bolo.chatsTitle")} onPress={() => busy || setSheetOpen(true)}>
            <ListIcon size={18} />
          </RoundButton>
        </View>
        <ScrollView
          ref={scroller}
          className="-mx-5"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, gap: 16, paddingBottom: insets.bottom + 12 + 66 + 20, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          // Keeps following while the keyboard's room grows and steps come in, until the reader scrolls themselves.
          onContentSizeChange={() => follow.current && scroller.current?.scrollToEnd({ animated: true })}
          onScrollBeginDrag={() => (follow.current = false)}
        >
          {messages.hasNextPage && (
            <Pressable accessibilityRole="button" onPress={() => messages.fetchNextPage()} className="h-9 items-center justify-center self-center rounded-full bg-surface px-4 active:opacity-80">
              <Text className="text-[13px] text-ink">{tr("bolo.earlier")}</Text>
            </Pressable>
          )}
          {loading ? (
            <View className="gap-4">
              <View className="self-end">
                <Skeleton width={160} height={40} color={tokens.surface} radius={22} />
              </View>
              <Skeleton width="100%" height={120} color={tokens.surface} radius={24} />
            </View>
          ) : (
            thread.length === 0 && !pending && <Greeting />
          )}
          {thread.map((m) => (
            <Message key={m.id} m={m} open={m.id === lastId && !busy} when={when(m.created_at)} onAnswer={(label) => bar.current?.say(label)} onPlay={() => audio.play(m)} />
          ))}
          {pending && <UserBubble said={pending} />}
          {pending && <Working ticks={ticks} audio={!!pending.audio} onCancel={() => bar.current?.cancel()} />}
          {cancelled && (
            <Text accessibilityLiveRegion="polite" className="text-center text-sm text-ink-muted">
              {tr("bolo.cancelled")}
            </Text>
          )}
          {!!error && (
            <Text accessibilityLiveRegion="polite" className="text-center text-sm text-red-ink">
              {error}
            </Text>
          )}
          <Animated.View style={room} />
        </ScrollView>
      </View>

      <SpeakBar
        ref={bar}
        token={token}
        chat={openId ?? null}
        bubbles={false}
        fade={tokens.deep}
        onSent={(s) => (setPending(s), setTicks({}), setError(""), setCancelled(false), audio.stop())}
        onProgress={setTicks}
        onCancelled={() => (setPending(null), setCancelled(true))}
        onFailed={(message) => (setPending(null), setError(message))}
        onLanded={(c) => {
          setPending(null)
          setLanded(c)
          if (c.chat !== null && c.chat !== openId) setOpenId(c.chat)
          // Whatever it wrote, every screen's figures follow.
          qc.invalidateQueries()
          if (!useMuted.getState().muted) audio.play(c)
        }}
      />
      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)}>
        <ChatList chats={chatRows} openId={openId ?? null} onOpen={openChat} more={!!chats.hasNextPage} onMore={() => chats.fetchNextPage()} />
      </Sheet>
    </View>
  )
}
