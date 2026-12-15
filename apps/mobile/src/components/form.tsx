import { useState, type ComponentProps } from "react"
import { ActivityIndicator, Pressable, TextInput, View } from "react-native"
import Animated, { FadeIn } from "react-native-reanimated"

import { EyeIcon, EyeOffIcon, TrashIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { ApiError } from "@/lib/api"
import { tr } from "@/lib/i18n"
import { useLiftOnFocus } from "@/lib/keyboard"
import { FADE } from "@/lib/motion"
import tokens from "../../tokens"

/** A refusal in the shop's language: `error.<CODE>` when the catalog has it, as on the web. */
export function errorText(e: unknown, vars?: Record<string, string | number>) {
  if (!(e instanceof ApiError)) return tr("error.offline")
  if (e.status === 429) return tr("login.tooMany")
  if (e.code === "AUTHENTICATION_FAILED") return tr("login.wrong")
  if (e.details.username) return tr("auth.taken")
  if (e.details.password) return tr("auth.weak")
  if (e.details.shop_name) return tr("auth.shopMissing")
  const key = `error.${e.code}`
  const text = e.code ? tr(key, vars) : key
  return text !== key ? text : tr("error.generic")
}

const FIELD = "h-14 rounded-full bg-raised px-[22px] font-sans text-base text-ink"

export function Input({ invalid, ...props }: ComponentProps<typeof TextInput> & { invalid?: boolean }) {
  const lift = useLiftOnFocus()
  return (
    <TextInput
      placeholderTextColor={tokens["ink-muted"]}
      accessibilityLabel={props.placeholder}
      {...props}
      onFocus={(e) => {
        lift()
        props.onFocus?.(e)
      }}
      className={`${FIELD} ${invalid ? "border-2 border-red-ink" : ""} ${props.className ?? ""}`}
    />
  )
}

export function PasswordInput({ newPassword, ...props }: ComponentProps<typeof Input> & { newPassword?: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <View>
      <Input secureTextEntry={!visible} autoCapitalize="none" autoComplete={newPassword ? "new-password" : "current-password"} className="pr-14" {...props} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? tr("auth.hide") : tr("auth.show")}
        onPress={() => setVisible((v) => !v)}
        className="absolute right-2 top-2 size-10 items-center justify-center rounded-full"
      >
        {visible ? <EyeOffIcon color={tokens["ink-muted"]} /> : <EyeIcon color={tokens["ink-muted"]} />}
      </Pressable>
    </View>
  )
}

// NativeWind doesn't style Reanimated views: they only animate, plain Views inside take the classes.
export function ErrorNote({ text }: { text: string }) {
  if (!text) return null
  return (
    <Animated.View entering={FadeIn.duration(FADE)}>
      <View className="rounded-[20px] bg-danger-soft/15 px-5 py-3">
        <Text accessibilityRole="alert" className="text-sm text-red-ink">
          {text}
        </Text>
      </View>
    </Animated.View>
  )
}

export function PrimaryButton({ label, busyLabel, busy, onPress }: { label: string; busyLabel?: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-lime active:scale-[0.98] active:opacity-85 disabled:opacity-60">
      {busy && <ActivityIndicator color="#000" />}
      <Text weight="medium" className="text-base text-black">
        {busy && busyLabel ? busyLabel : label}
      </Text>
    </Pressable>
  )
}

/** The way out of a confirm sheet ("Keep it"): a grey button, so it reads as one beside the main action. */
export function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-14 items-center justify-center rounded-full bg-raised active:opacity-85">
      <Text weight="medium" className="text-base text-ink">
        {label}
      </Text>
    </Pressable>
  )
}

/** "Remove …" at the foot of an edit sheet: a red-tinted button that opens the confirm step. */
export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ backgroundColor: "rgba(239,73,73,0.16)" }} className="h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70">
      <TrashIcon size={16} color={tokens["red-ink"]} />
      <Text weight="medium" className="text-base text-red-ink">
        {label}
      </Text>
    </Pressable>
  )
}
