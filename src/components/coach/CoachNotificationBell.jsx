// components/coach/CoachNotificationBell.jsx
// Live bell for a coach's pending student payment requests.
//
// Before this, a student's payment request landed in CoachPaymentRequest and the
// coach found out only by manually opening /coach/attendance → Requests. Now the
// server emits `coach:paymentRequest` to that coach's personal `user-<id>` socket
// room, so the count updates without a reload.
//
// The socket is the fast path; a 60s poll is the safety net for a dropped
// connection or a tab that slept.
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/coach-ui.css';
import './CoachNotificationBell.css';

const BellIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
  </svg>
);

export default function CoachNotificationBell() {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [latest, setLatest] = useState([]);   // most recent pending requests
  // Students asking to join this coach — a different kind of request, but the
  // coach looks in ONE bell, so it belongs in the same badge.
  const [studentReqs, setStudentReqs] = useState([]);
  const boxRef = useRef(null);

  const loadCount = async () => {
    try {
      const r = await api.get('/api/coach-attendance/requests/pending-count');
      setCount(r.data?.count || 0);
    } catch { /* keep the last known count */ }
  };

  const loadLatest = async () => {
    try {
      const r = await api.get('/api/coach-attendance/requests?status=pending');
      setLatest((r.data || []).slice(0, 5));
    } catch { setLatest([]); }
  };

  const loadStudentReqs = async () => {
    try {
      const r = await api.get('/api/coach/student-requests');
      setStudentReqs(r.data?.requests || []);
    } catch { setStudentReqs([]); }
  };

  useEffect(() => {
    loadCount();
    loadStudentReqs();
    const id = setInterval(() => { loadCount(); loadStudentReqs(); }, 60000);   // safety net

    if (!socket.connected) socket.connect();
    // Payload always carries `count`; a new request also carries `request`.
    const onRequest = (d) => {
      if (typeof d?.count === 'number') setCount(d.count);
      else loadCount();
    };
    socket.on('coach:paymentRequest', onRequest);
    const onStudentRequest = () => loadStudentReqs();
    socket.on('coach:studentRequested', onStudentRequest);

    return () => {
      clearInterval(id);
      socket.off('coach:paymentRequest', onRequest);
      socket.off('coach:studentRequested', onStudentRequest);
    };
  }, []);

  // Close the dropdown on an outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) { loadLatest(); loadStudentReqs(); }
  };

  // One badge for everything the coach must act on.
  const totalCount = count + studentReqs.length;

  const answer = async (linkId, action) => {
    try {
      await api.post(`/api/coach/student-requests/${linkId}/${action}`);
      setStudentReqs(prev => prev.filter(r => r._id !== linkId));
    } catch { /* leave the row so the coach can retry */ }
  };

  const goToRequests = () => {
    setOpen(false);
    navigate('/coach/attendance');
  };

  const cur = (c) => (c === 'USD' ? '$' : c === 'EUR' ? '€' : '₹');

  return (
    <div ref={boxRef} className="cnb">
      <button
        type="button"
        className="cui-icon-btn"
        data-on={open ? 'true' : undefined}
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={tr("Notifications")}
        title={totalCount > 0 ? tr("{totalCount} item{v1} need your attention", { totalCount: totalCount, v1: totalCount === 1 ? '' : 's' }) : tr('No new requests')}
      >
        {BellIcon}
        {totalCount > 0 && <span className="cnb-badge">{totalCount > 99 ? '99+' : totalCount}</span>}
      </button>

      {open && (
        <div className="cnb-pop">
          {studentReqs.length > 0 && (
            <div className="cnb-section">
              <p className="cnb-title" data-tone="success">{tr("🙋 Student requests")}</p>
              {studentReqs.slice(0, 5).map(r => (
                <div key={r._id} className="cnb-row">
                  <span className="cnb-row-name">
                    {r.studentId?.displayName || r.studentId?.username || r.studentName || tr('Student')}
                  </span>
                  <span className="cnb-row-btns">
                    <button type="button" className="cnb-yes" onClick={() => answer(r._id, 'approve')}>{tr("Accept")}</button>
                    <button type="button" className="cnb-no" onClick={() => answer(r._id, 'decline')}>{tr("Decline")}</button>
                  </span>
                </div>
              ))}
            </div>
          )}

          <p className="cnb-title">{tr("💰 Payment requests")}</p>

          {latest.length === 0 ? (
            <p className="cnb-empty">{tr("No pending requests.")}</p>
          ) : (
            <div className="cnb-list">
              {latest.map(r => (
                <div key={r._id} className="cnb-pay">
                  <div className="cnb-pay-name">{r.studentName || tr('Student')}</div>
                  <div className="cnb-pay-sub">
                    {cur(r.currency)}{r.amount}
                    {r.forMonth ? ` · ${r.forMonth}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* A "go to the full page" link, sized to its text, right-aligned. */}
          <div className="cnb-foot">
            <button type="button" className="cnb-more" onClick={goToRequests}>{tr("Review requests →")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
