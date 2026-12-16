// Asks the API to create and push the notifications due now (09:00, 10:00, 11:00 and 21:00 IST).
// The API sleeps on Render's free plan, so the first call may wait about a minute while it wakes.
export default {
  async scheduled(_event, env) {
    const res = await fetch(`${env.API_URL}/api/v1/notifications/run/`, { method: "POST", headers: { "X-Cron-Secret": env.CRON_SECRET } })
    console.log(res.status, await res.text())
  },
}
