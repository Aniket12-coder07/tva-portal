# Trisha Victory Academy — Portal Guide

> **Tagline:** Prepare With Purpose  
> Private, students-only SSB preparation portal and Owner Command Center.

---

## Owner Quick-Start Guide (Plain Language)

Sign in at **`/owner`** using your Owner email and password.

### 1. Add a Batch & Access Code
1. Open **Batches & Codes** in the left menu.
2. Enter the **Batch Name** (e.g. `Lakshya 16`) and the **Unlisted YouTube Playlist URL**.
3. Tick **Require owner approval for new students** if you want to approve each student manually before they can enter (default is off).
4. Click **Create Batch**.
5. On the batch card, click **Generate / Rotate Code**. Copy the code immediately and share it with your batch students — it is shown **once** and stored only as a cryptographic hash.
6. You can click **Switch Off Code** anytime to stop new enrollments for that batch, or **Delete** to remove an empty batch.

### 2. Add Study Material & Announcements
1. Open **Content & Schedule** (Owner) or **Materials & Notices** (Uploader).
2. **Study Material (PDF):** Enter a title, choose a topic (`OIR`, `PPDT`, `TAT/WAT/SRT/SDT`, `GTO`, `Interview`, `Current Affairs`), select a PDF (up to 50 MB), and click **Upload PDF**.
3. **Announcements:** Enter a title, choose **All Batches** or a specific batch, write your message, and click **Post Announcement**.
4. **Class Schedule (Owner only):** Choose a batch, enter the class title, date/time, and Google Meet link, then click **Add Scheduled Class**.

### 3. Post & Review Assignments
1. Open **Assignments** in the left menu.
2. Fill in the title, topic, batch (or All Batches), due date, instructions, and optional worksheet PDF, then click **Post Assignment**.
3. Set **Submission File Retention** (default `90` days) to control how many days after review student files are automatically deleted (scores and feedback remain).
4. Click **Review Submissions** on any assignment to see student uploads, open their files without restrictions, enter a score and feedback text (plus optional feedback PDF), and click **Mark as Reviewed**.

### 4. Approve, Ban, or Suspend a Student
1. Open **Students & Map** in the left menu.
2. Search by name/email or filter by batch and status.
3. Click **Approve** on pending students, **Suspend** (pick an end date and reason), **Ban** (with reason), or **Restore Active**.
4. Banning or suspending a student signs them out immediately and blocks all data access on the server.
5. The map shows approximate (~1 km rounded) login locations only.

### 5. Edit Results Wall & Feedback Cards
1. Open **Results Wall** to add recommended candidates (photo, name, entry, board). You **must** tick **Consent confirmed** before you can publish an entry to the Start Screen.
2. Open **Feedback Cards** to add, reorder, or publish student quotes.
3. Both Results and Feedback automatically update the public Start Screen.

### 6. Add or Remove an Uploader
1. Open **Uploader Accounts** in the left menu.
2. Enter the uploader's email and a temporary password (at least 8 characters).
3. Tick **Allow reviewing assignment submissions** only if you want that uploader to grade assignments (by default it is off).
4. Click **Create Uploader**. Uploaders can never see Students, Locations, Batches, Results, Feedback, Deletion Requests, or the Audit Log.

### 7. Create Practice Tests (Manual or CSV)
1. Open **Practice Tests** in the left menu.
2. Add questions one by one with options A–D, the correct option, and an explanation — or click **Import CSV** using columns:
   `question,option_a,option_b,option_c,option_d,correct_option,explanation`
3. Click **Publish Practice Test**.

---

## Deploying to Vercel (Free Tier)

### 1. Push Code to GitHub
Make sure `.env` is **not** committed (`.gitignore` already excludes `.env`). Push your repository to GitHub.

### 2. Create Vercel Project
1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import your GitHub repo.
2. **Framework Preset:** `Vite` (Build command: `npm run build`, Output directory: `dist`).
3. Add **Environment Variables** in Vercel Project Settings:
   - `VITE_SUPABASE_URL` = `https://wbtbnjaofljgvuovxgbi.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your Supabase `anon` / `sb_publishable_` key
4. Click **Deploy**. (`vercel.json` is already configured so all `/candidate/*` and `/owner/*` routes work on refresh.)

### 3. Update Supabase Redirect URLs for Google Sign-In
1. Open **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to your live Vercel URL (e.g. `https://tva-portal.vercel.app`).
3. Under **Redirect URLs**, add:
   - `https://tva-portal.vercel.app/candidate`
   - `https://tva-portal.vercel.app/**`
4. Click **Save**.

### 4. Connect a Custom Domain (Optional)
1. In **Vercel → Project Settings → Domains**, add your domain (e.g. `portal.trishavictoryacademy.com`).
2. Add the **A** / **CNAME** DNS records shown by Vercel at your domain registrar.
3. Once SSL is active, update **Site URL** and **Redirect URLs** in **Supabase → Authentication → URL Configuration** to match your custom domain.
