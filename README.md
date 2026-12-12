# Environmental & Pollution Impact Survey

Google-Forms-style environmental survey built with **Next.js (App Router + Node.js API routes)** and **Supabase Postgres** (with automatic local SQLite fallback for zero-setup local testing).

## Features
- **Instant Page-Load Capture:** As soon as a visitor opens `/`, the backend records IP address, IP-derived city/region/country/postal/ISP, live AQI, and browser/device/timezone/screen/referrer/UTM telemetry — even if they close the tab without submitting.
- **Progressive Saving:** Saves Name + Phone immediately on Step 1, then 5 linear-scale (1–5) environment questions on Step 2.
- **Separate Exact GPS Columns:** Step 3 asks for browser GPS permission and stores exact `gps_lat`, `gps_lng`, `gps_accuracy_m`, reverse-geocoded `gps_address` / `gps_locality` / `gps_city` / `gps_postal`, and hyper-local `gps_aqi` / `gps_pm25` / `gps_pm10` in dedicated columns separate from IP location.
- **Complex-URL Admin Dashboard:** Visit `/ops-survey-7k9x2m` and sign in with password `10021002` (configurable via `ADMIN_PASSWORD`) to view all records (including visited-only drop-offs), filter/search, inspect full JSON telemetry, and export CSV.

---

## Local Development (Zero External Setup)
```bash
npm install
npm run dev
```
- Survey Form: `http://localhost:3000`
- Admin Portal: `http://localhost:3000/ops-survey-7k9x2m` (Password: `10021002`)
- When `SUPABASE_URL` is blank, data is automatically stored locally in `data/survey.db` (SQLite).

---

## Deploying to Vercel + Supabase (Production)

### 1. Create Supabase Table
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **service_role secret key** (`SUPABASE_SERVICE_ROLE_KEY`) — keep this server-only, never put it in `NEXT_PUBLIC_*`.

### 2. Deploy on Vercel
1. Push this folder to a GitHub repo and import it into [vercel.com](https://vercel.com).
2. In Vercel **Project Settings → Environment Variables**, add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
   - `ADMIN_PASSWORD` = `10021002` (or your preferred password)
   - `SESSION_SECRET` = any long random string (e.g., 32+ characters)
3. Deploy! Vercel automatically provides **HTTPS**, which browsers require for the exact GPS permission prompt.
