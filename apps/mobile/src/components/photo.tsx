import { Image } from "expo-image"
import { ImageManipulator, SaveFormat } from "expo-image-manipulator"
import * as ImagePicker from "expo-image-picker"
import { useState, type ReactNode } from "react"
import { Platform, Pressable, View } from "react-native"

import { ErrorNote, PrimaryButton, errorText } from "@/components/form"
import { CameraIcon, ImageIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons"
import { Text } from "@/components/text"
import { API_URL, del, put, type Session } from "@/lib/api"
import { initials } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { FADE } from "@/lib/motion"
import { useSession } from "@/lib/session"
import tokens from "../../tokens"

const SIDE = 256

/** "parties/3" or "me": where a photo lives on the API. The URL changes with each new photo. */
export const photoSrc = (path: string, key?: string | null) => (key ? `${API_URL}/api/v1/${path}/photo/?v=${key}` : null)

/** A round face: the photo when there is one, else the name's initials. `src` is a server URL (sent with the
 *  session's token, as photos are served only to the shop's owner) or a local file just picked. */
export function Face({ name, src, size, token, bg = tokens.raised }: { name: string; src: string | null; size: number; token: string; bg?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg }} className="items-center justify-center overflow-hidden">
      {src ? (
        <Image
          accessibilityIgnoresInvertColors
          source={src.startsWith(API_URL) ? { uri: src, headers: { Authorization: `Token ${token}` } } : { uri: src }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={FADE}
        />
      ) : (
        <Text weight="semibold" style={{ fontSize: size < 64 ? 14 : Math.round(size / 3) }} className="text-ink">
          {initials(name)}
        </Text>
      )}
    </View>
  )
}

/** A new photo (a local file), null to remove it, or undefined to leave it. */
export type PhotoChange = string | null | undefined

/** The camera or the gallery, cropped square, then a centred 256 px JPEG. Redrawing it drops the camera's hidden
 *  details (location included), and keeps it far under the server's 1 MB limit. Null when cancelled. */
async function pick(camera: boolean): Promise<string | null> {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error("camera")
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: "images", allowsEditing: true, aspect: [1, 1], quality: 1 }
  const res = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options))
  const a = res.assets?.[0]
  if (res.canceled || !a) return null
  const side = Math.min(a.width, a.height)
  const image = await ImageManipulator.manipulate(a.uri)
    .crop({ originX: (a.width - side) / 2, originY: (a.height - side) / 2, width: side, height: side })
    .resize({ width: SIDE, height: SIDE })
    .renderAsync()
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.86 })).uri
}

/** The upload body: on the phone a file reference, in a browser the bytes. */
async function photoForm(uri: string) {
  const form = new FormData()
  if (Platform.OS === "web") form.append("photo", await (await fetch(uri)).blob(), "photo.jpg")
  else form.append("photo", { uri, name: "photo.jpg", type: "image/jpeg" } as unknown as Blob)
  return form
}

/** Saves a photo change at `path` ("parties/3" or "me"): PUT a new one, DELETE to remove, nothing when unchanged. */
export async function savePhoto<T>(path: string, change: PhotoChange, token: string): Promise<T | undefined> {
  if (change === undefined) return undefined
  if (change === null) return (await del(`${path}/photo/`, token)) as T
  return put<T>(`${path}/photo/`, await photoForm(change), token)
}

/** Optional photo for a form: the round preview, then take one, choose one, or remove it. */
export function PhotoField({ name, src, change, onChange, token }: { name: string; src: string | null; change: PhotoChange; onChange: (c: PhotoChange) => void; token: string }) {
  const { t } = useI18n()
  const [error, setError] = useState("")
  const shown = change === null ? null : (change ?? src)
  const get = async (camera: boolean) => {
    setError("")
    try {
      const uri = await pick(camera)
      if (uri) onChange(uri)
    } catch (e) {
      setError(e instanceof Error && e.message === "camera" ? t("photo.camera") : t("photo.bad"))
    }
  }
  return (
    <View className="gap-4">
      <View className="flex-row items-center gap-4">
        <Pressable accessibilityRole="button" accessibilityLabel={shown ? t("photo.change") : t("photo.add")} onPress={() => get(false)} className="active:opacity-80">
          <View style={{ borderStyle: shown ? "solid" : "dashed", borderColor: shown ? "transparent" : tokens.hairline }} className="rounded-full border-2 p-[3px]">
            <Face name={name || "?"} src={shown} size={72} token={token} />
          </View>
          <View style={{ borderColor: tokens.surface }} className="absolute -bottom-0.5 -right-0.5 size-7 items-center justify-center rounded-full border-[3px] bg-lime">
            {shown ? <PencilIcon size={12} color={tokens.deep} /> : <PlusIcon size={14} color={tokens.deep} />}
          </View>
        </Pressable>
        <View className="flex-1 items-start gap-2">
          <Text className={`text-sm ${error ? "text-red-ink" : "text-ink-muted"}`}>{error || t("photo.optional")}</Text>
          {shown && (
            <Pressable
              accessibilityRole="button"
              onPress={() => onChange(src ? null : undefined)}
              style={{ height: 34, backgroundColor: "rgba(239,73,73,0.16)" }}
              className="flex-row items-center gap-1.5 rounded-full px-3.5 active:opacity-70"
            >
              <TrashIcon size={14} color={tokens["red-ink"]} />
              <Text weight="medium" className="text-sm text-red-ink">
                {t("photo.remove")}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
      <View className="flex-row gap-3">
        <PhotoButton label={t("photo.take")} onPress={() => get(true)} icon={<CameraIcon size={18} />} />
        <PhotoButton label={t("photo.choose")} onPress={() => get(false)} icon={<ImageIcon size={18} />} />
      </View>
    </View>
  )
}

function PhotoButton({ label, icon, onPress }: { label: string; icon: ReactNode; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ height: 48 }} className="flex-1 flex-row items-center justify-center gap-2 rounded-full bg-raised px-3 active:opacity-70">
      {icon}
      <Text weight="medium" numberOfLines={1} className="shrink text-sm text-ink">
        {label}
      </Text>
    </Pressable>
  )
}

/** The signed-in shop's photo, from the session. */
export const shopPhoto = (s: Session) => photoSrc("me", (s.shop as { photo_key?: string | null }).photo_key)

/** The shop's own photo: change or remove it, then the session carries the new one. */
export function ShopPhotoForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n()
  const { session, set } = useSession()
  const [change, setChange] = useState<PhotoChange>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  if (!session) return null
  const submit = async () => {
    if (change === undefined) return onDone()
    setBusy(true)
    setError("")
    try {
      const me = await savePhoto<Omit<Session, "token">>("me", change, session.token)
      if (me) set({ ...session, shop: { ...session.shop, ...me.shop } })
      onDone()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text weight="light" className="text-[26px] leading-[32px] text-ink">
          {t("photo.shop")}
        </Text>
        <Text className="text-[15px] leading-[21px] text-ink-muted">{t("photo.shopSub")}</Text>
      </View>
      <PhotoField name={session.shop.name} src={shopPhoto(session)} change={change} onChange={setChange} token={session.token} />
      <ErrorNote text={error} />
      <PrimaryButton label={t("form.save")} busyLabel={t("form.saving")} busy={busy} onPress={submit} />
    </View>
  )
}
