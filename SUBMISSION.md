# Netlify Unwrapped — form response (Week 1)

Submit at https://www.netlify.com/unwrapped/submit/ (sign in with Netlify first).
**Deadline:** Mon Dec 7, 11:59pm PT = Tue Dec 8, 1:29pm IST. **After submitting, don't push to `master` until winners are announced (Dec 18).**

| Field | Answer |
|---|---|
| Your name | Amit Kumar Sharma |
| Email | the email on your Netlify account |
| Teammates | none (solo) |
| App name | Wishlist Unwrap |
| One-line description | A snowy holiday wishlist where friends secretly claim gifts, so nobody doubles up and you only see who got you what on unwrap day. |
| Live site URL | https://wishlist-unwrap.netlify.app |
| Netlify team (slug) | ksamit1110 |
| Track | Track 1 |
| Theme | Gifting |
| Netlify primitive | Netlify Server |
| Code link (optional) | leave blank (the repo is private), or make https://github.com/amit-ksh/netlify-unwrapped public first |
| Test credentials | None needed: no login. Create a list, add a gift, open the share link in a private window to claim it, then press "Unwrap now" on your list to see the reveal. |

## How the app uses Netlify Server (paste as is)

> The whole backend is a Hono app on Netlify Server, and it's what keeps the surprise intact. The server enforces secrecy with separate owner and giver views, so the owner never receives claim data before unwrap day. Claims are atomic under a Postgres row lock: items can have a quantity (e.g. 5 friends chip in), each person gets one gift per list (checked by browser token plus a salted IP hash, with a "shared Wi-Fi" override), and gift-card vouchers stay sealed until the reveal. Because the server is long-running, it streams live "just claimed" updates over Server-Sent Events. It also fetches product previews with SSRF protection, stores uploaded gift photos in Netlify Blobs, and renders per-list share previews for chat apps. Data lives in Netlify Database, with migrations run on deploy.

## Shorter version (if the field is limited)

> A Hono backend on Netlify Server keeps claims secret until unwrap day, makes claims atomic (quantities, one gift per person), streams live updates over SSE, and handles photo uploads (Blobs) and safe link previews.

## Social post (#NetlifyUnwrapped)

> Built Wishlist Unwrap for #NetlifyUnwrapped 🎁❄️ Share a wishlist, friends secretly claim gifts (no duplicates, vouchers stay sealed), and on unwrap day you open them one by one under the snow. Netlify Server + Database + Blobs. Try it → https://wishlist-unwrap.netlify.app
