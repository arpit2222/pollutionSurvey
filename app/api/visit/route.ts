import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSubmissionBySessionId, insertSubmission, updateSubmissionBySessionId } from '@/lib/db';
import { getClientIp, lookupAirQuality, lookupIpLocation, parseUserAgent } from '@/lib/enrichment';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const now = new Date().toISOString();
    const sessionId =
      typeof body.session_id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(body.session_id)
        ? body.session_id
        : `sess_${crypto.randomBytes(8).toString('hex')}`;

    const existing = await getSubmissionBySessionId(sessionId);
    if (existing) {
      await updateSubmissionBySessionId(sessionId, { last_seen_at: now });
      return NextResponse.json({
        session_id: sessionId,
        stage: existing.stage,
        ip_location: {
          city: existing.ip_city,
          region: existing.ip_region,
          country: existing.ip_country,
          country_code: existing.ip_country_code,
        },
        live_aqi: existing.ip_aqi,
        pm25: existing.ip_pm25,
      });
    }

    const clientIp = getClientIp(req);
    const ua = String(body.user_agent || req.headers.get('user-agent') || '');
    const { deviceType, osName, browserName } = parseUserAgent(ua);

    const ipGeo = await lookupIpLocation(clientIp, req);
    const ipAq = await lookupAirQuality(ipGeo.lat, ipGeo.lng);

    await insertSubmission({
      session_id: sessionId,
      stage: 'visited',
      lead_score: 'VISITOR_ONLY',
      opened_at: now,
      last_seen_at: now,

      ip_address: ipGeo.resolvedIp || clientIp,
      ip_city: ipGeo.city,
      ip_region: ipGeo.region,
      ip_country: ipGeo.country,
      ip_country_code: ipGeo.countryCode,
      ip_postal: ipGeo.postal,
      ip_isp: ipGeo.isp,
      ip_lat: ipGeo.lat,
      ip_lng: ipGeo.lng,
      ip_aqi: ipAq?.aqi ?? null,
      ip_pm25: ipAq?.pm25 ?? null,

      client_local_time: typeof body.client_local_time === 'string' ? body.client_local_time : null,
      timezone: typeof body.timezone === 'string' ? body.timezone : null,
      language: typeof body.language === 'string' ? body.language : null,
      languages: Array.isArray(body.languages)
        ? body.languages.join(', ')
        : typeof body.languages === 'string'
          ? body.languages
          : null,
      user_agent: ua || null,
      platform: typeof body.platform === 'string' ? body.platform : null,
      device_type: deviceType,
      browser_name: browserName,
      os_name: osName,
      screen_resolution: typeof body.screen_resolution === 'string' ? body.screen_resolution : null,
      viewport_size: typeof body.viewport_size === 'string' ? body.viewport_size : null,
      device_pixel_ratio: typeof body.device_pixel_ratio === 'number' ? body.device_pixel_ratio : null,
      touch_points: typeof body.touch_points === 'number' ? body.touch_points : null,
      hardware_concurrency: typeof body.hardware_concurrency === 'number' ? body.hardware_concurrency : null,
      device_memory: typeof body.device_memory === 'number' ? body.device_memory : null,
      connection_type: typeof body.connection_type === 'string' ? body.connection_type : null,
      connection_downlink: typeof body.connection_downlink === 'number' ? body.connection_downlink : null,
      cookies_enabled: Boolean(body.cookies_enabled),
      do_not_track: typeof body.do_not_track === 'string' ? body.do_not_track : null,
      color_scheme: typeof body.color_scheme === 'string' ? body.color_scheme : null,
      referrer: typeof body.referrer === 'string' ? body.referrer : req.headers.get('referer'),
      landing_url: typeof body.landing_url === 'string' ? body.landing_url : null,
      utm_source: typeof body.utm_source === 'string' ? body.utm_source : null,
      utm_medium: typeof body.utm_medium === 'string' ? body.utm_medium : null,
      utm_campaign: typeof body.utm_campaign === 'string' ? body.utm_campaign : null,
      utm_term: typeof body.utm_term === 'string' ? body.utm_term : null,
      utm_content: typeof body.utm_content === 'string' ? body.utm_content : null,
      gps_permission: 'pending',
    });

    return NextResponse.json({
      session_id: sessionId,
      stage: 'visited',
      ip_location: {
        city: ipGeo.city,
        region: ipGeo.region,
        country: ipGeo.country,
        country_code: ipGeo.countryCode,
      },
      live_aqi: ipAq?.aqi ?? null,
      pm25: ipAq?.pm25 ?? null,
    });
  } catch (err) {
    console.error('POST /api/visit error:', err);
    return NextResponse.json({ error: 'Failed to record visit' }, { status: 500 });
  }
}
