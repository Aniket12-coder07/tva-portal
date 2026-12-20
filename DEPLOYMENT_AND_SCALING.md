# Trisha Victory Academy — Deployment, Cloud Video & Scaling Guide

Complete production setup for running TVA Portal independently 24/7 with **Backblaze B2 + Bunny CDN HLS video**, **Supabase (Auth, PostgreSQL, RLS, Edge Functions, Email)**, **FFmpeg Transcoding Server**, and **Vercel**.

---

## 1. Run the Database Migration in Supabase

1. Open **Supabase Dashboard → SQL Editor**.
2. Paste and run **`supabase/migrations/202612200001_full_platform_upgrade.sql`**.
   - Idempotent (safe to re-run).
   - Creates `student_batches`, `mentor_batches`, `video_progress`, `user_devices`, `current_affairs`, `notifications`, `notification_reads`, and `question-images` storage bucket.
   - Expands `staff.role` to `('owner', 'uploader', 'mentor')`.
   - Expands `batch_videos`, `materials`, `practice_tests`, `practice_questions`, and `students` (`student_code`, `phone`, `bio`).
   - Applies RLS policies and explicit `GRANT`s for `authenticated` and `service_role`.

---

## 2. Change Owner Email & Password (Do Not Hardcode Passwords)

Target Owner email: `academytrishavictory@gmail.com`

**Option A (inside the portal):**
1. Sign in at `/owner` with the current Owner account.
2. Open **Owner Settings** (`/owner/settings`).
3. Update **Owner Login Email** to `academytrishavictory@gmail.com` and set your **strong password**.
4. Set **Owner Alert Email** to `academytrishavictory@gmail.com` and save.

**Option B (Supabase Dashboard):**
1. Open **Supabase Dashboard → Authentication → Users**.
2. Click the current Owner user → update email to `academytrishavictory@gmail.com` and reset password.
3. Also update `public.staff`:
   ```sql
   UPDATE public.staff
   SET email = 'academytrishavictory@gmail.com'
   WHERE role = 'owner';
   ```

> **Security note:** If you ever shared a password in chat or screenshots, change it immediately to a fresh unique password.

---

## 3. Backblaze B2 Private Bucket Setup (5–7 GB+ Direct Uploads)

1. Sign in at [backblaze.com](https://www.backblaze.com) → **Buckets → Create a Bucket**.
   - Name: e.g. `tva-private-videos`
   - Files in Bucket: **Private**
   - Default Encryption: Enabled (SSE-B2)
2. Go to **Application Keys → Add a New Application Key**:
   - Allow access only to `tva-private-videos`.
   - Capabilities: Read & Write (needed for multipart upload and server transcoding).
   - Copy **`keyID`** (`B2_KEY_ID`) and **`applicationKey`** (`B2_APPLICATION_KEY`).
3. Note your bucket's **S3 Endpoint** (e.g. `https://s3.us-west-004.backblazeb2.com`) and **Region** (e.g. `us-west-004`).
4. Configure **CORS Rules** on the bucket (required for browser multipart upload — **`ETag` must be exposed!**):
   - Use the Backblaze B2 CLI or dashboard S3 CORS config:
   ```json
   [
     {
       "corsRuleName": "tva-portal-multipart",
       "allowedOrigins": [
         "http://localhost:5173",
         "https://YOUR-VERCEL-DOMAIN.vercel.app",
         "https://YOUR-CUSTOM-DOMAIN.com"
       ],
       "allowedHeaders": ["*"],
       "allowedOperations": ["s3_put", "s3_get", "s3_head"],
       "exposeHeaders": ["ETag"],
       "maxAgeSeconds": 3600
     }
   ]
   ```

---

## 4. Bunny CDN Pull Zone + Token Auth (Secure HLS Streaming)

1. Sign in at [bunny.net](https://bunny.net) → **CDN → Add Pull Zone**.
   - Origin URL: `https://<B2_BUCKET_NAME>.s3.<B2_REGION>.backblazeb2.com`
   - Name: e.g. `tva-video-stream`
   - Hostname: `https://tva-video-stream.b-cdn.net` (`BUNNY_CDN_HOSTNAME`)
2. Enable **Security → Token Authentication**:
   - Copy the **Token Authentication Key** (`BUNNY_TOKEN_KEY`).
   - Enable **Directory token support** (required so HLS `.m3u8` and `.ts` segments in the same folder share one short-lived `token_path` token).
3. Configure **Headers / CORS** for HLS.js playback:
   - Add `Access-Control-Allow-Origin` for your Vercel/custom domain.
   - Cache static `.ts` segments and thumbnails aggressively (e.g. 7–30 days). Keep `.m3u8` cache short or standard.
4. For reading from a **Private B2 bucket** via Bunny CDN:
   - Either enable **Bunny Origin Authentication** (if supported with your signed URL worker), OR deploy the included **`cloudflare-worker/video-proxy.js`** behind Bunny Pull Zone as origin so Backblaze B2 stays strictly private while Bunny serves cached segments globally.

---

## 5. Deploy & Configure Supabase Edge Functions

Set all required secrets in **Supabase Dashboard → Edge Functions → Secrets** (or CLI `supabase secrets set`):

```env
# Email / Alerts (Resend + Supabase Auth SMTP)
OWNER_ALERT_EMAIL=academytrishavictory@gmail.com
RESEND_API_KEY=re_xxxxxxxxxxxxx
RESEND_FROM_EMAIL=Trisha Victory Academy <alerts@YOUR-VERIFIED-DOMAIN.com>

# Backblaze B2 S3-compatible private bucket
B2_ENDPOINT=https://s3.us-west-004.backblazeb2.com
B2_REGION=us-west-004
B2_BUCKET_NAME=tva-private-videos
B2_KEY_ID=your-b2-key-id
B2_APPLICATION_KEY=your-b2-application-key

# Bunny CDN Pull Zone + Token Auth
BUNNY_CDN_HOSTNAME=tva-video-stream.b-cdn.net
BUNNY_TOKEN_KEY=your-bunny-token-auth-key
BUNNY_URL_TTL_SECONDS=7200

# Optional: Node.js + Express + FFmpeg HLS transcoding webhook
TRANSCODE_WEBHOOK_URL=https://your-ffmpeg-worker.up.railway.app/api/webhooks/transcode
TRANSCODE_WEBHOOK_SECRET=generate-a-long-random-secret
```

Deploy every Edge Function with `--no-verify-jwt` (auth and roles are verified inside each function via `admin.auth.getUser(token)`):

```bash
supabase functions deploy b2-multipart-upload --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy get-signed-video-url --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy manage-devices --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy send-notification-email --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy manage-uploaders --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy get-signed-material-url --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy enroll-student --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy verify-access-code --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy manage-batch-code --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy manage-student-status --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy reverse-geocode --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
supabase functions deploy log-security-alert --no-verify-jwt --project-ref wbtbnjaofljgvuovxgbi
```

### Supabase Auth Email (SMTP via Resend)
1. Open **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**.
2. Enable Custom SMTP using Resend:
   - Host: `smtp.resend.com`, Port: `465`, User: `resend`, Password: your `RESEND_API_KEY`
   - Sender email: `alerts@YOUR-VERIFIED-DOMAIN.com`
   - Sender name: `Trisha Victory Academy`
3. This powers email verification, password reset emails, and magic links.

---

## 6. Deploy FFmpeg HLS Transcoding Server (`server/`)

This Node.js + Express + FFmpeg Docker service converts uploaded MP4/MOV/MKV videos in Backblaze B2 into **adaptive HLS streams (480p, 720p, optional 1080p) + automatic thumbnails**, updates `batch_videos.upload_status` in Supabase, and alerts the owner on failure.

1. Host `server/` using its `Dockerfile` on **Railway**, **Render**, **Fly.io**, or a **VPS** (minimum 2 vCPU / 4 GB RAM + enough temporary disk for 7 GB videos, e.g. 20–30 GB ephemeral volume).
2. Copy `server/.env.example` into your host's environment variables:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET_NAME`, `B2_KEY_ID`, `B2_APPLICATION_KEY`
   - `BUNNY_CDN_HOSTNAME`, `BUNNY_TOKEN_KEY`
   - `TRANSCODE_WEBHOOK_SECRET` (must match the Supabase secret)
   - `ENABLE_1080P=true` (optional; increases CPU & storage)
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `OWNER_ALERT_EMAIL=academytrishavictory@gmail.com`
   - `ALLOWED_ORIGINS=https://YOUR-VERCEL-DOMAIN.vercel.app`
3. Copy the server's public URL into Supabase Edge Function secret `TRANSCODE_WEBHOOK_URL` (`https://<host>/api/webhooks/transcode`).

---

## 7. Deploy Frontend to Vercel

1. Connect GitHub repo `Aniket12-coder07/tva-portal` (branch `main`) in [vercel.com](https://vercel.com).
2. Framework preset: **Vite** (`npm run build` → `dist`).
3. Add Vercel environment variables:
   - `VITE_SUPABASE_URL` = `https://wbtbnjaofljgvuovxgbi.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your Supabase `anon` / `sb_publishable_` key
4. Deploy. `vercel.json` handles SPA rewrites so `/candidate/*`, `/owner/*`, and `/reset-password` reload cleanly.
5. Add your custom domain in **Vercel → Domains** (HTTPS SSL is automatic).
6. Update **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`) to include your Vercel and custom domains (`https://your-domain/candidate`, `https://your-domain/reset-password`, `https://your-domain/**`).

Once deployed, the portal runs completely independently without your local computer running.

---

## 8. Backups, Monitoring & Error Logging

- **Database Backups:** Upgrade Supabase to **Pro** for automated daily backups & Point-in-Time Recovery (PITR). On Free tier, export weekly snapshots with `pg_dump` or scheduled GitHub Action.
- **Uptime Monitoring:** Point [UptimeRobot](https://uptimerobot.com) (free) at:
  - `https://YOUR-VERCEL-DOMAIN.vercel.app`
  - `https://<your-ffmpeg-server>/health`
- **Error Logging:** Check Supabase Edge Function Logs & `server/` container logs, and optionally add a Sentry DSN to both frontend and `server/` before high-scale launch.
- **Cost & Storage Monitoring:**
  - Monitor Backblaze B2 caps & alerts in **B2 → Caps & Alerts**.
  - Monitor Bunny CDN bandwidth in **Bunny → Billing / Analytics**.
  - Set `OWNER_ALERT_EMAIL` to receive failed-upload and security alert notifications.

---

## 9. Scaling & Production Test Checklist (1,000+ Students / 7 GB Videos)

- [ ] **1,000+ registered students:** Verify pagination/indexes on `students`, `video_progress`, `notifications`, and `audit_log` (already indexed in migration). Upgrade Supabase compute tier when concurrent active sessions exceed Free tier limits.
- [ ] **7 GB multipart upload test:** Upload a real 5–7 GB `.mp4` from `/owner/videos`. Confirm parts upload in 10 MB chunks, progress bar advances smoothly, and `ETag` CORS header returns cleanly.
- [ ] **Interrupted upload / pause & resume test:** Mid-upload, click **Pause** (or disconnect network / refresh browser), then resume from the saved upload state without restarting from 0%.
- [ ] **FFmpeg HLS playback test:** Confirm `upload_status` moves `uploading → processing → ready`, thumbnail appears, and HLS player switches between 480p / 720p / 1080p automatically.
- [ ] **Simultaneous playback test:** Load the same signed HLS video across 20+ browsers/devices (laptop + mobile Safari/Chrome/Android) and check Bunny CDN cache hit ratio (`CDN-Cache: HIT`).
- [ ] **Security test:**
  - Confirm a student **cannot** play another batch's video or download private B2 URLs directly without a signed Bunny token.
  - Confirm watermark shows student ID (`TVA-XXXX`), name, email, and live timestamp on both video and notes.
  - Confirm concurrent device limit triggers a security alert and **Revoke Device / Revoke All Sessions** logs the student out.
  - Confirm **Download** button only appears on materials where `allow_download` is enabled.
- [ ] **Mobile playback test:** Test on Android Chrome and iOS Safari for fullscreen, speed controls, resume position, notifications bell, and global search.
- [ ] **Role isolation test:** Confirm **Mentor** can access Overview, Content, Current Affairs, Practice Tests, and Assignments — and **cannot** access Students, Locations, Batches, Results, Feedback, Video Manager, Audit Log, or Owner Settings.
