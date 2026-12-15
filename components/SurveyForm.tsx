'use client';

import { useEffect, useRef, useState } from 'react';
import type { ProductRecommendation } from '@/lib/types';

type Step = 1 | 2 | 3 | 4;

interface VisitInfo {
  session_id: string;
  ip_location?: {
    city?: string | null;
    region?: string | null;
    country?: string | null;
  };
  live_aqi?: number | null;
  pm25?: number | null;
}

interface FinalReport {
  name: string;
  location_label: string;
  location_source: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  pollution_risk_score: number | null;
  recommendations: ProductRecommendation[];
}

const QUESTIONS = [
  {
    key: 'q1_outdoor_air' as const,
    title: '1. How would you rate the outdoor air quality around your home or commute?',
    low: 'Very polluted / smoggy',
    high: 'Very clean',
  },
  {
    key: 'q2_indoor_air' as const,
    title: '2. How clean does the indoor air feel inside your home (dust, smoke, or odors)?',
    low: 'Heavy dust / odor',
    high: 'Very fresh',
  },
  {
    key: 'q3_water_quality' as const,
    title: '3. How would you rate the tap / drinking water quality at your place?',
    low: 'Poor / hard / smelly',
    high: 'Very clean',
  },
  {
    key: 'q4_health_impact' as const,
    title: '4. Do you or your family experience pollution-related discomfort (allergies, coughing, eye or skin irritation)?',
    low: 'Very frequently',
    high: 'Not at all',
  },
  {
    key: 'q5_urgency' as const,
    title: '5. How urgently are you looking for an effective air or water pollution solution?',
    low: 'Just exploring',
    high: 'Need right away',
  },
];

function collectBrowserTelemetry() {
  const params = new URLSearchParams(window.location.search);
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number };
  };

  let colorScheme = 'light';
  try {
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) colorScheme = 'dark';
  } catch {
    // ignore
  }

  return {
    client_local_time: new Date().toLocaleString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    language: navigator.language || null,
    languages: navigator.languages ? Array.from(navigator.languages) : [],
    user_agent: navigator.userAgent || null,
    platform: navigator.platform || null,
    screen_resolution: `${window.screen.width}x${window.screen.height}`,
    viewport_size: `${window.innerWidth}x${window.innerHeight}`,
    device_pixel_ratio: window.devicePixelRatio || 1,
    touch_points: navigator.maxTouchPoints ?? 0,
    hardware_concurrency: navigator.hardwareConcurrency ?? null,
    device_memory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    connection_type: nav.connection?.effectiveType || null,
    connection_downlink: typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null,
    cookies_enabled: navigator.cookieEnabled,
    do_not_track: navigator.doNotTrack || null,
    color_scheme: colorScheme,
    referrer: document.referrer || null,
    landing_url: window.location.href,
    utm_source: params.get('utm_source'),
    utm_medium: params.get('utm_medium'),
    utm_campaign: params.get('utm_campaign'),
    utm_term: params.get('utm_term'),
    utm_content: params.get('utm_content'),
  };
}

function getAqiLabel(aqi: number | null | undefined): string {
  if (typeof aqi !== 'number') return 'Unavailable';
  if (aqi <= 50) return `${aqi} (Good)`;
  if (aqi <= 100) return `${aqi} (Moderate)`;
  if (aqi <= 150) return `${aqi} (Unhealthy for Sensitive)`;
  if (aqi <= 200) return `${aqi} (Unhealthy)`;
  if (aqi <= 300) return `${aqi} (Very Unhealthy)`;
  return `${aqi} (Hazardous)`;
}

export default function SurveyPage() {
  const [step, setStep] = useState<Step>(1);
  const [visitInfo, setVisitInfo] = useState<VisitInfo | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(true);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gpsStatusText, setGpsStatusText] = useState<string | null>(null);
  const [report, setReport] = useState<FinalReport | null>(null);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [retryingGps, setRetryingGps] = useState(false);

  const surveyStartRef = useRef<number | null>(null);
  const initCalledRef = useRef(false);
  const stepRef = useRef<Step>(1);
  const reportRef = useRef<FinalReport | null>(null);

  useEffect(() => {
    stepRef.current = step;
    reportRef.current = report;
  }, [step, report]);

  // Monitor browser geolocation permission state so if the user unblocks Location
  // in browser settings, we automatically detect it and upgrade their report live.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let permStatus: PermissionStatus | null = null;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        permStatus = status;
        setGpsDenied(status.state === 'denied');
        status.onchange = () => {
          setGpsDenied(status.state === 'denied');
          if (
            status.state === 'granted' &&
            stepRef.current === 4 &&
            reportRef.current?.location_source !== 'Exact GPS'
          ) {
            handleRetryExactLocation();
          }
        };
      })
      .catch(() => {
        // Safari/older browsers may not support permissions.query for geolocation
      });
    return () => {
      if (permStatus) permStatus.onchange = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 1: Capture IP + browser telemetry immediately on page load
  useEffect(() => {
    if (initCalledRef.current) return;
    initCalledRef.current = true;

    const existingId = window.sessionStorage.getItem('env_survey_sid') || undefined;
    const telemetry = collectBrowserTelemetry();

    fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: existingId, ...telemetry }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.session_id) {
          window.sessionStorage.setItem('env_survey_sid', data.session_id);
          setVisitInfo(data);
        }
      })
      .catch(() => {
        // non-blocking
      });
  }, []);

  async function ensureSessionId(): Promise<string> {
    if (visitInfo?.session_id) return visitInfo.session_id;
    const stored = window.sessionStorage.getItem('env_survey_sid');
    if (stored) return stored;

    const res = await fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(collectBrowserTelemetry()),
    });
    const data = await res.json();
    if (data?.session_id) {
      window.sessionStorage.setItem('env_survey_sid', data.session_id);
      setVisitInfo(data);
      return data.session_id;
    }
    throw new Error('Could not initialize session. Please refresh.');
  }

  async function handleStep1Next(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 7) {
      setError('Please enter a valid phone number.');
      return;
    }
    if (!consent) {
      setError('Please accept the consent box to proceed.');
      return;
    }

    setBusy(true);
    try {
      const sid = await ensureSessionId();
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sid,
          full_name: fullName.trim(),
          phone: phone.trim(),
          consent_accepted: consent,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save details.');

      surveyStartRef.current = Date.now();
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStep2Next(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    for (const q of QUESTIONS) {
      if (!ratings[q.key]) {
        setError('Please select a rating (1 to 5) for all 5 questions.');
        return;
      }
    }

    setBusy(true);
    try {
      const sid = await ensureSessionId();
      const durationSec = surveyStartRef.current
        ? Math.round((Date.now() - surveyStartRef.current) / 1000)
        : null;

      const res = await fetch('/api/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sid,
          ...ratings,
          survey_duration_sec: durationSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save answers.');

      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function submitGpsPayload(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const sid = await ensureSessionId();
      const res = await fetch('/api/gps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sid, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate report.');
      setReport(data.report);
      setStep(4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
      setGpsStatusText(null);
    }
  }

  function handleAllowExactLocation() {
    setError(null);
    if (!navigator.geolocation) {
      submitGpsPayload({ permission: 'unsupported' });
      return;
    }

    setBusy(true);
    setGpsStatusText('Checking local air quality for your area…');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsDenied(false);
        setGpsStatusText('Calculating your personalized pollution report…');
        submitGpsPayload({
          permission: 'granted',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          altitude_m: pos.coords.altitude,
        });
      },
      (geoErr) => {
        if (geoErr?.code === 1) {
          setGpsDenied(true);
        }
        setGpsStatusText('Generating your pollution report…');
        submitGpsPayload({ permission: 'denied' });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function handleRetryExactLocation() {
    setError(null);
    if (!navigator.geolocation) {
      setError('Your browser does not support GPS location.');
      return;
    }

    setRetryingGps(true);
    setGpsStatusText('Requesting exact location…');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsDenied(false);
        setGpsStatusText('Updating your report with street-level AQI…');
        await submitGpsPayload({
          permission: 'granted',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          altitude_m: pos.coords.altitude,
        });
        setRetryingGps(false);
      },
      (geoErr) => {
        setRetryingGps(false);
        setGpsStatusText(null);
        if (geoErr?.code === 1) {
          setGpsDenied(true);
          setError(
            'Location is still blocked by your browser. Tap the lock/settings icon in the address bar → Location → Allow, then tap Retry Exact Location.'
          );
        } else {
          setError('Could not read GPS signal right now. Please make sure location services are turned on and try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function handleClearForm() {
    setFullName('');
    setPhone('');
    setRatings({});
    setError(null);
  }

  const cityLabel = visitInfo?.ip_location?.city;
  const progressPercent = step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <main className="gf-page">
      <div className="gf-container">
        {/* Google Forms Header Card */}
        <div className="gf-card gf-header-card">
          <div className="gf-header-bar" />
          <h1 className="gf-title">Environmental &amp; Pollution Impact Survey</h1>
          <p className="gf-subtitle">
            Help us understand air and water quality challenges in your area. Takes under 1 minute
            and gives you an instant local pollution report with tailored solutions.
          </p>

          {(cityLabel || typeof visitInfo?.live_aqi === 'number') && (
            <div className="gf-live-chip">
              <span className="gf-live-dot" />
              <span>
                {cityLabel ? `Detected area: ${cityLabel}` : 'Area detected'}
                {typeof visitInfo?.live_aqi === 'number'
                  ? ` · Live AQI: ${getAqiLabel(visitInfo.live_aqi)}`
                  : ''}
              </span>
            </div>
          )}

          {step < 4 && (
            <>
              <hr className="gf-divider" />
              <p className="gf-required-note">* Indicates required question</p>
            </>
          )}
        </div>

        {/* STEP 1: Name & Phone */}
        {step === 1 && (
          <form onSubmit={handleStep1Next} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="gf-card">
              <label className="gf-q-label" htmlFor="fullName">
                Full Name <span className="gf-asterisk">*</span>
              </label>
              <input
                id="fullName"
                type="text"
                className="gf-input"
                placeholder="Your answer"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>

            <div className="gf-card">
              <label className="gf-q-label" htmlFor="phone">
                Phone Number <span className="gf-asterisk">*</span>
                <span className="gf-q-hint">Used to share your personalized pollution solution guide.</span>
              </label>
              <input
                id="phone"
                type="tel"
                className="gf-input"
                placeholder="Your answer (e.g. +91 98765 43210)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                required
              />
            </div>

            <div className="gf-card">
              <label className="gf-checkbox-row">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>
                  I agree to share my survey responses and basic location/device details to receive
                  a local pollution assessment and relevant product recommendations.
                </span>
              </label>
              {error && <p className="gf-error-msg">⚠ {error}</p>}
            </div>

            <div className="gf-actions">
              <div className="gf-btn-group">
                <button type="submit" className="gf-btn gf-btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Next'}
                </button>
              </div>
              <div className="gf-progress-wrap">
                <div className="gf-progress-track">
                  <div className="gf-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <span>Page 1 of 3</span>
              </div>
              <button type="button" className="gf-btn gf-btn-text" onClick={handleClearForm}>
                Clear form
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: 5 Basic Rating Questions (1 to 5 Linear Scale) */}
        {step === 2 && (
          <form onSubmit={handleStep2Next} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="gf-card">
              <div className="gf-section-banner">Quick Environment Check (5 Questions)</div>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--gf-muted)' }}>
                Rate each item from <strong>1</strong> to <strong>5</strong> based on your daily experience.
              </p>
            </div>

            {QUESTIONS.map((q) => (
              <div key={q.key} className="gf-card">
                <div className="gf-q-label">
                  {q.title} <span className="gf-asterisk">*</span>
                </div>
                <div className="gf-scale-wrap">
                  <span className="gf-scale-anchor">{q.low}</span>
                  <div className="gf-scale-options" role="radiogroup" aria-label={q.title}>
                    {[1, 2, 3, 4, 5].map((num) => {
                      const selected = ratings[q.key] === num;
                      return (
                        <label
                          key={num}
                          className={`gf-scale-item ${selected ? 'selected' : ''}`}
                          onClick={() => setRatings((prev) => ({ ...prev, [q.key]: num }))}
                        >
                          <span className="gf-scale-num">{num}</span>
                          <span className="gf-radio-circle">
                            <span className="gf-radio-dot" />
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <span className="gf-scale-anchor right">{q.high}</span>
                </div>
              </div>
            ))}

            {error && (
              <div className="gf-card gf-card-error">
                <p className="gf-error-msg" style={{ margin: 0 }}>⚠ {error}</p>
              </div>
            )}

            <div className="gf-actions">
              <div className="gf-btn-group">
                <button
                  type="button"
                  className="gf-btn gf-btn-secondary"
                  onClick={() => {
                    setError(null);
                    setStep(1);
                  }}
                >
                  Back
                </button>
                <button type="submit" className="gf-btn gf-btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Next'}
                </button>
              </div>
              <div className="gf-progress-wrap">
                <div className="gf-progress-track">
                  <div className="gf-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <span>Page 2 of 3</span>
              </div>
            </div>
          </form>
        )}

        {/* STEP 3: Final Submit (triggers browser location automatically on Submit) */}
        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="gf-card">
              <div className="gf-section-banner">Final Step — Generate Your Pollution Report</div>
              <h2 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 500 }}>
                Your Environmental Assessment Is Ready
              </h2>
              <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.55, color: 'var(--gf-muted)' }}>
                Click <strong>Submit</strong> below to calculate your neighborhood&apos;s live AQI,
                PM2.5 level, pollution risk score, and personalized solution recommendations.
              </p>

              {gpsDenied && (
                <div
                  style={{
                    marginTop: 12,
                    padding: '10px 12px',
                    borderRadius: 6,
                    background: '#fef7e0',
                    border: '1px solid #f6d57a',
                    fontSize: 13,
                    color: '#5f4300',
                    lineHeight: 1.45,
                  }}
                >
                  <strong>Location is currently blocked in your browser:</strong> To get exact
                  street-level AQI, tap the <strong>lock / settings icon</strong> next to the web
                  address above → set <strong>Location</strong> to <strong>Allow</strong>, then click{' '}
                  <strong>Submit</strong>.
                </div>
              )}

              {gpsStatusText && (
                <p style={{ margin: '14px 0 0', fontSize: 13, color: 'var(--gf-accent)' }}>
                  {gpsStatusText}
                </p>
              )}
              {error && <p className="gf-error-msg">⚠ {error}</p>}
            </div>

            <div className="gf-actions">
              <div className="gf-btn-group">
                <button
                  type="button"
                  className="gf-btn gf-btn-secondary"
                  disabled={busy}
                  onClick={() => setStep(2)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="gf-btn gf-btn-primary"
                  disabled={busy}
                  onClick={handleAllowExactLocation}
                >
                  {busy ? 'Submitting…' : 'Submit'}
                </button>
              </div>
              <div className="gf-progress-wrap">
                <div className="gf-progress-track">
                  <div className="gf-progress-fill" style={{ width: '100%' }} />
                </div>
                <span>Page 3 of 3</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Confirmation + Personalized Report */}
        {step === 4 && report && (
          <div className="gf-card">
            <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 500, color: 'var(--gf-accent)' }}>
              ✓ Response Recorded — Your Pollution Report
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--gf-muted)' }}>
              Thank you, <strong>{report.name}</strong>! Here is your environmental snapshot for{' '}
              <strong>{report.location_label}</strong> ({report.location_source}).
            </p>

            {report.location_source !== 'Exact GPS' && (
              <div
                style={{
                  marginBottom: 16,
                  padding: '14px 16px',
                  borderRadius: 8,
                  background: '#fef7e0',
                  border: '1px solid #f6d57a',
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600, color: '#5f4300', marginBottom: 4 }}>
                  📍 Want Street-Level Exact AQI Instead of City Estimate?
                </div>
                <p style={{ margin: '0 0 10px', fontSize: 13, color: '#5f4300', lineHeight: 1.5 }}>
                  {gpsDenied ? (
                    <>
                      Your browser blocked the location popup from an earlier choice (browsers hide
                      the popup once declined). Tap the <strong>lock / settings icon</strong> in your
                      browser&apos;s address bar → set <strong>Location</strong> to{' '}
                      <strong>Allow</strong> → then click <strong>Retry Exact Location</strong>.
                    </>
                  ) : (
                    <>
                      Exact GPS location wasn&apos;t captured. Enable location access to get your
                      exact street-level PM2.5 and AQI reading.
                    </>
                  )}
                </p>
                <button
                  type="button"
                  className="gf-btn gf-btn-primary"
                  disabled={retryingGps || busy}
                  onClick={handleRetryExactLocation}
                  style={{ padding: '8px 16px', fontSize: 13 }}
                >
                  {retryingGps ? 'Fetching Exact Location…' : 'Retry Exact Location'}
                </button>
                {gpsStatusText && (
                  <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--gf-accent)' }}>
                    {gpsStatusText}
                  </p>
                )}
                {error && <p className="gf-error-msg">{error}</p>}
              </div>
            )}

            <div className="gf-report-grid">
              <div className="gf-metric-box">
                <div className="gf-metric-label">Pollution Risk Score</div>
                <div className="gf-metric-value">
                  {report.pollution_risk_score !== null ? `${report.pollution_risk_score} / 100` : '—'}
                </div>
              </div>
              <div className="gf-metric-box">
                <div className="gf-metric-label">Live Local AQI</div>
                <div className="gf-metric-value" style={{ fontSize: 18 }}>
                  {getAqiLabel(report.aqi)}
                </div>
              </div>
              <div className="gf-metric-box">
                <div className="gf-metric-label">PM2.5 Level</div>
                <div className="gf-metric-value" style={{ fontSize: 18 }}>
                  {report.pm25 !== null ? `${report.pm25} µg/m³` : '—'}
                </div>
              </div>
            </div>

            <h3 style={{ margin: '20px 0 8px', fontSize: 16, fontWeight: 500 }}>
              Recommended Pollution Solutions for You
            </h3>
            {report.recommendations.map((rec, idx) => (
              <div key={idx} className="gf-rec-card">
                <div className="gf-rec-cat">{rec.category}</div>
                <div className="gf-rec-title">{rec.title}</div>
                <p className="gf-rec-reason">{rec.reason}</p>
              </div>
            ))}
          </div>
        )}

        <p className="gf-footer-note">
          Environmental Impact Research Form · Your data is kept private and used only for your report.
        </p>
      </div>
    </main>
  );
}
