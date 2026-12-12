-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.submissions (
  id bigint generated always as identity primary key,
  session_id text unique not null,
  stage text not null default 'visited',
  lead_score text not null default 'VISITOR_ONLY',
  pollution_risk_score integer,

  opened_at timestamptz not null default now(),
  lead_submitted_at timestamptz,
  survey_completed_at timestamptz,
  gps_updated_at timestamptz,
  last_seen_at timestamptz not null default now(),

  -- IP & IP-derived approximate location
  ip_address text,
  ip_city text,
  ip_region text,
  ip_country text,
  ip_country_code text,
  ip_postal text,
  ip_isp text,
  ip_lat double precision,
  ip_lng double precision,
  ip_aqi integer,
  ip_pm25 double precision,

  -- Browser & device telemetry
  client_local_time text,
  timezone text,
  language text,
  languages text,
  user_agent text,
  platform text,
  device_type text,
  browser_name text,
  os_name text,
  screen_resolution text,
  viewport_size text,
  device_pixel_ratio double precision,
  touch_points integer,
  hardware_concurrency integer,
  device_memory double precision,
  connection_type text,
  connection_downlink double precision,
  cookies_enabled boolean default false,
  do_not_track text,
  color_scheme text,
  referrer text,
  landing_url text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,

  -- Lead details
  full_name text,
  phone text,
  consent_accepted boolean default false,

  -- 5 Rating Questions (1 = Poor/Low, 5 = Clean/High)
  q1_outdoor_air integer,
  q2_indoor_air integer,
  q3_water_quality integer,
  q4_health_impact integer,
  q5_urgency integer,
  survey_duration_sec integer,

  -- Exact GPS Location (stored in separate columns from IP location)
  gps_permission text not null default 'pending',
  gps_lat double precision,
  gps_lng double precision,
  gps_accuracy_m double precision,
  gps_altitude_m double precision,
  gps_address text,
  gps_locality text,
  gps_city text,
  gps_state text,
  gps_postal text,
  gps_country text,
  gps_aqi integer,
  gps_pm25 double precision,
  gps_pm10 double precision
);

create index if not exists idx_submissions_opened_at on public.submissions (opened_at desc);
create index if not exists idx_submissions_stage on public.submissions (stage);

-- Lock down table with RLS so ONLY the server-side SERVICE_ROLE_KEY can read/write
alter table public.submissions enable row level security;
