export interface SubmissionRecord {
  id: number;
  session_id: string;
  stage: string;
  lead_score: string;
  pollution_risk_score: number | null;

  opened_at: string;
  lead_submitted_at: string | null;
  survey_completed_at: string | null;
  gps_updated_at: string | null;
  last_seen_at: string;

  ip_address: string | null;
  ip_city: string | null;
  ip_region: string | null;
  ip_country: string | null;
  ip_country_code: string | null;
  ip_postal: string | null;
  ip_isp: string | null;
  ip_lat: number | null;
  ip_lng: number | null;
  ip_aqi: number | null;
  ip_pm25: number | null;

  client_local_time: string | null;
  timezone: string | null;
  language: string | null;
  languages: string | null;
  user_agent: string | null;
  platform: string | null;
  device_type: string | null;
  browser_name: string | null;
  os_name: string | null;
  screen_resolution: string | null;
  viewport_size: string | null;
  device_pixel_ratio: number | null;
  touch_points: number | null;
  hardware_concurrency: number | null;
  device_memory: number | null;
  connection_type: string | null;
  connection_downlink: number | null;
  cookies_enabled: boolean | number | null;
  do_not_track: string | null;
  color_scheme: string | null;
  referrer: string | null;
  landing_url: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;

  full_name: string | null;
  phone: string | null;
  consent_accepted: boolean | number | null;

  q1_outdoor_air: number | null;
  q2_indoor_air: number | null;
  q3_water_quality: number | null;
  q4_health_impact: number | null;
  q5_urgency: number | null;
  survey_duration_sec: number | null;

  gps_permission: string;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;
  gps_altitude_m: number | null;
  gps_address: string | null;
  gps_locality: string | null;
  gps_city: string | null;
  gps_state: string | null;
  gps_postal: string | null;
  gps_country: string | null;
  gps_aqi: number | null;
  gps_pm25: number | null;
  gps_pm10: number | null;
}

export interface ProductRecommendation {
  category: string;
  title: string;
  reason: string;
}
