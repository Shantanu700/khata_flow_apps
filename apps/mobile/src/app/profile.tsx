import { Redirect, router } from "expo-router"
import { useCallback, useState } from "react"
import { Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Circle, Path } from "react-native-svg"

import { BackIcon, ChevronIcon } from "@/components/icons"
import { LanguageList } from "@/components/language-picker"
import { Face, ShopPhotoForm, shopPhoto } from "@/components/photo"
import { Rise, RoundButton } from "@/components/screen"
import { Sheet } from "@/components/sheet"
import { Text } from "@/components/text"
import { post } from "@/lib/api"
import { initials } from "@/lib/format"
import { useI18n, useLanguages } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

const LogoutIcon = ({ size = 20, color = tokens["red-ink"] }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
  </Svg>
)
const GlobeIcon = () => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={tokens.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx={12} cy={12} r={9} />
    <Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </Svg>
)

/** Design screen 09: the shop, its language, and logging out behind a confirm sheet. */
export default function Profile() {
  const insets = useSafeAreaInsets()
  const { session, set } = useSession()
  const languages = useLanguages()
  const { t } = useI18n()
  const [sheet, setSheet] = useState<"language" | "logout" | "photo" | null>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const show = (s: "language" | "logout" | "photo") => (setSheet(s), setOpen(true))
  if (!session) return <Redirect href="/" />

  const language = languages.data?.find((l) => l.code === session.shop.preferred_language)?.native_name ?? session.shop.preferred_language
  const logout = () => {
    // The token is dropped on this phone either way; telling the server is best effort.
    post("auth/logout/", {}, session.token).catch(() => {})
    set(null)
    router.replace("/")
  }

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-[18px] px-4" style={{ paddingTop: insets.top + 10 }}>
        <Rise i={0}>
          <View className="flex-row items-center justify-between">
            <RoundButton size={52} bg={tokens.surface} label={t("nav.back")} onPress={() => router.back()}>
              <BackIcon size={20} />
            </RoundButton>
            <Text className="text-xl text-ink">{t("nav.profile")}</Text>
            <View className="size-[52px]" />
          </View>
        </Rise>
        <Rise i={1}>
          <View className="flex-row items-center gap-4 rounded-[32px] bg-surface p-[22px]">
            <Pressable accessibilityRole="button" accessibilityLabel={t("photo.shop")} onPress={() => show("photo")} className="active:opacity-80">
              {shopPhoto(session) ? (
                <Face name={session.shop.name} src={shopPhoto(session)} size={64} token={session.token} bg={tokens.paper} />
              ) : (
                <View className="size-16 items-center justify-center rounded-full bg-paper">
                  <Text weight="semibold" className="text-xl text-black">
                    {initials(session.shop.name)}
                  </Text>
                </View>
              )}
            </Pressable>
            <View className="shrink gap-0.5">
              <Text numberOfLines={2} className="text-[22px] leading-7 text-ink">
                {session.shop.name}
              </Text>
              <Text className="text-sm text-ink-muted">{session.username}</Text>
            </View>
          </View>
        </Rise>
        <Rise i={2}>
          <View className="rounded-[32px] bg-surface px-5 py-1">
            <Pressable accessibilityRole="button" accessibilityLabel={`${t("nav.language")}: ${language}`} onPress={() => show("language")} className="flex-row items-center gap-3.5 py-4 active:opacity-70">
              <GlobeIcon />
              <Text className="flex-1 text-base text-ink">{t("nav.language")}</Text>
              <Text className="text-[15px] text-ink-muted">{language}</Text>
              <ChevronIcon size={14} color={tokens["ink-muted"]} />
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => show("logout")} className="flex-row items-center gap-3.5 border-t border-raised py-4 active:opacity-70">
              <LogoutIcon />
              <Text className="flex-1 text-base text-red-ink">{t("nav.signOut")}</Text>
            </Pressable>
          </View>
        </Rise>
      </View>

      <Sheet open={open} onClose={close}>
        {sheet === "language" && <LanguageList onDone={close} />}
        {sheet === "photo" && <ShopPhotoForm onDone={close} />}
        {sheet === "logout" && (
          <View className="gap-[22px]">
            <View className="size-16 items-center justify-center rounded-full bg-raised">
              <LogoutIcon size={26} />
            </View>
            <View className="gap-2">
              <Text weight="light" className="text-[30px] leading-9 text-ink">
                {t("nav.logoutTitle")}
              </Text>
              <Text className="text-base leading-[23px] text-ink-muted">{t("nav.logoutBody")}</Text>
            </View>
            <View className="gap-2">
              <Pressable accessibilityRole="button" onPress={logout} className="h-14 items-center justify-center rounded-full bg-red active:opacity-85">
                <Text weight="medium" className="text-base text-black">
                  {t("nav.logoutYes")}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={close} className="h-14 items-center justify-center rounded-full bg-raised active:opacity-85">
                <Text weight="medium" className="text-base text-ink">
                  {t("nav.logoutNo")}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </Sheet>
    </View>
  )
}
