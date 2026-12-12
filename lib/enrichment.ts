import type { NextRequest } from 'next/server';
import type { ProductRecommendation, SubmissionRecord } from './types';

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers.get('x-real-ip') || req.headers.get('cf-connecting-ip');
  if (realIp && realIp.trim()) return realIp.trim();
  return '127.0.0.1';
}

export function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/, '');
  if (clean === '::1' || clean === '127.0.0.1' || clean === 'localhost') return true;
  if (clean.startsWith('10.') || clean.startsWith('192.168.') || clean.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)) return true;
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) return true;
  return false;
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupIpLocation(ip: string, req?: NextRequest) {
  const cleanIp = ip.replace(/^::ffff:/, '');

  // Check Vercel's built-in geo headers first (instant & accurate on Vercel)
  const vercelCity = req?.headers.get('x-vercel-ip-city');
  const vercelRegion = req?.headers.get('x-vercel-ip-country-region');
  const vercelCountry = req?.headers.get('x-vercel-ip-country');
  const vercelLat = req?.headers.get('x-vercel-ip-latitude');
  const vercelLng = req?.headers.get('x-vercel-ip-longitude');
  const vercelPostal = req?.headers.get('x-vercel-ip-postal-code');

  // Enrich via ip-api.com (provides city, region, country, postal, ISP, lat/lng)
  const target = isPrivateIp(cleanIp) ? '' : encodeURIComponent(cleanIp);
  const data = await fetchJsonWithTimeout(
    `http://ip-api.com/json/${target}?fields=status,country,countryCode,regionName,city,zip,lat,lon,isp,query`,
    {},
    3500
  );

  if (data && data.status === 'success') {
    return {
      resolvedIp: data.query || cleanIp,
      city: data.city || (vercelCity ? decodeURIComponent(vercelCity) : null),
      region: data.regionName || vercelRegion || null,
      country: data.country || vercelCountry || null,
      countryCode: data.countryCode || vercelCountry || null,
      postal: data.zip || vercelPostal || null,
      isp: data.isp || null,
      lat: typeof data.lat === 'number' ? data.lat : vercelLat ? Number(vercelLat) : null,
      lng: typeof data.lon === 'number' ? data.lon : vercelLng ? Number(vercelLng) : null,
    };
  }

  return {
    resolvedIp: cleanIp || 'unknown',
    city: vercelCity ? decodeURIComponent(vercelCity) : isPrivateIp(cleanIp) ? 'Localhost (Dev)' : null,
    region: vercelRegion || null,
    country: vercelCountry || null,
    countryCode: vercelCountry || null,
    postal: vercelPostal || null,
    isp: null,
    lat: vercelLat ? Number(vercelLat) : null,
    lng: vercelLng ? Number(vercelLng) : null,
  };
}

export async function lookupAirQuality(lat: number | null, lng: number | null) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
    return null;
  }
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi,pm2_5,pm10`;
  const data = await fetchJsonWithTimeout(url, {}, 3500);
  if (data && data.current) {
    return {
      aqi: typeof data.current.us_aqi === 'number' ? Math.round(data.current.us_aqi) : null,
      pm25: typeof data.current.pm2_5 === 'number' ? Number(data.current.pm2_5.toFixed(1)) : null,
      pm10: typeof data.current.pm10 === 'number' ? Number(data.current.pm10.toFixed(1)) : null,
    };
  }
  return null;
}

export async function reverseGeocodeGps(lat: number, lng: number) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
  const data = await fetchJsonWithTimeout(
    url,
    { headers: { 'User-Agent': 'EnvPollutionSurvey/1.0 (environmental-impact-study)' } },
    4500
  );
  if (!data) return null;
  const addr = data.address || {};
  return {
    address: data.display_name || null,
    locality: addr.suburb || addr.neighbourhood || addr.quarter || addr.village || addr.town || addr.road || null,
    city: addr.city || addr.town || addr.municipality || addr.county || addr.state_district || null,
    state: addr.state || null,
    postal: addr.postcode || null,
    country: addr.country || null,
  };
}

export function parseUserAgent(ua = '') {
  let deviceType = 'Desktop';
  if (/tablet|ipad/i.test(ua)) deviceType = 'Tablet';
  else if (/mobile|android|iphone|ipod/i.test(ua)) deviceType = 'Mobile';

  let osName = 'Unknown';
  if (/windows nt/i.test(ua)) osName = 'Windows';
  else if (/iphone|ipad|ipod/i.test(ua)) osName = 'iOS';
  else if (/mac os x/i.test(ua)) osName = 'macOS';
  else if (/android/i.test(ua)) osName = 'Android';
  else if (/linux/i.test(ua)) osName = 'Linux';

  let browserName = 'Unknown';
  if (/edg\//i.test(ua)) browserName = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browserName = 'Opera';
  else if (/chrome|crios/i.test(ua)) browserName = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browserName = 'Firefox';
  else if (/safari/i.test(ua)) browserName = 'Safari';

  return { deviceType, osName, browserName };
}

export function computeScores(row: Partial<SubmissionRecord>) {
  const q1 = Number(row.q1_outdoor_air);
  const q2 = Number(row.q2_indoor_air);
  const q3 = Number(row.q3_water_quality);
  const q4 = Number(row.q4_health_impact);
  const q5 = Number(row.q5_urgency);

  const hasSurvey = [q1, q2, q3, q4, q5].every((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  if (!hasSurvey) {
    return {
      pollutionRiskScore: null,
      leadScore: row.phone ? 'WARM' : 'VISITOR_ONLY',
    };
  }

  const problemPoints = ((6 - q1) + (6 - q2) + (6 - q3) + (6 - q4)) / 20;
  const aqi = row.gps_aqi ?? row.ip_aqi;
  const aqiBoost = typeof aqi === 'number' ? Math.min(20, Math.round((aqi / 300) * 20)) : 8;
  const pollutionRiskScore = Math.min(100, Math.max(15, Math.round(problemPoints * 80 + aqiBoost)));

  let leadScore = 'COLD';
  if (q5 >= 4 || (pollutionRiskScore >= 65 && q5 >= 3)) {
    leadScore = 'HOT';
  } else if (q5 >= 3 || pollutionRiskScore >= 50 || row.gps_permission === 'granted') {
    leadScore = 'WARM';
  }

  return { pollutionRiskScore, leadScore };
}

export function buildRecommendations(row: Partial<SubmissionRecord>): ProductRecommendation[] {
  const recs: ProductRecommendation[] = [];
  const aqi = row.gps_aqi ?? row.ip_aqi ?? 0;

  if ((row.q1_outdoor_air ?? 5) <= 2 || (row.q2_indoor_air ?? 5) <= 2 || aqi >= 150) {
    recs.push({
      category: 'Indoor Air Purification',
      title: 'HEPA H13 + Activated Carbon Air Purifier',
      reason: 'Captures 99.97% of PM2.5, indoor dust, smoke, and urban smog in your home.',
    });
  }
  if ((row.q3_water_quality ?? 5) <= 3) {
    recs.push({
      category: 'Water Filtration',
      title: 'Multi-Stage RO + UV + Mineralizer Water Purifier',
      reason: 'Removes dissolved contaminants, hardness, and odor while keeping healthy minerals.',
    });
  }
  if ((row.q4_health_impact ?? 5) <= 3) {
    recs.push({
      category: 'Daily Health Protection',
      title: 'Smart Indoor AQI Monitor + N95 Commuter Pack',
      reason: 'Alerts you to indoor air spikes and shields against outdoor commute exposure.',
    });
  }
  if (recs.length === 0) {
    recs.push({
      category: 'Preventive Monitoring',
      title: 'Compact Smart Air Quality Monitor',
      reason: 'Your current conditions look relatively clean—track seasonal AQI changes early.',
    });
  }
  return recs;
}
