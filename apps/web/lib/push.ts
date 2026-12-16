"use client"

import { initializeApp } from "firebase/app"
import { getMessaging, getToken, onMessage } from "firebase/messaging"

import { client } from "@/lib/client/client.gen"

// Firebase's web config and VAPID key are public by design (they only identify the project). Unset: no pushes,
// the inbox still works.
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}
const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY

export const pushSupported = () =>
  !!config.apiKey &&
  !!VAPID_KEY &&
  "Notification" in window &&
  "serviceWorker" in navigator &&
  "PushManager" in window

let messaging: ReturnType<typeof getMessaging> | null = null

/** Ask for permission (only from a click: browsers block prompts made on load), then register this browser's
 *  token with the API. With permission already given it just refreshes the token. Resolves to whether pushes
 *  are on. `onForeground` gets pushes that arrive while a tab is in front (the browser shows no notification). */
export async function enablePush(
  onForeground: (title: string, body: string) => void
): Promise<boolean> {
  if (!pushSupported()) return false
  if ((await Notification.requestPermission()) !== "granted") return false
  const worker = await navigator.serviceWorker.register(
    `/firebase-messaging-sw.js?config=${encodeURIComponent(JSON.stringify(config))}`
  )
  if (!messaging) {
    messaging = getMessaging(initializeApp(config))
    onMessage(messaging, (m) =>
      onForeground(m.notification?.title ?? "", m.notification?.body ?? "")
    )
  }
  const token = await getToken(messaging, {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: worker,
  })
  await client.put({
    url: "/api/v1/notifications/devices/",
    body: { token, platform: "WEB" },
  })
  return true
}
