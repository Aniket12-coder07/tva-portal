# Trisha Victory Academy — Portal Guide

> **Tagline:** Prepare With Purpose  
> Private, students-only SSB preparation portal with **IDrive e2 (Singapore) private video storage**, **Cloudflare Worker Signed CDN Proxy** *(free Bunny CDN replacement)*, **Supabase Auth/RLS/Edge Functions**, **Mentor & Uploader roles**, and **Owner Command Center**.

For full production deployment (IDrive e2, Cloudflare Worker CDN proxy, FFmpeg HLS server, Edge Function secrets, Resend SMTP, CI, backups, monitoring, and scaling checklist), see **[DEPLOYMENT_AND_SCALING.md](./DEPLOYMENT_AND_SCALING.md)**.

---

## Owner Quick-Start Guide (Plain Language)

Sign in at **`/owner`** using your Owner email and password (or click **Forgot password?** to reset via email).

### 1. Update Owner Credentials & Security Settings
1. Open **Owner Settings** in the left menu (`/owner/settings`).
2. Change your **Owner Login Email** (e.g. `academytrishavictory@gmail.com`) and set a strong password.
3. Configure **Max Concurrent Devices Per Student** (default `2`) and **Owner Alert Email** for security and failed-upload alerts.

### 2. Upload Lectures (5–7 GB+ Direct Upload via IDrive e2 / S3 + Cloudflare CDN)
1. Open **Video Manager** (`/owner/videos`).
2. Choose the target **Batch**, enter title, description, subject, topic, and optional publish schedule.
3. Select a large video file (5–7 GB+ supported). It uploads in **resumable 10 MB multipart chunks** straight to private **IDrive e2 (Singapore)** storage, with progress bar and **Pause / Resume / Retry** support.
   - Files under 50 MB can also fall back to private Supabase Storage.
4. Videos play immediately inside the portal via 1-hour private signed URLs (or via the optional **Cloudflare Worker Signed CDN Proxy** for free edge caching and HLS streaming — no Bunny CDN account needed!).
5. Optional: deploy `server/` (Docker + FFmpeg) for automatic adaptive **HLS (480p / 720p / 1080p)** conversion and thumbnail generation.
6. Students never leave the website and never see YouTube or Google Drive links. Playback includes resume position, speed controls, fullscreen, Next/Previous lecture navigation, and a moving watermark with student code (`TVA-XXXX`), name, email, and live timestamp.

### 3. Add a Batch & Access Code
1. Open **Batches & Codes** (`/owner/batches`).
2. Create a batch (rename inline anytime), optionally require owner approval, and click **Generate / Rotate Code** (shown **once**; stored as a hash).
3. Switch off a code anytime or delete an empty batch.

### 4. Add Study Material, Announcements & Class Schedule
1. Open **Content & Schedule** (Owner) or **Materials & Notices** (Mentor/Uploader).
2. Upload **PDF, Word (`.doc`/`.docx`), PPT (`.ppt`/`.pptx`), or Images (`.jpg`/`.png`/`.webp`)** up to 50 MB.
3. Set **Subject**, target **Batch** (Owner), optional **Schedule Visibility** (`publish_at`), and toggle **Allow students to download** per file (default: view-only).
4. Posting materials or announcements automatically notifies students via the **Notification Bell**.
5. **Owner only:** Add live class schedules with Google Meet links.

### 5. Publish Daily Current Affairs & Defence News
1. Open **Current Affairs** (`/owner/current-affairs`).
2. Post **Daily Current Affairs**, **Defence News**, or **Exam Updates** for all batches or a specific batch. Students are automatically notified.

### 6. Create Practice Tests (Timed / Untimed + Image MCQs + CSV)
1. Open **Practice Tests** (`/owner/practice`).
2. Choose **All Batches** or a specific batch, toggle **Timed** vs **Untimed**, optionally attach an **image** to any MCQ (stored in private `question-images` bucket), or import via CSV:
   `question,option_a,option_b,option_c,option_d,correct_option,explanation`
3. Use **Edit Questions** anytime to update existing tests.

### 7. Manage Students, Devices & Locations
1. Open **Students & Map** (`/owner/students`).
2. Search by name, email, or student code (`TVA-XXXX`), filter by batch or status.
3. Approve, suspend, ban, restore, or **reassign a student's batch**.
4. Expand **Devices** on any student to view active logins and click **Revoke Device** or **Revoke All Sessions** if suspicious account sharing occurs.
5. View approximate (~1 km rounded) login locations on the map.

### 8. Manage Mentors & Uploaders
1. Open **Mentors & Uploaders** (`/owner/uploaders`).
2. Create **Mentor** accounts (auto-review permissions, assignable to specific batches) or **Uploader** accounts (optional review toggle).
3. Neither Mentors nor Uploaders can access Students, Locations, Batches, Results, Feedback, Video Manager, Deletion Requests, Audit Log, or Owner Settings.

### 9. Post & Review Assignments, Results Wall & Feedback Cards
- **Assignments:** Post worksheets, review student uploads without restrictions, score & attach feedback, and set retention days.
- **Results Wall / Feedback Cards:** Publish consented entries to automatically update the public Start Screen.

---

## Deploying to Vercel & Cloud Infrastructure

1. Push code to GitHub (never commit `.env` or secret tokens).
2. Import the repository in **Vercel** with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Follow **[DEPLOYMENT_AND_SCALING.md](./DEPLOYMENT_AND_SCALING.md)** to configure the optional free Cloudflare Worker CDN proxy, Resend SMTP, and FFmpeg HLS server.
