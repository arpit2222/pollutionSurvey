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
  const map: Record<string, { bg: string; fg: string }> = {
    HOT: { bg: '#fce8e6', fg: '#c5221f' },
    WARM: { bg: '#fef7e0', fg: '#b06000' },
    COLD: { bg: '#e8f0fe', fg: '#1967d2' },
    VISITOR_ONLY: { bg: '#f1f3f4', fg: '#5f6368' },
  };
  return map[score] || { bg: '#f1f3f4', fg: '#5f6368' };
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
            Enter admin password to view all visitor telemetry, IP &amp; GPS locations, and leads.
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
      <div style={{ maxWidth: 1380, margin: '0 auto' }}>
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
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500 }}>Survey Results &amp; Visitor Telemetry</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5f6368' }}>
              Includes every page open (even visitors who closed without filling the form) · Storage:{' '}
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
              ⬇ Export CSV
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
              { label: 'Hot Leads', val: stats.hot_leads, color: '#c5221f' },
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
                <th style={{ padding: '12px 14px' }}>Lead (Name &amp; Phone)</th>
                <th style={{ padding: '12px 14px' }}>IP &amp; Approximate Location</th>
                <th style={{ padding: '12px 14px' }}>Exact GPS Location (Separate)</th>
                <th style={{ padding: '12px 14px' }}>Ratings (Q1–Q5)</th>
                <th style={{ padding: '12px 14px' }}>Browser &amp; Device</th>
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
                            {r.lead_score}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        {r.full_name || r.phone ? (
                          <>
                            <div style={{ fontWeight: 500 }}>{r.full_name || '—'}</div>
                            <div style={{ color: '#137333', marginTop: 2 }}>{r.phone || '—'}</div>
                          </>
                        ) : (
                          <span style={{ color: '#80868b', fontStyle: 'italic' }}>Did not submit form</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ fontFamily: 'monospace', fontSize: 12 }}>{r.ip_address || '—'}</div>
                        <div style={{ marginTop: 2 }}>
                          {[r.ip_city, r.ip_region, r.ip_country].filter(Boolean).join(', ') || '—'}
                        </div>
                        {r.ip_isp && <div style={{ fontSize: 11, color: '#5f6368' }}>{r.ip_isp}</div>}
                        {r.ip_aqi !== null && (
                          <div style={{ fontSize: 11, color: '#b06000' }}>IP AQI: {r.ip_aqi}</div>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', maxWidth: 260 }}>
                        {r.gps_permission === 'granted' && r.gps_lat !== null && r.gps_lng !== null ? (
                          <>
                            <div style={{ fontWeight: 500, color: '#137333' }}>
                              {[r.gps_locality, r.gps_city, r.gps_postal].filter(Boolean).join(', ') || 'Coordinates captured'}
                            </div>
                            <div style={{ fontSize: 11, marginTop: 2 }}>
                              <a
                                href={`https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: '#1967d2' }}
                              >
                                {r.gps_lat.toFixed(5)}, {r.gps_lng.toFixed(5)} ↗
                              </a>
                              {r.gps_accuracy_m ? ` (±${r.gps_accuracy_m}m)` : ''}
                            </div>
                            {r.gps_aqi !== null && (
                              <div style={{ fontSize: 11, color: '#c5221f' }}>
                                GPS AQI: {r.gps_aqi} {r.gps_pm25 !== null ? `· PM2.5: ${r.gps_pm25}` : ''}
                              </div>
                            )}
                          </>
                        ) : (
                          <span style={{ color: '#80868b', fontSize: 12 }}>
                            {r.gps_permission === 'pending' ? 'Not reached' : `Permission: ${r.gps_permission}`}
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        {r.q1_outdoor_air !== null ? (
                          <>
                            <div style={{ fontFamily: 'monospace' }}>
                              {r.q1_outdoor_air} / {r.q2_indoor_air} / {r.q3_water_quality} / {r.q4_health_impact} /{' '}
                              {r.q5_urgency}
                            </div>
                            <div style={{ fontSize: 11, color: '#5f6368', marginTop: 2 }}>
                              Risk: <strong>{r.pollution_risk_score ?? '—'}/100</strong>
                            </div>
                          </>
                        ) : (
                          <span style={{ color: '#80868b' }}>—</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        <div>
                          {r.device_type || '—'} · {r.os_name || '—'} · {r.browser_name || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#5f6368', marginTop: 2 }}>
                          {r.screen_resolution || '—'} · {r.timezone || '—'}
                        </div>
                        {(r.utm_source || r.referrer) && (
                          <div style={{ fontSize: 11, color: '#5f6368' }}>
                            Src: {r.utm_source || r.referrer}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="gf-btn gf-btn-secondary"
                          style={{ padding: '5px 10px', fontSize: 12, marginRight: 6 }}
                          onClick={() => setSelected(r)}
                        >
                          Details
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
                            padding: '5px 6px',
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

      {/* Full Record Detail Modal */}
      {selected && (
        <div
          onClick={() => setSelected(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            display: 'grid',
            placeItems: 'center',
            padding: 16,
            zIndex: 50,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="gf-card"
            style={{ width: '100%', maxWidth: 760, maxHeight: '85vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                Record #{selected.id} — {selected.full_name || 'Visited Only'}
              </h2>
              <button type="button" className="gf-btn gf-btn-secondary" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
            <pre
              style={{
                background: '#f8f9fa',
                border: '1px solid #dadce0',
                borderRadius: 6,
                padding: 14,
                fontSize: 12,
                overflowX: 'auto',
                margin: 0,
                lineHeight: 1.5,
              }}
            >
              {JSON.stringify(selected, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </main>
  );
}
