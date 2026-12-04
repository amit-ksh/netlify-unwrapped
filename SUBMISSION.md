# Netlify Unwrapped — submission (Week 1)

Submit at https://www.netlify.com/unwrapped/submit/ (sign in to Netlify first).
**Deadline:** Mon Dec 7, 11:59pm PT = Tue Dec 8, 1:29pm IST. **After submitting, don't deploy to production until winners are announced (Dec 18).**

| Field | Value |
|---|---|
| App name | Wishlist Unwrap |
| One-line description | A shared wishlist where friends secretly claim gifts, so nobody doubles up and the owner is never spoiled until unwrap day. |
| Live site URL | https://wishlist-unwrap.netlify.app |
| Netlify team | ksamit1110 (check the team slug in Team settings) |
| Track | Track 1 |
| Theme | Gifting |
| Netlify primitive | Netlify Server |
| Code link (optional) | https://github.com/amit-ksh/netlify-unwrapped (private; make it public first if you include it) |
| Test credentials | None needed: no login. Judges can click "Try the demo" on the home page. |

**How the app uses the primitive** (paste into the form):

> Netlify Server runs the whole backend as a long-running Hono app. It is what keeps the surprise intact: claims are enforced server-side with separate owner and giver views, so the owner never receives claim data before unwrap day. Two friends can never claim the same gift, thanks to an atomic Postgres insert under a row lock. Because the server is long-running, it streams live "just claimed" updates to everyone viewing a list over Server-Sent Events. It also fetches product previews from pasted links with SSRF protection, and renders per-list share previews for chat apps. Data lives in Netlify Database, with migrations run on deploy.

## Social post (#NetlifyUnwrapped)
> Built Wishlist Unwrap for #NetlifyUnwrapped 🎁 Share a wishlist, friends secretly claim gifts, no duplicates, and you only find out who got you what on unwrap day, box by box. Powered by Netlify Server (Hono + live SSE) and Netlify Database. Try the demo: https://wishlist-unwrap.netlify.app

## Before you submit
- [ ] Open the site on your phone, tap "Try the demo", and unwrap all the gifts
- [ ] Create a real list, share it to a second browser, and claim an item; check that the live toast appears
- [ ] Rule check: app created after Dec 1 ✅, deployed on Netlify ✅, free to use through Dec 31 ✅, no login ✅
- [ ] After submitting: deploy freeze until Dec 18
