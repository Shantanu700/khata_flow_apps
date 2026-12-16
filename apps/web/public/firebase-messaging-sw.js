// Shows KhataFlow's pushes while no tab of the app is in front; a click opens the link the API sent
// (/?open=<screen>&n=<id>). The Firebase web config comes in this script's URL (lib/push.ts registers it).
// Keep the version in step with the "firebase" package in package.json.

// Any push: tell the open tabs, so their bell counts update without waiting for focus.
self.addEventListener("push", (event) => {
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((tabs) => tabs.forEach((tab) => tab.postMessage({ type: "kf-notification" }))))
})

importScripts("https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js")
importScripts("https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js")

firebase.initializeApp(JSON.parse(new URL(location.href).searchParams.get("config")))
firebase.messaging()
