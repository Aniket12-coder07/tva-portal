# Trisha Victory Academy — Deployment, Cloud Video & Scaling Guide

Complete production setup for running TVA Portal independently 24/7 with **IDrive e2 (Singapore) private video storage**, **Cloudflare Worker Signed CDN Proxy** *(free replacement for Bunny CDN!)*, **Supabase (Auth, PostgreSQL, RLS, Edge Functions, Email)**, **FFmpeg HLS Transcoding Server**, and **Vercel**.

---

## 1. Live Storage Architecture (No Bunny CDN or Backblaze Required!)

| Layer | Service | Status |
|---|---|---|
| **Database, Auth, RLS, Edge APIs** | **Supabase** (`wbtbnjaofljgvuovxgbi`, `ap-south-1` Mumbai) | **LIVE** |
| **Private Video Storage (5–7 GB+)** | **IDrive e2** (`tva-private-videos`, `ap-southeast-1` Singapore) | **LIVE** |
| **Signed Video Delivery (Default)** | Direct 1-hour S3 presigned URLs from IDrive e2 | **LIVE** |
| **Global Edge Caching CDN (Optional, Free Tier)** | **Cloudflare Worker Signed Proxy** (`cloudflare-worker/`) | **Ready to deploy** |
| **Adaptive HLS Transcoding (Optional)** | Node.js + Express + FFmpeg Docker (`server/`) | **Ready to deploy** |
| **Frontend Hosting** | **Vercel** (`Aniket12-coder07/tva-portal`) | Connect repo |

> **Why Cloudflare Worker instead of Bunny CDN?**  
> Bunny CDN and Backblaze B2 caused login/access issues. **Cloudflare Worker** works smoothly worldwide & in India, gives **100,000 free requests/day**, edge-caches immutable HLS `.ts` segments (saving IDrive e2 egress!), keeps your IDrive e2 bucket 100% private via AWS SigV4 signing, and enforces short-lived HMAC-SHA256 expiring directory tokens.

---

## 2. Deploy the Cloudflare Worker Signed CDN Proxy (Free Bunny CDN Alternative)

1. Sign up/log in at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. On your computer inside `c:\Users\Neha\TVA system\cloudflare-worker`:
   ```powershell
   npx wrangler login
   npx wrangler deploy
   ```
3. Copy your deployed Worker URL (e.g. `https://tva-video-proxy.YOUR-SUBDOMAIN.workers.dev`).
4. Generate a long random signing secret (e.g. 64 hex characters) and set Worker secrets:
   ```powershell
   npx wrangler secret put CDN_SIGNING_SECRET
   npx wrangler secret put ORIGIN_S3_ENDPOINT   # s3.ap-southeast-1.idrivee2.com
   npx wrangler secret put ORIGIN_REGION        # ap-southeast-1
   npx wrangler secret put ORIGIN_BUCKET        # tva-private-videos
   npx wrangler secret put ORIGIN_ACCESS_KEY    # IDrive e2 Access Key ID
   npx wrangler secret put ORIGIN_SECRET_KEY    # IDrive e2 Secret Access Key
   ```
5. In `cloudflare-worker/wrangler.toml`, replace `ALLOWED_ORIGIN = "*"` with your exact Vercel/custom domain after testing, and run `npx wrangler deploy` again.
6. Save these 2 matching secrets in **Supabase → Edge Functions → Secrets**:
   - `CDN_PROXY_URL` = `https://tva-video-proxy.YOUR-SUBDOMAIN.workers.dev`
   - `CDN_SIGNING_SECRET` = *(exact same secret as step 4)*

Playback priority in `get-signed-video-url` is automatically:
1. **Cloudflare Worker Signed Proxy** *(when `CDN_PROXY_URL` + `CDN_SIGNING_SECRET` are set)*
2. **Bunny CDN** *(optional legacy fallback if ever set)*
3. **Direct IDrive e2 presigned URL** *(active immediately with zero extra setup!)*

---

## 3. Supabase Edge Function Secrets

Manage secrets at: https://supabase.com/dashboard/project/wbtbnjaofljgvuovxgbi/functions/secrets

```env
# Already live on Supabase:
OWNER_ALERT_EMAIL=academytrishavictory@gmail.com
B2_S3_ENDPOINT=https://s3.ap-southeast-1.idrivee2.com
B2_REGION=ap-southeast-1
B2_BUCKET_NAME=tva-private-videos
B2_KEY_ID=<your-idrive-e2-access-key-id>
B2_APP_KEY=<your-idrive-e2-secret-access-key>

# Optional: Free Cloudflare Worker CDN Proxy (Bunny CDN replacement)
CDN_PROXY_URL=https://tva-video-proxy.YOUR-SUBDOMAIN.workers.dev
CDN_SIGNING_SECRET=<long-random-secret>

# Optional: Resend email alerts
RESEND_API_KEY=re_xxxxxxxxxxxxx
RESEND_FROM_EMAIL=Trisha Victory Academy <alerts@YOUR-VERIFIED-DOMAIN.com>

# Optional: Node.js + Express + FFmpeg HLS transcoding webhook
TRANSCODE_WEBHOOK_URL=https://your-ffmpeg-worker.up.railway.app/api/webhooks/transcode
TRANSCODE_WEBHOOK_SECRET=<long-random-secret>
```

Deploy Edge Functions with `--no-verify-jwt`:
```powershell
npx supabase functions deploy b2-multipart-upload get-signed-video-url manage-devices send-notification-email manage-uploaders get-signed-material-url enroll-student --no-verify-jwt --remote=wbtbnjaofljgvuovxgbi
```

---

## 4. Resend SMTP (Auth Emails: Verification & Password Reset)

1. Create a free account at [resend.com](https://resend.com) and add/verify your domain (or test with `onboarding@resend.dev`).
2. Add `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in **Supabase → Edge Functions → Secrets**.
3. Open **Supabase Dashboard → Authentication → SMTP Settings** and enable Custom SMTP:
   - Host: `smtp.resend.com` · Port: `465` · User: `resend` · Password: your `RESEND_API_KEY`
   - Sender name: `Trisha Victory Academy`

---

## 5. FFmpeg HLS Transcoding Server (`server/`) — Optional

Converts uploaded MP4/MOV/MKV files in IDrive e2 into **adaptive HLS (480p / 720p / optional 1080p) + automatic thumbnails**, marks `upload_status = 'ready'`, and notifies enrolled students.

1. Deploy `server/` via its `Dockerfile` on **Railway**, **Render**, **Fly.io**, or a **VPS** (minimum 2 vCPU / 4 GB RAM + 20–30 GB temp disk).
2. Set environment variables using `server/.env.example`.
3. Put the deployed endpoint URL (`https://<host>/api/webhooks/transcode`) into Supabase secret `TRANSCODE_WEBHOOK_URL`.

---

## 6. Vercel Frontend & Custom Domain

1. Connect GitHub repo `Aniket12-coder07/tva-portal` (branch `main`) in [vercel.com](https://vercel.com).
2. Framework: **Vite** (`npm run build` → `dist`).
3. Add env vars:
   - `VITE_SUPABASE_URL` = `https://wbtbnjaofljgvuovxgbi.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your Supabase publishable/anon key
4. Update **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`) to include your Vercel/custom domain (`/candidate`, `/reset-password`, `/**`).

---

## 7. Backups, Monitoring & CI

- **CI Build Check:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `npm ci && npm run build` automatically on every push to `main`.
- **Uptime Monitoring:** Point [UptimeRobot](https://uptimerobot.com) (free) at your Vercel URL, Cloudflare Worker `/health`, and FFmpeg server `/health`.
- **Database Backups:** Enable automated daily backups on Supabase Pro, or run scheduled `pg_dump` snapshots.
- **Storage Monitoring:** Monitor IDrive e2 active storage and the **3× free egress** allowance in your IDrive e2 dashboard. (Adding the Cloudflare Worker cache dramatically cuts direct origin egress.)

---

## 8. Final Security & Scale Checklist

- [ ] Rotate any temporary tokens/keys shared during setup (GitHub token, Supabase token, IDrive e2 Access Key).
- [ ] Update Owner password to a fresh strong password in `/owner/settings`.
- [ ] Remove the old developer email from Supabase Organization **Team** after confirming `academytrishavictory@gmail.com` works.
- [ ] Test a real 5–7 GB multipart upload + pause/resume at `/owner/videos`.
- [ ] Confirm a student cannot play another batch's video and sees their dynamic watermark (`TVA-XXXX`, name, email, time).
- [ ] Confirm Mentor accounts cannot open Students, Locations, Batches, Results, Feedback, Video Manager, Audit Log, or Owner Settings.
