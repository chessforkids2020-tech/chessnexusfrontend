import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { t as tr } from '../i18n/LanguageContext';

// Pages where the floating button is visible (exact match only).
// Not /dashboard: the dock already fills that corner and the page felt crowded.
const ALLOWED_PATHS = new Set(['/', '/puzzles-hub', '/race', '/arcade', '/games']);

// Schedule items are set by the admin in IST: a list of dates (YYYY-MM-DD),
// or recurringDays (0-6, IST weekday) when isRecurring, plus timeUTC ("HH:MM",
// despite the name an IST time). Same rules as SchedulePage. The old version
// read a dayOfWeek field that items no longer have, so it showed "in NaNm".
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function istDateStr(utcMs) {
  const d = new Date(utcMs + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// Start times (ms) of the item from yesterday up to three weeks ahead.
function occurrences(item) {
  if (!item?.timeUTC || !String(item.timeUTC).includes(':')) return [];
  const [hh, mm] = String(item.timeUTC).split(':').map(Number);
  let dates;
  if (item.isRecurring) {
    const days = item.recurringDays || [];
    dates = [];
    for (let i = -1; i < 22; i++) {
      const ms = Date.now() + i * 86400000;
      if (days.length === 0 || days.includes(new Date(ms + IST_OFFSET_MS).getUTCDay())) dates.push(istDateStr(ms));
    }
  } else {
    dates = Array.isArray(item.dates) ? item.dates : [];
  }
  return dates.map((ds) => {
    const [y, mo, d] = String(ds).split('-').map(Number);
    return Date.UTC(y, (mo || 1) - 1, d || 1, hh || 0, mm || 0) - IST_OFFSET_MS;
  }).filter(Number.isFinite);
}

// ms until the next start; Infinity when nothing is ahead.
function msUntilNext(item) {
  const now = Date.now();
  let min = Infinity;
  for (const t of occurrences(item)) if (t > now && t - now < min) min = t - now;
  return min;
}

function isLiveNow(item) {
  const now = Date.now();
  const dur = (Number(item?.durationMinutes) || 0) * 60000;
  return occurrences(item).some((t) => now >= t && now <= t + dur);
}

function formatCountdown(ms) {
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function ScheduleFloatingButton() {
  const location = useLocation();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [hovered, setHovered] = useState(false);
  const [, setTick] = useState(0); // force re-render for countdown
  const fetchedRef = useRef(false);

  const visible = ALLOWED_PATHS.has(location.pathname);

  useEffect(() => {
    if (!visible || fetchedRef.current) return;
    fetchedRef.current = true;
    const API_URL = import.meta.env.VITE_API_URL || '';
    fetch(`${API_URL}/api/schedule`)
      .then(r => r.json())
      .then(data => setItems(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [visible]);

  // Tick every minute to refresh countdown
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(id);
  }, [visible]);

  if (!visible) return null;

  const liveNow = items.find(isLiveNow);
  // Only items that still have a start ahead; past one-off events are skipped.
  const ahead = items.filter((it) => msUntilNext(it) < Infinity);
  const upcoming = ahead.length
    ? ahead.reduce((best, it) => (msUntilNext(it) < msUntilNext(best) ? it : best), ahead[0])
    : null;

  const isLive = !!liveNow;
  const preview = liveNow || upcoming;

  return (
    <>
      {/* Omitted from the prerendered snapshot. Text extractors read <style>
          bodies as page text, so these keyframes were being served to crawlers
          and AI readers as the FIRST few hundred characters of every page —
          ahead of any product copy. Real browsers still get them; only the
          static snapshot skips them. */}
      {!(typeof window !== 'undefined' && window.__PRERENDER__) && (
      <style>{`
        @keyframes sfbPulse { 0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,0.5)} 70%{box-shadow:0 0 0 10px rgba(34,197,94,0)} }
        @keyframes sfbLiveDot { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(1.5)} }
      `}</style>
      )}

      <div
        className="schedule-fab"
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 9998,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
        }}
      >
        {/* Hover preview card */}
        {hovered && preview && (
          <div style={{
            background: '#1a1a2e',
            border: '1px solid #334155',
            borderRadius: 'var(--radius-lg)',
            padding: '12px 16px',
            width: 220,
            boxShadow: '0 8px 24px var(--color-black-a50)',
            animation: 'none',
          }}>
            {isLive ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 'var(--radius-circle)', background: 'var(--color-success)', display: 'inline-block', animation: 'sfbLiveDot 1.4s infinite' }} />
                  <span style={{ color: 'var(--color-success)', fontWeight: 700, fontSize: 12 }}>{tr("LIVE NOW")}</span>
                </div>
                <div style={{ color: 'var(--color-text)', fontWeight: 700, fontSize: 14 }}>{preview.title}</div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: 12, marginTop: 2 }}>{tr("Happening now — tap to join!")}</div>
              </>
            ) : (
              <>
                <div style={{ color: 'var(--color-text-muted)', fontSize: 11, marginBottom: 4 }}>{tr("NEXT ACTIVITY")}</div>
                <div style={{ color: 'var(--color-text)', fontWeight: 700, fontSize: 14 }}>{preview.title}</div>
                <div style={{ color: 'var(--color-warning)', fontWeight: 600, fontSize: 12, marginTop: 2 }}>
                  {tr("in")} {formatCountdown(msUntilNext(preview))}
                </div>
              </>
            )}
            <div style={{ color: 'var(--color-accent)', fontSize: 12, marginTop: 8, fontWeight: 600 }}>{tr("View full schedule →")}</div>
          </div>
        )}

        {/* Main button */}
        <button
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={() => navigate('/schedule')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: isLive ? '#052e16' : '#1a1a2e',
            border: `2px solid ${isLive ? 'var(--color-success)' : 'var(--color-accent)'}`,
            borderRadius: 'var(--radius-2xl)',
            padding: '10px 18px',
            cursor: 'pointer',
            color: isLive ? 'var(--color-success)' : 'var(--color-accent)',
            fontWeight: 700,
            fontSize: 14,
            fontFamily: 'Poppins, sans-serif',
            boxShadow: isLive ? '0 0 0 0 rgba(34,197,94,0.5)' : '0 4px 14px var(--color-black-a35)',
            animation: isLive ? 'sfbPulse 2s infinite' : 'none',
            transition: 'transform 0.15s, background 0.2s',
          }}
          onMouseDown={e => { e.currentTarget.style.transform = 'scale(0.96)'; }}
          onMouseUp={e => { e.currentTarget.style.transform = 'scale(1)'; }}
        >
          {isLive && (
            <span style={{ width: 8, height: 8, borderRadius: 'var(--radius-circle)', background: 'var(--color-success)', display: 'inline-block', animation: 'sfbLiveDot 1.4s infinite' }} />
          )}
          <span style={{ fontSize: 16 }}>📅</span>
          <span>{tr("Schedule")}</span>
        </button>
      </div>
    </>
  );
}
