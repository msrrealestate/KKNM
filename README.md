# KN VOCAB — with review-due web push notifications

The single-file app, plus the smallest server that can wake a phone while the browser is closed.

```
index.html                 the app (Arabic RTL, dark, localStorage). Only notification bits were added.
sw.js                      service worker: shows the notification, opens the app on tap
manifest.webmanifest       install metadata (needed for iOS home-screen push)
icons/                     app icons (192 / 512 / apple-touch)
api/vapid-public.js        GET  -> the public VAPID key the browser needs to subscribe
api/subscribe.js           POST -> create, PUT -> update the due times, DELETE -> remove the record
api/push-test.js           POST -> send one test push to that visitor
api/send-due.js           GET  -> the scheduled sender
lib/store.js               subscription store (Upstash Redis over REST, from Vercel Marketplace)
lib/push.js                web-push send wrapper
lib/http.js                small request/response helpers
vercel.json                the 15-minute schedule
vercel.cron-fallback.json  same thing as a classic daily Cron Job, if Schedules are unavailable
.env.example               every variable the project reads
```

## How the schedule works

The browser owns the schedule; the server only holds a copy of the next due times.

1. The app's existing ladder (1 day / 3 days / 1 week) still builds `state.reminders`.
2. After every save, review and page open, `pushDuePlan()` sends the still-future due times to
   `PUT /api/subscribe` (debounced 1.5 s). Each entry is `{ dueAt, count }`, where `count` is how many
   words that batch covers.
3. Every 15 minutes `GET /api/send-due` walks the store. A record is only pushed when
   `dueAt <= now`. All batches that are due at that moment go out as **one** notification with the
   summed word count, and those due times are then deleted, so nothing repeats.
4. A record synced in the last 5 minutes is skipped: the page is open, and the in-page alert
   already handled it.
5. A push service answering 404/410 means the browser dropped the subscription; the record is deleted.

Nothing in the page is a secret. The VAPID keys and the store token live only in Vercel environment
variables.

## Environment variables

| Name | What it is |
| --- | --- |
| `VAPID_PUBLIC_KEY` | public key, also served to the browser by `/api/vapid-public` |
| `VAPID_PRIVATE_KEY` | private key, server only |
| `VAPID_SUBJECT` | `https://kn-vocab.vercel.app/` (or a `mailto:`); optional, defaults to that URL |
| `KV_REST_API_URL` | added by the Marketplace Redis integration |
| `KV_REST_API_TOKEN` | added by the Marketplace Redis integration |
| `CRON_SECRET` | optional. If set, `/api/send-due` requires `Authorization: Bearer <secret>` or `?key=<secret>` |

`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are read too, so either naming works.

If the store variables are missing the site still works: `/api/subscribe` answers 503 and the app
falls back to in-page reminders only.

## The schedule

`vercel.json` uses Vercel **Schedules** (the successor to Cron Jobs):

```json
"schedules": { "kn-vocab-due-check": { "schedule": "*/15 * * * *", "path": "/api/send-due", "requestMethod": "GET" } }
```

On Hobby, Schedules may run at most once every 15 minutes, with a 15-minute jitter window, so a due
notification can arrive up to ~15 minutes late. 96 runs a day, well inside the 5,000 monthly runs.

If Schedules are not available on the account, replace `vercel.json` with `vercel.cron-fallback.json`
(a classic daily Cron Job at 15:00 UTC). Same endpoint, once a day.

Any external scheduler can hit the same URL instead: `GET /api/send-due?key=<CRON_SECRET>`.

## Local test

```bash
npm install
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

There is no build step. Serve the folder and the app runs; the API routes need `vercel dev` or a
deployment.
