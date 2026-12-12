'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SubmissionRecord } from '@/lib/types';

interface Stats {
  total_visits: number;
  visited_only: number;
  leads_captured: number;
  surveys_completed: number;
  gps_granted: number;
  hot_leads: number;
}

type FilterKey = 'all' | 'visited_only' | 'leads' | 'completed' | 'gps' | 'hot';

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function getAqiSeverity(aqi: number | null | undefined) {
  if (typeof aqi !== 'number') return { text: '—', bg: '#f1f3f4', fg: '#5f6368' };
  if (aqi <= 50) return { text: `${aqi} · Good`, bg: '#e6f4ea', fg: '#137333' };
  if (aqi <= 100) return { text: `${aqi} · Moderate`, bg: '#fef7e0', fg: '#b06000' };
  if (aqi <= 150) return { text: `${aqi} · Sensitive`, bg: '#feefe3', fg: '#b06000' };
  if (aqi <= 200) return { text: `${aqi} · Unhealthy`, bg: '#fce8e6', fg: '#c5221f' };
  return { text: `${aqi} · Severe`, bg: '#f8d7da', fg: '#8b0000' };
}

function stageBadge(stage: string) {
  const map: Record<string, { label: string; bg: string; fg: string }> = {
    visited: { label: 'Visited Only', bg: '#f1f3f4', fg: '#5f6368' },
    lead_captured: { label: 'Lead Captured', bg: '#e8f0fe', fg: '#1967d2' },
    survey_completed: { label: 'Survey Done', bg: '#fef7e0', fg: '#b06000' },
    gps_granted: { label: 'GPS Shared', bg: '#e6f4ea', fg: '#137333' },
  };
  return map[stage] || { label: stage, bg: '#f1f3f4', fg: '#3c4043' };
}

function scoreBadge(score: string) {
  const map: Record<string, { bg: string; fg: string; label: string }> = {
    HOT: { bg: '#fce8e6', fg: '#c5221f', label: '🔥 HOT LEAD' },
    WARM: { bg: '#fef7e0', fg: '#b06000', label: '⚡ WARM LEAD' },
    COLD: { bg: '#e8f0fe', fg: '#1967d2', label: '❄️ COLD LEAD' },
    VISITOR_ONLY: { bg: '#f1f3f4', fg: '#5f6368', label: '👀 VISITOR' },
  };
  return map[score] || { bg: '#f1f3f4', fg: '#5f6368', label: score };
}

function ratingLabel(val: number | null, type: 'quality' | 'health' | 'urgency') {
  if (!val) return 'Not answered';
  if (type === 'urgency') {
    const labels = ['', 'Just Exploring', 'Low Urgency', 'Considering', 'High Urgency', 'Ready to Buy Now'];
    return `${val}/5 · ${labels[val]}`;
  }
  if (type === 'health') {
    const labels = ['', 'Very Frequent Issues', 'Frequent Issues', 'Occasional', 'Rare', 'No Issues'];
    return `${val}/5 · ${labels[val]}`;
  }
  const labels = ['', 'Very Poor', 'Poor', 'Average', 'Good', 'Very Clean'];
  return `${val}/5 · ${labels[val]}`;
}

function getSalesPitch(r: SubmissionRecord): string[] {
  const pitches: string[] = [];
  const aqi = r.gps_aqi ?? r.ip_aqi ?? 0;
  if ((r.q1_outdoor_air ?? 5) <= 2 || (r.q2_indoor_air ?? 5) <= 2 || aqi >= 150) {
    pitches.push('HEPA H13 + Activated Carbon Air Purifier (High air pollution / indoor dust pain point)');
  }
  if ((r.q3_water_quality ?? 5) <= 3) {
    pitches.push('Multi-Stage RO + UV + Mineralizer Water Purifier (Poor water quality reported)');
  }
  if ((r.q4_health_impact ?? 5) <= 3) {
    pitches.push('Indoor Smart AQI Monitor + Anti-Pollution N95 Masks (Family health discomfort reported)');
  }
  if (pitches.length === 0) {
    pitches.push(r.phone ? 'Preventive Smart Air Quality Monitor (Follow up with free home air check)' : 'Visitor did not submit contact info yet');
  }
  return pitches;
}

function cleanPhoneForWhatsApp(phone: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? digits : null;
}

function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ padding: '6px 0', borderBottom: '1px solid #f1f3f4' }}>
      <div style={{ fontSize: 11, color: '#5f6368', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
        {label}
      </div>
      <div style={{ fontSize: 13, color: '#202124', marginTop: 2, wordBreak: 'break-word' }}>
        {value || <span style={{ color: '#9aa0a6' }}>—</span>}
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [storageMode, setStorageMode] = useState<string>('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<SubmissionRecord[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SubmissionRecord | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/submissions', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setStats(data.stats);
        setRows(data.submissions || []);
        setStorageMode(data.storage_mode || '');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/admin/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        setAuthenticated(Boolean(d.authenticated));
        if (d.storage_mode) setStorageMode(d.storage_mode);
        setAuthChecked(true);
        if (d.authenticated) loadData();
      })
      .catch(() => setAuthChecked(true));
  }, [loadData]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Invalid password');
        return;
      }
      setAuthenticated(true);
      setPassword('');
      loadData();
    } catch {
      setLoginError('Network error. Try again.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false);
    setRows([]);
    setStats(null);
  }

  async function handleDelete(id: number) {
    if (!window.confirm('Delete this record permanently?')) return;
    const res = await fetch(`/api/admin/submissions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (selected?.id === id) setSelected(null);
      loadData();
    }
  }

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'visited_only' && r.stage !== 'visited') return false;
      if (filter === 'leads' && !r.phone) return false;
      if (filter === 'completed' && r.q1_outdoor_air === null) return false;
      if (filter === 'gps' && r.gps_permission !== 'granted') return false;
      if (filter === 'hot' && r.lead_score !== 'HOT') return false;

      if (!q) return true;
      const haystack = [
        r.full_name,
        r.phone,
        r.ip_address,
        r.ip_city,
        r.ip_region,
        r.ip_country,
        r.ip_isp,
        r.gps_locality,
        r.gps_city,
        r.gps_postal,
        r.gps_address,
        r.browser_name,
        r.os_name,
        r.device_type,
        r.session_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, filter, search]);

  if (!authChecked) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#f8f9fa' }}>
        <p style={{ color: '#5f6368' }}>Checking session…</p>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: '#eef4f0' }}>
        <form
          onSubmit={handleLogin}
          className="gf-card gf-header-card"
          style={{ width: '100%', maxWidth: 400 }}
        >
          <div className="gf-header-bar" />
          <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 500 }}>Survey Operations Portal</h1>
          <p style={{ margin: '0 0 20px', fontSize: 13, color: '#5f6368' }}>
            Enter admin password to view all visitor telemetry, IP &amp; GPS locations, and sales leads.
          </p>
          <label htmlFor="admin-pass" style={{ display: 'block', fontSize: 13, marginBottom: 6 }}>
            Admin Password
          </label>
          <input
            id="admin-pass"
            type="password"
            className="gf-input"
            style={{ maxWidth: '100%', marginBottom: 16 }}
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            required
          />
          {loginError && <p className="gf-error-msg" style={{ marginBottom: 12 }}>⚠ {loginError}</p>}
          <button type="submit" className="gf-btn gf-btn-primary" style={{ width: '100%' }} disabled={loggingIn}>
            {loggingIn ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', background: '#f8f9fa', padding: '20px 16px 48px' }}>
      <div style={{ maxWidth: 1440, margin: '0 auto' }}>
        {/* Top Bar */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500 }}>Sales Leads &amp; Visitor Intelligence</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5f6368' }}>
              Tracks every page open, drop-off, survey answer, IP location &amp; exact GPS · Storage:{' '}
              <strong>{storageMode === 'supabase' ? 'Supabase Postgres' : 'Local SQLite (Dev)'}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="gf-btn gf-btn-secondary" onClick={loadData} disabled={loading}>
              {loading ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <a
              href="/api/admin/export"
              className="gf-btn gf-btn-primary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              ⬇ Export All Columns (CSV)
            </a>
            <button type="button" className="gf-btn gf-btn-secondary" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </header>

        {/* KPI Cards */}
        {stats && (
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 12,
              marginBottom: 18,
            }}
          >
            {[
              { label: 'Total Opens / Visits', val: stats.total_visits, color: '#202124' },
              { label: 'Visited Only (Drop-offs)', val: stats.visited_only, color: '#5f6368' },
              { label: 'Leads (Name + Phone)', val: stats.leads_captured, color: '#1967d2' },
              { label: '5-Q Surveys Done', val: stats.surveys_completed, color: '#b06000' },
              { label: 'Exact GPS Shared', val: stats.gps_granted, color: '#137333' },
              { label: 'Hot Leads Ready to Call', val: stats.hot_leads, color: '#c5221f' },
            ].map((item) => (
              <div key={item.label} className="gf-card" style={{ padding: 16 }}>
                <div style={{ fontSize: 12, color: '#5f6368', marginBottom: 4 }}>{item.label}</div>
                <div style={{ fontSize: 28, fontWeight: 600, color: item.color }}>{item.val}</div>
              </div>
            ))}
          </section>
        )}

        {/* Filters & Search */}
        <section
          className="gf-card"
          style={{
            padding: 14,
            marginBottom: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['all', 'All'],
                ['visited_only', 'Visited Only'],
                ['leads', 'Leads'],
                ['completed', 'Completed'],
                ['gps', 'GPS Shared'],
                ['hot', 'Hot Leads'],
              ] as [FilterKey, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                style={{
                  border: '1px solid #dadce0',
                  borderRadius: 999,
                  padding: '6px 14px',
                  fontSize: 13,
                  cursor: 'pointer',
                  background: filter === k ? '#137333' : '#fff',
                  color: filter === k ? '#fff' : '#3c4043',
                  fontWeight: filter === k ? 500 : 400,
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="search"
            placeholder="Search name, phone, IP, city, GPS, browser…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              border: '1px solid #dadce0',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 14,
              width: '100%',
              maxWidth: 320,
              outline: 'none',
            }}
          />
        </section>

        {/* Submissions Table */}
        <section className="gf-card" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f1f3f4', textAlign: 'left', borderBottom: '1px solid #dadce0' }}>
                <th style={{ padding: '12px 14px' }}>Opened / Status</th>
                <th style={{ padding: '12px 14px' }}>Lead Contact</th>
                <th style={{ padding: '12px 14px' }}>IP Location (Auto)</th>
                <th style={{ padding: '12px 14px' }}>Exact GPS Location (Permission)</th>
                <th style={{ padding: '12px 14px' }}>Environment Scores &amp; Urgency</th>
                <th style={{ padding: '12px 14px' }}>Device &amp; Source</th>
                <th style={{ padding: '12px 14px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 28, textAlign: 'center', color: '#5f6368' }}>
                    No records match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const st = stageBadge(r.stage);
                  const sc = scoreBadge(r.lead_score);
                  const waDigits = cleanPhoneForWhatsApp(r.phone);
                  const ipAqi = getAqiSeverity(r.ip_aqi);
                  const gpsAqi = getAqiSeverity(r.gps_aqi);
                  return (
                    <tr key={r.id} style={{ borderBottom: '1px solid #eceff1', verticalAlign: 'top' }}>
                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 500 }}>{formatDate(r.opened_at)}</div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              background: st.bg,
                              color: st.fg,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 500,
                            }}
                          >
                            {st.label}
                          </span>
                          <span
                            style={{
                              background: sc.bg,
                              color: sc.fg,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            {sc.label}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        {r.full_name || r.phone ? (
                          <>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>{r.full_name || '—'}</div>
                            {r.phone && (
                              <div style={{ marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <a href={`tel:${r.phone}`} style={{ color: '#137333', fontWeight: 500, textDecoration: 'none' }}>
                                  📞 {r.phone}
                                </a>
                                {waDigits && (
                                  <a
                                    href={`https://wa.me/${waDigits}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      fontSize: 11,
                                      background: '#e6f4ea',
                                      color: '#137333',
                                      padding: '2px 6px',
                                      borderRadius: 4,
                                      textDecoration: 'none',
                                      fontWeight: 500,
                                    }}
                                  >
                                    WhatsApp ↗
                                  </a>
                                )}
                              </div>
                            )}
                          </>
                        ) : (
                          <span style={{ color: '#80868b', fontStyle: 'italic' }}>Opened &amp; closed (no contact)</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', minWidth: 180 }}>
                        <div style={{ fontWeight: 500 }}>
                          {[r.ip_city, r.ip_region, r.ip_country].filter(Boolean).join(', ') || '—'}
                        </div>
                        <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#5f6368', marginTop: 2 }}>
                          IP: {r.ip_address || '—'} {r.ip_postal ? `· PIN ${r.ip_postal}` : ''}
                        </div>
                        {r.ip_isp && <div style={{ fontSize: 11, color: '#5f6368' }}>ISP: {r.ip_isp}</div>}
                        {r.ip_aqi !== null && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginTop: 4,
                              padding: '1px 7px',
                              borderRadius: 4,
                              fontSize: 11,
                              background: ipAqi.bg,
                              color: ipAqi.fg,
                              fontWeight: 500,
                            }}
                          >
                            AQI {ipAqi.text}
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', minWidth: 220, maxWidth: 280 }}>
                        {r.gps_permission === 'granted' && r.gps_lat !== null && r.gps_lng !== null ? (
                          <>
                            <div style={{ fontWeight: 600, color: '#137333' }}>
                              📍 {[r.gps_locality, r.gps_city, r.gps_postal].filter(Boolean).join(', ') || 'Exact GPS Captured'}
                            </div>
                            {r.gps_address && (
                              <div style={{ fontSize: 11, color: '#5f6368', marginTop: 2, lineHeight: 1.35 }}>
                                {r.gps_address.slice(0, 95)}{r.gps_address.length > 95 ? '…' : ''}
                              </div>
                            )}
                            <div style={{ fontSize: 11, marginTop: 4 }}>
                              <a
                                href={`https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: '#1967d2', fontWeight: 500 }}
                              >
                                View on Google Maps ↗
                              </a>
                              {r.gps_accuracy_m ? ` (±${r.gps_accuracy_m}m)` : ''}
                            </div>
                            {r.gps_aqi !== null && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  marginTop: 4,
                                  padding: '1px 7px',
                                  borderRadius: 4,
                                  fontSize: 11,
                                  background: gpsAqi.bg,
                                  color: gpsAqi.fg,
                                  fontWeight: 500,
                                }}
                              >
                                Local AQI {gpsAqi.text}
                              </span>
                            )}
                          </>
                        ) : (
                          <span style={{ color: '#80868b', fontSize: 12 }}>
                            {r.gps_permission === 'pending' ? 'Not reached yet' : `GPS ${r.gps_permission}`}
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', minWidth: 190 }}>
                        {r.q1_outdoor_air !== null ? (
                          <>
                            <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                              <div>Outdoor Air: <strong>{r.q1_outdoor_air}/5</strong> · Indoor: <strong>{r.q2_indoor_air}/5</strong></div>
                              <div>Water: <strong>{r.q3_water_quality}/5</strong> · Health: <strong>{r.q4_health_impact}/5</strong></div>
                              <div>Urgency: <strong style={{ color: (r.q5_urgency ?? 0) >= 4 ? '#c5221f' : '#202124' }}>{r.q5_urgency}/5</strong> · Risk: <strong>{r.pollution_risk_score ?? '—'}/100</strong></div>
                            </div>
                          </>
                        ) : (
                          <span style={{ color: '#80868b' }}>Survey not completed</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', minWidth: 165 }}>
                        <div style={{ fontWeight: 500 }}>
                          {r.device_type || '—'} · {r.os_name || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#5f6368', marginTop: 2 }}>
                          {r.browser_name || '—'} · {r.screen_resolution || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#5f6368' }}>
                          {r.timezone || '—'} {r.connection_type ? `· ${r.connection_type}` : ''}
                        </div>
                        {(r.utm_source || r.referrer) && (
                          <div style={{ fontSize: 11, color: '#1967d2', marginTop: 2 }}>
                            Source: {r.utm_source || r.referrer}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="gf-btn gf-btn-primary"
                          style={{ padding: '6px 12px', fontSize: 12, marginRight: 6 }}
                          onClick={() => {
                            setShowRawJson(false);
                            setSelected(r);
                          }}
                        >
                          Full Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#c5221f',
                            cursor: 'pointer',
                            fontSize: 12,
                            padding: '6px 6px',
                          }}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      </div>

      {/* Sales-Friendly Lead Dossier Modal */}
      {selected && (
        <div
          onClick={() => setSelected(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.52)',
            display: 'grid',
            placeItems: 'center',
            padding: 16,
            zIndex: 50,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="gf-card"
            style={{
              width: '100%',
              maxWidth: 880,
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 0,
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                background: '#137333',
                color: '#fff',
                padding: '18px 22px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 12, opacity: 0.9 }}>
                  Lead #{selected.id} · Session {selected.session_id}
                </div>
                <h2 style={{ margin: '4px 0 6px', fontSize: 22, fontWeight: 500 }}>
                  {selected.full_name || 'Anonymous Visitor (Did Not Submit Name)'}
                </h2>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ background: 'rgba(255,255,255,0.2)', padding: '3px 10px', borderRadius: 999, fontSize: 12 }}>
                    {stageBadge(selected.stage).label}
                  </span>
                  <span style={{ background: '#fff', color: '#202124', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600 }}>
                    {scoreBadge(selected.lead_score).label}
                  </span>
                  {selected.pollution_risk_score !== null && (
                    <span style={{ background: '#fce8e6', color: '#c5221f', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600 }}>
                      Pollution Risk: {selected.pollution_risk_score}/100
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {selected.phone && (
                  <a
                    href={`tel:${selected.phone}`}
                    className="gf-btn gf-btn-secondary"
                    style={{ textDecoration: 'none', padding: '7px 14px', fontSize: 13 }}
                  >
                    📞 Call {selected.phone}
                  </a>
                )}
                {cleanPhoneForWhatsApp(selected.phone) && (
                  <a
                    href={`https://wa.me/${cleanPhoneForWhatsApp(selected.phone)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="gf-btn gf-btn-secondary"
                    style={{ textDecoration: 'none', padding: '7px 14px', fontSize: 13 }}
                  >
                    💬 WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  style={{
                    background: 'rgba(255,255,255,0.18)',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.4)',
                    borderRadius: 4,
                    padding: '7px 14px',
                    cursor: 'pointer',
                    fontWeight: 500,
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* 1. Recommended Sales Pitch */}
              <div style={{ background: '#e6f4ea', border: '1px solid #ceead6', borderRadius: 8, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#137333', textTransform: 'uppercase', marginBottom: 6 }}>
                  🎯 Recommended Products to Pitch (Sales Summary)
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#202124', lineHeight: 1.6 }}>
                  {getSalesPitch(selected).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>

              {/* 2. Survey Answers (Human Readable) */}
              <div style={{ border: '1px solid #dadce0', borderRadius: 8, padding: 16 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>
                  📋 5-Question Survey Answers {selected.survey_duration_sec !== null ? `(Completed in ${selected.survey_duration_sec}s)` : ''}
                </h3>
                {selected.q1_outdoor_air !== null ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                    {[
                      { label: '1. Outdoor Air Quality', val: selected.q1_outdoor_air, type: 'quality' as const },
                      { label: '2. Indoor Air / Dust / Odor', val: selected.q2_indoor_air, type: 'quality' as const },
                      { label: '3. Tap / Drinking Water Quality', val: selected.q3_water_quality, type: 'quality' as const },
                      { label: '4. Family Health & Discomfort', val: selected.q4_health_impact, type: 'health' as const },
                      { label: '5. Buying Urgency', val: selected.q5_urgency, type: 'urgency' as const },
                    ].map((q) => {
                      const pct = ((q.val || 0) / 5) * 100;
                      const isCritical = q.type === 'urgency' ? (q.val || 0) >= 4 : (q.val || 5) <= 2;
                      return (
                        <div key={q.label} style={{ background: '#f8f9fa', borderRadius: 6, padding: 10, border: '1px solid #eceff1' }}>
                          <div style={{ fontSize: 12, color: '#5f6368' }}>{q.label}</div>
                          <div style={{ fontSize: 13, fontWeight: 600, marginTop: 3, color: isCritical ? '#c5221f' : '#202124' }}>
                            {ratingLabel(q.val, q.type)}
                          </div>
                          <div style={{ height: 6, background: '#dadce0', borderRadius: 999, marginTop: 6, overflow: 'hidden' }}>
                            <div
                              style={{
                                height: '100%',
                                width: `${pct}%`,
                                background: isCritical ? '#d93025' : '#137333',
                                borderRadius: 999,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: '#5f6368' }}>Visitor has not completed the 5 rating questions.</p>
                )}
              </div>

              {/* 3. Side-by-Side Location Comparison: Exact GPS vs IP */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
                {/* Exact GPS Location Card */}
                <div
                  style={{
                    border: selected.gps_permission === 'granted' ? '1.5px solid #137333' : '1px solid #dadce0',
                    borderRadius: 8,
                    padding: 16,
                    background: selected.gps_permission === 'granted' ? '#f7fcf9' : '#fff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#137333' }}>
                      📍 Exact GPS Location
                    </h3>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: selected.gps_permission === 'granted' ? '#e6f4ea' : '#f1f3f4',
                        color: selected.gps_permission === 'granted' ? '#137333' : '#5f6368',
                        fontWeight: 600,
                      }}
                    >
                      {selected.gps_permission.toUpperCase()}
                    </span>
                  </div>
                  <DetailField label="Street / Full Address" value={selected.gps_address} />
                  <DetailField label="Neighborhood / Locality" value={selected.gps_locality} />
                  <DetailField
                    label="City / State / PIN"
                    value={[selected.gps_city, selected.gps_state, selected.gps_postal, selected.gps_country].filter(Boolean).join(', ')}
                  />
                  <DetailField
                    label="Coordinates & Accuracy"
                    value={
                      selected.gps_lat !== null && selected.gps_lng !== null ? (
                        <span>
                          {selected.gps_lat.toFixed(6)}, {selected.gps_lng.toFixed(6)}
                          {selected.gps_accuracy_m ? ` (±${selected.gps_accuracy_m}m)` : ''}{' '}
                          <a
                            href={`https://www.google.com/maps?q=${selected.gps_lat},${selected.gps_lng}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#1967d2', fontWeight: 500, marginLeft: 4 }}
                          >
                            Open Map ↗
                          </a>
                        </span>
                      ) : null
                    }
                  />
                  <DetailField
                    label="Hyper-Local Air Quality (GPS)"
                    value={
                      selected.gps_aqi !== null
                        ? `AQI ${selected.gps_aqi} · PM2.5: ${selected.gps_pm25 ?? '—'} µg/m³ · PM10: ${selected.gps_pm10 ?? '—'} µg/m³`
                        : null
                    }
                  />
                </div>

                {/* IP Approximate Location Card */}
                <div style={{ border: '1px solid #dadce0', borderRadius: 8, padding: 16 }}>
                  <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>
                    🌐 IP-Based Location (Captured on Page Load)
                  </h3>
                  <DetailField label="IP Address" value={selected.ip_address} />
                  <DetailField
                    label="City / Region / Country"
                    value={[selected.ip_city, selected.ip_region, selected.ip_country].filter(Boolean).join(', ')}
                  />
                  <DetailField label="Postal Code" value={selected.ip_postal} />
                  <DetailField label="Internet Provider (ISP)" value={selected.ip_isp} />
                  <DetailField
                    label="IP Approximate Coordinates"
                    value={selected.ip_lat !== null && selected.ip_lng !== null ? `${selected.ip_lat}, ${selected.ip_lng}` : null}
                  />
                  <DetailField
                    label="City Air Quality (IP)"
                    value={selected.ip_aqi !== null ? `AQI ${selected.ip_aqi} · PM2.5: ${selected.ip_pm25 ?? '—'} µg/m³` : null}
                  />
                </div>
              </div>

              {/* 4. Timeline & Device / Marketing Context */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
                <div style={{ border: '1px solid #dadce0', borderRadius: 8, padding: 16 }}>
                  <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>⏱ Activity Timeline</h3>
                  <DetailField label="Opened Form URL" value={formatDate(selected.opened_at)} />
                  <DetailField label="Submitted Name & Phone" value={formatDate(selected.lead_submitted_at)} />
                  <DetailField label="Completed 5 Questions" value={formatDate(selected.survey_completed_at)} />
                  <DetailField label="GPS Step Updated" value={formatDate(selected.gps_updated_at)} />
                  <DetailField label="Visitor Local Clock & Timezone" value={[selected.client_local_time, selected.timezone].filter(Boolean).join(' · ')} />
                </div>

                <div style={{ border: '1px solid #dadce0', borderRadius: 8, padding: 16 }}>
                  <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>📱 Device, Browser &amp; Source</h3>
                  <DetailField label="Device / OS / Browser" value={[selected.device_type, selected.os_name, selected.browser_name].filter(Boolean).join(' · ')} />
                  <DetailField label="Screen / Viewport" value={[selected.screen_resolution, selected.viewport_size].filter(Boolean).join(' (viewport: ') + (selected.viewport_size ? ')' : '')} />
                  <DetailField label="Language & Network" value={[selected.language, selected.connection_type].filter(Boolean).join(' · ')} />
                  <DetailField label="Referrer URL" value={selected.referrer} />
                  <DetailField
                    label="Campaign UTM Tags"
                    value={[selected.utm_source && `source=${selected.utm_source}`, selected.utm_medium && `medium=${selected.utm_medium}`, selected.utm_campaign && `campaign=${selected.utm_campaign}`].filter(Boolean).join(', ')}
                  />
                </div>
              </div>

              {/* Optional Raw JSON toggle for developers */}
              <div>
                <button
                  type="button"
                  className="gf-btn gf-btn-text"
                  style={{ padding: '4px 0', fontSize: 12 }}
                  onClick={() => setShowRawJson((v) => !v)}
                >
                  {showRawJson ? '▾ Hide Raw Technical JSON' : '▸ Show Raw Technical JSON (Developer View)'}
                </button>
                {showRawJson && (
                  <pre
                    style={{
                      background: '#f8f9fa',
                      border: '1px solid #dadce0',
                      borderRadius: 6,
                      padding: 12,
                      fontSize: 11,
                      overflowX: 'auto',
                      margin: '8px 0 0',
                      lineHeight: 1.45,
                    }}
                  >
                    {JSON.stringify(selected, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
