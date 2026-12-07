import { useState, type ComponentProps } from "react"
import { ActivityIndicator, Pressable, TextInput, View } from "react-native"
import Animated, { FadeIn } from "react-native-reanimated"

import { EyeIcon, EyeOffIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { ApiError } from "@/lib/api"
import { useLiftOnFocus } from "@/lib/keyboard"
import { FADE } from "@/lib/motion"
import tokens from "../../tokens"

// Copy is the API's en-IN catalog (backend modules/i18n/catalogs/en-IN.json).
export function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return "Couldn't reach the server. Check your internet."
  if (e.status === 429) return "Too many wrong tries. Try again in a minute."
  if (e.code === "AUTHENTICATION_FAILED") return "Wrong username or password."
  if (e.details.username) return "That username is already taken."
  if (e.details.password) return "Use at least 8 characters, and nothing too easy to guess."
  if (e.details.shop_name) return "Enter your shop's name."
  return "Something went wrong. Please try again."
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
        accessibilityLabel={visible ? "Hide password" : "Show password"}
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
        <Text accessibilityRole="alert" className="text-sm text-red-ink">{text}</Text>
      </View>
    </Animated.View>
  )
}

export function PrimaryButton({ label, busyLabel, busy, onPress }: { label: string; busyLabel?: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-lime active:scale-[0.98] active:opacity-85 disabled:opacity-60"
    >
      {busy && <ActivityIndicator color="#000" />}
      <Text weight="medium" className="text-base text-black">{busy && busyLabel ? busyLabel : label}</Text>
    </Pressable>
  )
}
