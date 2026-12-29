// src/pages/AdminCoaches.jsx
// Admin view of coach subscriptions — like the supporters page, but for coaches:
// who paid, which plan, how long, until when, lifetime spend, student count and
// current status. Backed by GET /api/coach-subscription/admin/coaches.
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend } from "chart.js";
import { Line, Bar } from "react-chartjs-2";
import api from "../api";
import { htmlToText } from "../utils/htmlToText";
import { useAuth } from "../contexts/AuthContext";
import { markIdsSeen } from "../utils/adminCoachSeen";
import AdminVerificationFees from '../components/admin/AdminVerificationFees';
import { formatRate } from '../utils/currencies';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend);

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";

// Payment amounts are stored in the currency's MINOR unit (paise/cents) → /100.
const money = (minor, currency) => {
  if (minor == null) return "—";
  const sym = currency === "INR" ? "₹" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "";
  return `${sym}${(minor / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
};

const totalsLabel = (byCurrency) => {
  const entries = Object.entries(byCurrency || {});
  if (!entries.length) return "—";
  return entries.map(([cur, minor]) => money(minor, cur)).join(" · ");
};

// Small presentational pieces for the coach detail drawer. Kept here rather
// than inline so the drawer markup stays readable — it shows four blocks of
// roughly ten fields each.
function DetailBlock({ title, children }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase", color: "#0284c7", marginBottom: 6 }}>
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>{children}</div>
    </div>
  );
}

// A label/value line. Renders nothing when there is no value, so a sparse
// profile shows a short block instead of a column of dashes.
function DetailLine({ k, v }) {
  if (v == null || v === "" || v === "—") return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5 }}>
      <span style={{ color: "#94a3b8" }}>{k}</span>
      <span style={{ color: "#1f2937", fontWeight: 600, textAlign: "right" }}>{v}</span>
    </div>
  );
}

const PLAN_LABEL = {
  free: "Free", trial: "Trial (legacy)", elite_free: "Elite (free)", coach: "Coach",
  starter: "Starter", pro: "Pro", pro_plus: "Pro+", academy: "Academy",
};

// What kind of evidence a coach gave at onboarding, for the review queue.
const PROOF_LABELS = {
  lichess_team: "Lichess team", website: "Website", facebook: "Facebook",
  instagram: "Instagram", chesscom: "Chess.com", youtube: "YouTube", other: "Link",
};

const STATUS_STYLE = {
  active: { label: "Active", color: "#047857", bg: "rgba(16,185,129,0.14)" },
  expired: { label: "Expired", color: "#b91c1c", bg: "rgba(239,68,68,0.12)" },
  cancelled: { label: "Cancelled", color: "#b45309", bg: "rgba(245,158,11,0.14)" },
};

const styles = {
  page: { padding: 18, paddingTop: 90, fontFamily: "Inter, Arial, sans-serif", maxWidth: 1200, margin: "0 auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 },
  title: { fontSize: 22, color: "#072b05", fontWeight: 800, margin: 0 },
  subtitle: { margin: "4px 0 0", color: "#64748b", fontSize: 13 },
  secondaryBtn: { padding: "8px 12px", background: "#f0f9f0", color: "#064f28", border: "1px solid #d6f0d6", borderRadius: 'var(--radius-md)', cursor: "pointer", fontWeight: 600 },
  primaryBtn: { padding: "8px 12px", background: "#0b6623", color: "#fff", border: "none", borderRadius: 'var(--radius-md)', cursor: "pointer", fontWeight: 600 },
  summaryGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 20 },
  summaryCard: { background: "#fff", padding: 16, borderRadius: 'var(--radius-lg)', border: "1px solid #e6f1e6", boxShadow: "0 6px 16px rgba(0,0,0,0.04)" },
  summaryLabel: { fontSize: 12, color: "#64748b", marginBottom: 6 },
  summaryValue: { fontSize: 24, fontWeight: 800, color: "#064f28" },
  summarySub: { fontSize: 12, color: "#94a3b8", marginTop: 4 },
  toolbar: { display: "flex", gap: 10, alignItems: "center", marginBottom: 14, flexWrap: "wrap" },
  input: { padding: "8px 12px", borderRadius: 'var(--radius-md)', border: "1px solid #d6e3d6", minWidth: 240, fontSize: 14 },
  select: { padding: "8px 12px", borderRadius: 'var(--radius-md)', border: "1px solid #d6e3d6", fontSize: 14, background: "#fff" },
  tableWrap: { background: "#fff", borderRadius: 'var(--radius-lg)', border: "1px solid #e6f1e6", overflow: "auto", boxShadow: "0 6px 16px rgba(0,0,0,0.04)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { padding: "12px 10px", textAlign: "left", fontWeight: 700, color: "#374151", borderBottom: "2px solid #e5e7eb", background: "#f9fafb", whiteSpace: "nowrap", position: "sticky", top: 0 },
  td: { padding: "10px", borderBottom: "1px solid #f3f4f6", verticalAlign: "top" },
  name: { fontWeight: 700, color: "#0f172a" },
  muted: { color: "#94a3b8", fontSize: 12 },
  tag: { padding: "3px 10px", borderRadius: 'var(--radius-lg)', fontSize: 11, fontWeight: 700, display: "inline-block" },
  pager: { display: "flex", gap: 10, alignItems: "center", justifyContent: "center", marginTop: 16 },
};

export default function AdminCoaches() {
  const nav = useNavigate();
  const { user } = useAuth();

  // Landing on this page = the admin is reviewing coaches, so dismiss the 🎓
  // "unverified coaches" pip for the ones that currently need attention. The pip
  // re-appears only when a brand-new unverified coach signs up.
  useEffect(() => {
    api.get("/api/admin/badge-counts")
      .then(r => {
        const ids = Array.isArray(r.data?.coachIds) ? r.data.coachIds : [];
        if (ids.length) markIdsSeen('coaches', user?.id, ids);
      })
      .catch(() => {});
  }, [user?.id]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [plan, setPlan] = useState("all");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState("desc");
  const [total, setTotal] = useState(0);

  // Coach overview (analytics + verify list) — moved here from the admin dashboard.
  const [coachAnalytics, setCoachAnalytics] = useState(null);
  const [coachList, setCoachList] = useState(null);
  const [coachListLoading, setCoachListLoading] = useState(false);
  // Admin "Grant plan" (comp collaborators / YouTubers) modal state.
  const [grantFor, setGrantFor] = useState(null);     // the coach row being granted
  // Must be a plan id that still exists in config/coachPlans.js. This used to
  // seed 'live3', which the three-plan consolidation deleted: the dropdown then
  // matched no <option> and showed "Pro" while posting 'live3', so every grant
  // came back "Unknown plan" unless the admin re-picked the plan by hand.
  const [grantPlan, setGrantPlan] = useState('pro');
  const [grantMonths, setGrantMonths] = useState('never');

  // ── Academies (grant a plan free, same idea as the coach comp) ──
  const [academies, setAcademies] = useState(null);
  const [acadPlans, setAcadPlans] = useState([]);
  const [acadGrantFor, setAcadGrantFor] = useState(null);
  const [acadGrantPlan, setAcadGrantPlan] = useState('');
  const [acadGrantMonths, setAcadGrantMonths] = useState('never');
  const [acadGrantReason, setAcadGrantReason] = useState('');
  const [acadBusy, setAcadBusy] = useState(false);
  const [grantReason, setGrantReason] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  useEffect(() => {
    api.get("/api/admin/coach-analytics").then(r => setCoachAnalytics(r.data || null)).catch(() => setCoachAnalytics(null));
  }, []);

  const loadCoaches = async () => {
    setCoachListLoading(true);
    try {
      const res = await api.get("/api/admin/coaches");
      setCoachList(res.data?.coaches || []);
      setReferralSummary(res.data?.referralSummary || null);
    } catch {
      setCoachList([]);
    } finally {
      setCoachListLoading(false);
    }
  };

  // Referral program: summary strip + per-coach drill-down.
  const [referralSummary, setReferralSummary] = useState(null);
  const [refExpandId, setRefExpandId] = useState(null);
  // Full onboarding + roster + money detail for one coach. Separate from the
  // referral expander so an admin can open either without losing the other.
  const [detailId, setDetailId] = useState(null);
  const [refDetail, setRefDetail] = useState(null);
  const [refDetailLoading, setRefDetailLoading] = useState(false);

  const toggleReferralDetail = async (coachId) => {
    if (refExpandId === coachId) { setRefExpandId(null); setRefDetail(null); return; }
    setRefExpandId(coachId); setRefDetail(null); setRefDetailLoading(true);
    try {
      const res = await api.get(`/api/admin/coaches/${coachId}/referrals`);
      setRefDetail(res.data || { referrals: [], transactions: [] });
    } catch {
      setRefDetail({ referrals: [], transactions: [] });
    } finally {
      setRefDetailLoading(false);
    }
  };

  const verifyCoach = async (id, verified) => {
    try {
      await api.post(`/api/admin/coaches/${id}/verify`, { verified });
      setCoachList(list => (list || []).map(c => c.id === id ? { ...c, verified } : c));
    } catch (err) {
      alert(err.response?.data?.message || "Failed to update coach");
    }
  };

  // ── Take coach status off an account (test / abandoned coach accounts) ──
  //
  // Not a user delete: the person keeps their login, rating and games and
  // becomes a normal player again. The server refuses when the coach still has
  // students, courses or attendance records and tells us what is attached; we
  // relay that and re-send with force only if the admin confirms.
  const removeCoach = async (c, force = false) => {
    const name = c.coachName || c.username || 'this coach';
    if (!force && !window.confirm(
      `Remove coach status from ${name}?\n\n` +
      `They keep their account, rating and games — they simply stop being a coach ` +
      `and disappear from this list and the public directory.`
    )) return;

    try {
      const res = await api.post(`/api/admin/coaches/${c.id}/remove`, force ? { force: true } : {});
      alert(res.data?.message || 'Coach removed.');
      loadCoaches();
    } catch (err) {
      const d = err.response?.data;
      if (d?.needsForce || d?.isAdmin) {
        if (window.confirm(`${d.message}\n\nRemove anyway?`)) return removeCoach(c, true);
        return;
      }
      alert(d?.message || 'Failed to remove coach');
    }
  };

  // ── Grant a plan free (comp collaborators / YouTubers) ──
  const submitGrant = async () => {
    if (!grantFor) return;
    setGrantBusy(true);
    try {
      await api.post("/api/coach-subscription/admin/grant", {
        userId: grantFor.id,
        plan: grantPlan,
        months: grantMonths === 'never' ? 'never' : Number(grantMonths),
        reason: grantReason,
      });
      setCoachList(list => (list || []).map(c => c.id === grantFor.id
        ? { ...c, plan: grantPlan, comped: true } : c));
      setGrantFor(null); setGrantReason('');
    } catch (err) {
      alert(err.response?.data?.message || "Failed to grant plan");
    } finally { setGrantBusy(false); }
  };

  const revokeGrant = async (c) => {
    if (!window.confirm(`Revoke ${c.username}'s comped plan → back to Free?`)) return;
    try {
      await api.post("/api/coach-subscription/admin/revoke", { userId: c.id });
      setCoachList(list => (list || []).map(x => x.id === c.id
        ? { ...x, plan: 'free', comped: false } : x));
    } catch (err) {
      alert(err.response?.data?.message || "Failed to revoke");
    }
  };

  // ── Academies ──────────────────────────────────────────────────────────────
  const loadAcademies = useCallback(async () => {
    try {
      const [listRes, plansRes] = await Promise.all([
        api.get('/api/academy/admin/list'),
        api.get('/api/academy/plans'),
      ]);
      setAcademies(Array.isArray(listRes.data?.academies) ? listRes.data.academies : []);
      // /plans returns an OBJECT keyed by plan id (not an array) — each value
      // already carries its own `id`, so Object.values gives a clean list.
      const raw = plansRes.data?.plans || {};
      const plans = Array.isArray(raw) ? raw : Object.values(raw);
      setAcadPlans(plans);
      // Seed the picker with a real plan id from config — never a hardcoded
      // string, which is exactly how the coach modal ended up posting 'live3'.
      if (plans.length) setAcadGrantPlan(p => p || plans[0].id);
    } catch (err) {
      if (err?.response?.status !== 403) setAcademies([]);
    }
  }, []);

  useEffect(() => { loadAcademies(); }, [loadAcademies]);

  const submitAcadGrant = async () => {
    if (!acadGrantFor || !acadGrantPlan) return;
    setAcadBusy(true);
    try {
      const res = await api.post('/api/academy/admin/grant', {
        academyId: acadGrantFor.id,
        plan: acadGrantPlan,
        months: acadGrantMonths === 'never' ? 'never' : Number(acadGrantMonths),
        reason: acadGrantReason,
      });
      const d = res.data || {};
      alert(`Granted ${d.planName || acadGrantPlan} to ${acadGrantFor.name} — ${d.coachesUpdated ?? 0} coach(es) updated.`);
      setAcadGrantFor(null); setAcadGrantReason('');
      loadAcademies();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to grant academy plan');
    } finally { setAcadBusy(false); }
  };

  const revokeAcadGrant = async (a) => {
    if (!window.confirm(
      `Revoke ${a.name}'s comped plan?\n\n` +
      `The academy loses its plan and its ${a.coaches} coach(es) get a 5-day exit trial.`
    )) return;
    try {
      await api.post('/api/academy/admin/revoke', { academyId: a.id });
      loadAcademies();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to revoke');
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (status !== "all") params.status = status;
      if (plan !== "all") params.plan = plan;
      if (search.trim()) params.q = search.trim();
      if (sortKey) { params.sort = sortKey; params.dir = sortDir; }
      const res = await api.get("/api/coach-subscription/admin/coaches", { params });
      setRows(Array.isArray(res.data?.coaches) ? res.data.coaches : []);
      setTotalPages(res.data?.totalPages || 1);
      setTotal(res.data?.total || 0);
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        alert("Admin access required.");
        nav("/login?role=admin");
      }
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [page, status, plan, search, sortKey, sortDir, nav]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status, plan, search, sortKey, sortDir]);

  // Click a column heading to sort by it; click again to reverse. Sorting runs on the
  // server across ALL coaches, not just the 50 on screen.
  const clickSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "name" || key === "plan" || key === "status" ? "asc" : "desc"); }
  };
  const sortTh = (key, label) => (
    <th
      style={{ ...styles.th, cursor: "pointer", userSelect: "none", whiteSpace: "nowrap" }}
      onClick={() => clickSort(key)}
      aria-sort={sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
      title="Click to sort"
    >
      {label} <span style={{ opacity: sortKey === key ? 1 : 0.35, fontSize: 11 }}>{sortKey === key ? (sortDir === "asc" ? "▲" : "▼") : "↕"}</span>
    </th>
  );

  const onSearchSubmit = (e) => { e.preventDefault(); setSearch(q); };

  // Quick summary: how many paying / trial / expired in the current page-set total.
  const payingCount = rows.filter(r => r.hasPaid && r.status === "active" && !r.expired).length;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>🎓 Coaches</h1>
          <p style={styles.subtitle}>
            Every coach — plan, whether they paid, amount, duration, when access ends, lifetime spend and student count.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={styles.secondaryBtn} onClick={() => nav("/admin")}>← Admin</button>
          <button style={styles.primaryBtn} onClick={load}>Refresh</button>
        </div>
      </div>

      {/* ── One-time coach verification fee: individual coaches + academies ── */}
      <AdminVerificationFees />

      {/* ── Coach Overview (analytics + verify) — moved from the admin dashboard ── */}
      <div style={{ marginBottom: 28 }}>
        <h3 style={{ color: "#072b05", marginBottom: 16 }}>👨‍🏫 Coach Overview</h3>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
          {[
            { label: "Applications", value: coachAnalytics?.totalApplicants ?? "—", color: "#3b82f6" },
            { label: "Active Coaches", value: coachAnalytics?.totalCoaches ?? "—", color: "#10b981" },
            { label: "Active Subscribers", value: coachAnalytics?.activeSubscribers ?? "—", color: "#8b5cf6" },
            { label: "Total Students", value: coachAnalytics?.totalStudents ?? "—", color: "#f59e0b" },
            { label: "Paid Payments", value: coachAnalytics?.paidCount ?? "—", color: "#ef4444" },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 'var(--radius-md)', padding: "16px 18px", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
              <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>{label}</div>
              <div style={{ fontSize: 28, fontWeight: 700, color }}>{value}</div>
            </div>
          ))}
        </div>

        {coachAnalytics && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 'var(--radius-md)', padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
              <h4 style={{ margin: "0 0 14px", color: "#072b05", fontSize: 14 }}>Coaches by Plan</h4>
              {/* Built from whatever plans actually appear in the data. This used
                  to hardcode ["starter","pro","pro_plus","academy",null] — all
                  LEGACY ids (coachPlans.js calls them exactly that) — so real
                  coaches on free/trial/live1/live2/live3 were invisible and every
                  bar read 0. Never hardcode the plan list again: it changes. */}
              <Bar
                data={(() => {
                  const LABEL = {
                    free: 'Free', trial: 'Trial', elite_free: 'Elite (free)',
                    live1: 'Live Basic', live2: 'Live Pro', live3: 'Live Max',
                    starter: 'Starter', pro: 'Pro', pro_plus: 'Pro Plus',
                    coach: 'Coach', academy: 'Academy',
                  };
                  const COLOR = {
                    free: '#94a3b8', trial: '#f59e0b', elite_free: '#a855f7',
                    live1: '#3b82f6', live2: '#10b981', live3: '#06b6d4',
                  };
                  const rows = [...(coachAnalytics.planBreakdown || [])]
                    .filter(p => (p.count || 0) > 0)
                    .sort((a, b) => (b.count || 0) - (a.count || 0));
                  return {
                    labels: rows.map(p => LABEL[p._id] || p._id || 'None'),
                    datasets: [{
                      label: 'Coaches',
                      data: rows.map(p => p.count || 0),
                      backgroundColor: rows.map(p => COLOR[p._id] || '#8b5cf6'),
                      borderRadius: 'var(--radius-sm)',
                    }],
                  };
                })()}
                options={{ responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }}
              />
            </div>

            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 'var(--radius-md)', padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
              <h4 style={{ margin: "0 0 14px", color: "#072b05", fontSize: 14 }}>Monthly Payments (Last 6 Months)</h4>
              <Line
                data={{
                  labels: coachAnalytics.monthlyTrend.map(m => {
                    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
                    return `${months[m._id.month - 1]} ${m._id.year}`;
                  }),
                  datasets: [
                    { label: "Revenue (₹)", data: coachAnalytics.monthlyTrend.map(m => Math.round(m.revenue / 100)), borderColor: "#10b981", backgroundColor: "rgba(16,185,129,0.1)", tension: 0.4, yAxisID: "y" },
                    { label: "Payments", data: coachAnalytics.monthlyTrend.map(m => m.count), borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,0.1)", tension: 0.4, yAxisID: "y1" },
                  ]
                }}
                options={{
                  responsive: true,
                  interaction: { mode: "index", intersect: false },
                  plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
                  scales: {
                    y: { beginAtZero: true, position: "left", title: { display: true, text: "₹ Revenue" } },
                    y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Count" } }
                  }
                }}
              />
            </div>
          </div>
        )}
        {!coachAnalytics && <p style={{ color: "#94a3b8", fontSize: 13 }}>Coach analytics unavailable</p>}

        {/* Coach list: who they are, status, payments, verify */}
        <div style={{ marginTop: 24, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 'var(--radius-md)', padding: 18, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <h4 style={{ margin: 0, color: "#072b05", fontSize: 14 }}>Coaches &amp; Applicants — verify here</h4>
            <button onClick={loadCoaches} disabled={coachListLoading}
              style={{ padding: "6px 14px", borderRadius: 'var(--radius-md)', border: "1px solid #10b981", background: "#10b981", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              {coachListLoading ? "Loading…" : (coachList ? "↻ Refresh" : "Load coaches")}
            </button>
          </div>

          {coachList === null ? (
            <p style={{ color: "#94a3b8", fontSize: 13, margin: 0 }}>Click “Load coaches” to see the full list with verify controls.</p>
          ) : coachList.length === 0 ? (
            <p style={{ color: "#94a3b8", fontSize: 13, margin: 0 }}>No coaches or applicants yet.</p>
          ) : (
            <>
            {referralSummary && referralSummary.totalReferred > 0 && (
              <div style={{ background: "#ecfeff", border: "1px solid #a5f3fc", borderRadius: 'var(--radius-lg)', padding: "12px 16px", marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 20 }}>
                <div style={{ fontWeight: 800, color: "#0e7490" }}>🎁 Referral program</div>
                <div style={{ fontSize: 13, color: "#155e63" }}><strong>{referralSummary.totalReferred}</strong> referred · <strong>{referralSummary.totalSubscribed}</strong> converted · <strong>{referralSummary.totalPending}</strong> pending</div>
                <div style={{ fontSize: 13, color: "#155e63" }}>Credit issued: <strong>{totalsLabel(referralSummary.creditIssuedByCurrency)}</strong></div>
                <div style={{ fontSize: 13, color: "#155e63" }}>Redeemed: <strong>{totalsLabel(referralSummary.creditRedeemedByCurrency)}</strong></div>
                <div style={{ fontSize: 13, color: "#b45309" }}>Outstanding (unspent): <strong>{totalsLabel(referralSummary.outstandingCreditByCurrency)}</strong></div>
              </div>
            )}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "#6b7280", borderBottom: "2px solid #e2e8f0" }}>
                    <th style={{ padding: "8px 10px" }}>Coach</th>
                    <th style={{ padding: "8px 10px" }}>Type</th>
                    <th style={{ padding: "8px 10px" }}>Plan</th>
                    <th style={{ padding: "8px 10px" }}>Students</th>
                    <th style={{ padding: "8px 10px" }}>Applied</th>
                    <th style={{ padding: "8px 10px" }}>Last paid</th>
                    <th style={{ padding: "8px 10px" }}>Total paid</th>
                    <th style={{ padding: "8px 10px" }}>Referrals</th>
                    <th style={{ padding: "8px 10px" }}>Status</th>
                    <th style={{ padding: "8px 10px" }}>Verify</th>
                  </tr>
                </thead>
                <tbody>
                  {coachList.map(c => (
                    <React.Fragment key={c.id}>
                    <tr style={{ borderBottom: "1px solid #f1f5f9", color: "#1f2937" }}>
                      <td style={{ padding: "8px 10px" }}>
                        <div style={{ fontWeight: 700 }}>{c.coachName || c.displayName}</div>
                        <div style={{ color: "#94a3b8", fontSize: 11 }}>@{c.username}{c.email ? ` · ${c.email}` : ""}</div>
                        {/* country + coach code were already in the API payload but
                            were never rendered — the admin could not see where a
                            coach is from or their referral code. */}
                        <div style={{ color: "#64748b", fontSize: 11, marginTop: 2 }}>
                          {c.country ? `🌍 ${c.country}` : ""}
                          {c.coachCode ? `${c.country ? " · " : ""}🔑 ${c.coachCode}` : ""}
                        </div>
                        {(c.specialization || c.bio) && (
                          <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 2, maxWidth: 320 }}>
                            {c.specialization ? <b>{c.specialization}</b> : null}
                            {c.specialization && c.bio ? " — " : ""}
                            {/* htmlToText: bios are stored as HTML, so slicing the
                                raw string printed tags — and could cut mid-tag. */}
                            {(() => {
                              const t = htmlToText(c.bio);
                              return t ? (t.length > 90 ? t.slice(0, 90) + "…" : t) : "";
                            })()}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {c.coachType === "academy" ? `🏫 ${c.academyName || "Academy"}` : "👤 Individual"}
                        {c.coachType === "academy" && !c.usesCoachingTools && (
                          <div style={{ color: "#94a3b8", fontSize: 11 }}>manages only — no coach tools</div>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {c.plan || "—"}{c.subStatus ? ` (${c.subStatus})` : ""}
                        {c.comped && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: "#7c3aed", background: "#f3e8ff", padding: "1px 6px", borderRadius: 'var(--radius-sm)' }}>🎁 Comped</span>}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {/* Active vs on-break, not just a total — a coach with 40
                            students of whom 30 are paused is a very different
                            picture from one with 40 learning. */}
                        <div style={{ fontWeight: 700 }}>{c.rosterActive ?? c.studentsCount}</div>
                        {c.rosterOnBreak > 0 && (
                          <div style={{ color: "#f59e0b", fontSize: 11 }}>{c.rosterOnBreak} on break</div>
                        )}
                        {c.rosterTotal > 0 && (
                          <div style={{ color: "#94a3b8", fontSize: 11 }}>{c.rosterTotal} total</div>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>{fmtDate(c.appliedAt)}</td>
                      <td style={{ padding: "8px 10px" }}>{fmtDate(c.lastPaidAt)}</td>
                      <td style={{ padding: "8px 10px" }}>{c.totalPaid ? `₹${Math.round(c.totalPaid / 100)}` : "—"}</td>
                      <td style={{ padding: "8px 10px" }}>
                        {c.referred > 0 ? (
                          <button
                            onClick={() => toggleReferralDetail(c.id)}
                            title="Show referral detail"
                            style={{ background: "none", border: "none", cursor: "pointer", padding: 0, textAlign: "left" }}
                          >
                            <div style={{ fontWeight: 700, color: "#0891b2" }}>
                              {refExpandId === c.id ? "▾" : "▸"} {c.referred} referred · {c.referredSubscribed} paid
                            </div>
                            <div style={{ fontSize: 11, color: "#059669" }}>
                              Earned {totalsLabel(c.referralEarnedByCurrency)}
                            </div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>
                              Balance {totalsLabel(c.creditBalanceByCurrency)} · Redeemed {totalsLabel(c.creditRedeemedByCurrency)}
                            </div>
                          </button>
                        ) : (
                          <span style={{ color: "#cbd5e1" }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {c.verified
                          ? <span style={{ color: "#10b981", fontWeight: 700 }}>✓ Verified</span>
                          : c.isCoach
                            ? <span style={{ color: "#f59e0b", fontWeight: 700 }}>Unverified</span>
                            : <span style={{ color: "#94a3b8" }}>Applicant</span>}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {c.isCoach && (
                            <button onClick={() => verifyCoach(c.id, !c.verified)}
                              style={{
                                padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer",
                                border: `1px solid ${c.verified ? "#ef4444" : "#10b981"}`,
                                background: c.verified ? "#fff" : "#10b981",
                                color: c.verified ? "#ef4444" : "#fff",
                              }}>
                              {c.verified ? "Unverify" : "Verify"}
                            </button>
                          )}
                          <button onClick={() => setDetailId(detailId === c.id ? null : c.id)}
                            style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #0ea5e9", background: "#fff", color: "#0284c7" }}>
                            {detailId === c.id ? "▾ Less" : "▸ More"}
                          </button>
                          {/* Clears coach status (test / abandoned accounts).
                              The user account itself is kept. */}
                          {c.isCoach && (
                            <button onClick={() => removeCoach(c)}
                              title="Remove coach status — keeps the user account"
                              style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #ef4444", background: "#fff", color: "#ef4444" }}>
                              🗑 Remove coach
                            </button>
                          )}
                          <button onClick={() => { setGrantFor(c); setGrantPlan('pro'); setGrantMonths('never'); }}
                            style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #7c3aed", background: "#fff", color: "#7c3aed" }}>
                            🎁 Grant
                          </button>
                          {c.comped && (
                            <button onClick={() => revokeGrant(c)}
                              style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #ef4444", background: "#fff", color: "#ef4444" }}>
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {detailId === c.id && (
                      <tr>
                        <td colSpan={10} style={{ padding: "12px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>

                            <DetailBlock title="Onboarding">
                              <DetailLine k="Coach name" v={c.coachName} />
                              <DetailLine k="Type" v={c.coachType === "academy" ? "Academy" : "Individual"} />
                              <DetailLine k="Academy" v={c.academyName} />
                              {/* The review evidence, rendered as a real link so
                                  it is one click to check rather than a copy-paste. */}
                              <DetailLine k="Proof" v={c.proofUrl ? (
                                <a href={c.proofUrl} target="_blank" rel="noopener noreferrer">
                                  {PROOF_LABELS[c.proofType] || 'Link'} ↗
                                </a>
                              ) : ''} />
                              <DetailLine k="Proof note" v={c.proofNote} />
                              <DetailLine k="Country" v={c.country} />
                              <DetailLine k="Coach code" v={c.coachCode} />
                              <DetailLine k="Specialization" v={c.specialization} />
                              <DetailLine k="Rate" v={[
                                c.hourlyRate ? `${formatRate(c.hourlyRate, c.rateCurrency)}/hr` : null,
                                c.monthlyRate ? `${formatRate(c.monthlyRate, c.rateCurrency)}/mo` : null,
                              ].filter(Boolean).join(" · ")} />
                              <DetailLine k="Social" v={c.socialUsername ? `${c.socialPlatform}: ${c.socialUsername}` : ""} />
                              <DetailLine k="Onboarded" v={fmtDate(c.onboardedAt || c.appliedAt)} />
                              <DetailLine k="Verified" v={c.verified ? "Yes" : "No"} />
                            </DetailBlock>

                            <DetailBlock title="Students">
                              <DetailLine k="Active" v={String(c.rosterActive ?? 0)} />
                              <DetailLine k="On break" v={String(c.rosterOnBreak ?? 0)} />
                              <DetailLine k="Total on roster" v={String(c.rosterTotal ?? 0)} />
                              <DetailLine k="Coach tools" v={c.usesCoachingTools ? "Yes" : "Manages only"} />
                            </DetailBlock>

                            <DetailBlock title="Money">
                              <DetailLine k="Plan" v={`${c.plan || "—"}${c.subStatus ? ` (${c.subStatus})` : ""}`} />
                              <DetailLine k="Lifetime paid" v={c.totalPaid ? `₹${Math.round(c.totalPaid / 100)}` : "—"} />
                              <DetailLine k="Payments" v={String(c.payCount || 0)} />
                              <DetailLine k="Last payment" v={fmtDate(c.lastPaidAt)} />
                              <DetailLine k="Wallet balance" v={totalsLabel(c.creditBalanceByCurrency) || "—"} />
                              <DetailLine k="Credit redeemed" v={totalsLabel(c.creditRedeemedByCurrency) || "—"} />
                            </DetailBlock>

                            <DetailBlock title="Referrals">
                              <DetailLine k="Coaches referred" v={String(c.referred || 0)} />
                              <DetailLine k="Became paying" v={String(c.referredSubscribed || 0)} />
                              <DetailLine k="Pending" v={String(c.referredPending || 0)} />
                              <DetailLine k="Rewards earned" v={totalsLabel(c.referralEarnedByCurrency) || "—"} />
                            </DetailBlock>

                          </div>
                          {c.bio && (
                            <div style={{ marginTop: 12, fontSize: 12.5, color: "#475569", maxWidth: 760, lineHeight: 1.5 }}>
                              <b style={{ color: "#334155" }}>Bio:</b> {htmlToText(c.bio)}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                    {refExpandId === c.id && (
                      <tr>
                        <td colSpan={10} style={{ padding: "10px 14px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                          {refDetailLoading ? (
                            <span style={{ color: "#94a3b8", fontSize: 12 }}>Loading referral detail…</span>
                          ) : !refDetail?.referrals?.length ? (
                            <span style={{ color: "#94a3b8", fontSize: 12 }}>No referrals.</span>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <div style={{ fontWeight: 700, fontSize: 12, color: "#475569", marginBottom: 2 }}>Coaches referred by {c.coachName || c.displayName}</div>
                              {refDetail.referrals.map(r => (
                                <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12.5, color: "#334155", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                                  <span>{r.coach?.name || "A coach"}{r.coach?.country ? ` · ${r.coach.country}` : ""}</span>
                                  <span>
                                    {r.status === "granted" ? (
                                      <>
                                        <span style={{ color: "#059669", fontWeight: 700 }}>+{money(r.rewardAmount, r.rewardCurrency)}</span>
                                        <span style={{ color: "#94a3b8" }}> (from {money(r.sourceAmount, r.sourceCurrency)} paid · {fmtDate(r.grantedAt)})</span>
                                      </>
                                    ) : (
                                      <span style={{ color: "#f59e0b", fontWeight: 700 }}>Pending first payment</span>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      </div>

      {/* ── ACADEMIES — grant a plan free ──
          An academy that refers other academies is worth more than its own
          subscription, so the admin can comp it. Granting also pushes the
          matching coach plan onto every member coach. */}
      <h3 style={{ color: "#072b05", marginBottom: 12 }}>🏛️ Academies</h3>
      <div style={{ ...styles.tableWrap, marginBottom: 28 }}>
        {academies === null ? (
          <div style={{ padding: 16, color: "#6b7280" }}>Loading academies…</div>
        ) : academies.length === 0 ? (
          <div style={{ padding: 16, color: "#6b7280" }}>No academies yet.</div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Academy</th>
                <th style={styles.th}>Head coach</th>
                <th style={styles.th}>Coaches</th>
                {sortTh("plan", "Plan")}
                {sortTh("status", "Status")}
                <th style={styles.th}>Ends</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {academies.map(a => (
                <tr key={a.id}>
                  <td style={styles.td}>
                    <div style={{ fontWeight: 700 }}>{a.name}</div>
                    <div style={{ fontSize: 11, color: "#6b7280" }}>{a.academyCode}</div>
                  </td>
                  <td style={styles.td}>{a.ownerName}</td>
                  <td style={styles.td}>{a.coaches}</td>
                  <td style={styles.td}>
                    {a.planName || <span style={styles.muted}>—</span>}
                    {a.comped && (
                      <span style={{ ...styles.tag, marginLeft: 6, color: "#7c3aed", background: "rgba(124,58,237,0.12)" }}>
                        Comped
                      </span>
                    )}
                  </td>
                  <td style={styles.td}>
                    {a.planStatus === 'active'
                      ? <span style={{ ...styles.tag, color: "#047857", background: "rgba(16,185,129,0.14)" }}>Active</span>
                      : <span style={styles.muted}>{a.planStatus}</span>}
                  </td>
                  <td style={styles.td}>
                    {a.planStatus === 'active' && !a.currentPeriodEnd
                      ? <span style={{ color: "#047857", fontWeight: 700 }}>Never</span>
                      : (a.currentPeriodEnd ? fmtDate(a.currentPeriodEnd) : <span style={styles.muted}>—</span>)}
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        onClick={() => {
                          setAcadGrantFor(a);
                          setAcadGrantPlan(a.plan || acadPlans[0]?.id || '');
                          setAcadGrantMonths('never');
                        }}
                        style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #7c3aed", background: "#fff", color: "#7c3aed" }}>
                        🎁 Grant
                      </button>
                      {a.comped && (
                        <button onClick={() => revokeAcadGrant(a)}
                          style={{ padding: "5px 12px", borderRadius: 'var(--radius-md)', fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #ef4444", background: "#fff", color: "#ef4444" }}>
                          Revoke
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Grant academy plan modal ── */}
      {acadGrantFor && (
        <div onClick={() => setAcadGrantFor(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "grid", placeItems: "center", zIndex: 2000, padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 'var(--radius-lg)', padding: 22, width: "min(440px, 94vw)", boxShadow: "0 24px 60px rgba(0,0,0,0.3)" }}>
            <h3 style={{ margin: "0 0 4px", color: "#1f2937" }}>🎁 Grant an academy plan free</h3>
            <p style={{ margin: "0 0 16px", color: "#6b7280", fontSize: 13 }}>
              Give <b>{acadGrantFor.name}</b> free access. No payment; marked as comped
              and revocable. This also applies the matching coach plan to all{" "}
              <b>{acadGrantFor.coaches}</b> member coach(es).
            </p>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Plan</label>
            <select value={acadGrantPlan} onChange={e => setAcadGrantPlan(e.target.value)}
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 14 }}>
              {/* Options come from the plan config, so a renamed or retired plan
                  can never leave a stale id selected here. */}
              {acadPlans.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.maxCoaches === -1 ? 'unlimited' : p.maxCoaches} coaches · {p.studentsPerCoach}/coach
                </option>
              ))}
            </select>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Duration</label>
            <select value={acadGrantMonths} onChange={e => setAcadGrantMonths(e.target.value)}
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 14 }}>
              <option value="never">Never expires</option>
              <option value="1">1 month</option>
              <option value="3">3 months</option>
              <option value="6">6 months</option>
              <option value="12">12 months</option>
            </select>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Reason (optional)</label>
            <input value={acadGrantReason} onChange={e => setAcadGrantReason(e.target.value)}
              placeholder="e.g. referred 3 academies"
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 18, boxSizing: "border-box" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button onClick={() => setAcadGrantFor(null)} disabled={acadBusy}
                style={{ padding: "9px 16px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", background: "#fff", color: "#374151", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
              <button onClick={submitAcadGrant} disabled={acadBusy || !acadGrantPlan}
                style={{ padding: "9px 16px", borderRadius: 'var(--radius-md)', border: "none", background: "#7c3aed", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                {acadBusy ? "Granting…" : "Grant plan"}
              </button>
            </div>
          </div>
        </div>
      )}

      <h3 style={{ color: "#072b05", marginBottom: 12 }}>💳 Subscriptions</h3>
      <div style={styles.summaryGrid}>
        <div style={styles.summaryCard}>
          <div style={styles.summaryLabel}>Total coaches</div>
          <div style={styles.summaryValue}>{total}</div>
          <div style={styles.summarySub}>matching this filter</div>
        </div>
        <div style={styles.summaryCard}>
          <div style={styles.summaryLabel}>Paying (active) on this page</div>
          <div style={styles.summaryValue}>{payingCount}</div>
          <div style={styles.summarySub}>have a paid, non-expired plan</div>
        </div>
      </div>

      <div style={styles.toolbar}>
        <form onSubmit={onSearchSubmit} style={{ display: "flex", gap: 8 }}>
          <input style={styles.input} placeholder="Search name, username or email…"
            value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" style={styles.secondaryBtn}>Search</button>
          {search && <button type="button" style={styles.secondaryBtn} onClick={() => { setQ(""); setSearch(""); }}>Clear</button>}
        </form>
        <select style={styles.select} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select style={styles.select} value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="all">All plans</option>
          <option value="free">Free</option>
          <option value="trial">Trial (legacy)</option>
          <option value="coach">Coach (paid)</option>
          <option value="elite_free">Elite (free)</option>
        </select>
        <span style={styles.muted}>{total} coach{total === 1 ? "" : "es"}</span>
      </div>

      <div style={styles.tableWrap}>
        <table style={styles.table}>
          <thead>
            <tr>
              {sortTh("name", "Coach")}
              <th style={styles.th}>Plan</th>
              {sortTh("paid", "Paid?")}
              {sortTh("lastPayment", "Last payment")}
              {sortTh("duration", "Duration")}
              {sortTh("accessUntil", "Access until")}
              {sortTh("lifetime", "Lifetime spend")}
              {sortTh("students", "Students")}
              <th style={styles.th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td style={styles.td} colSpan={9}>Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td style={styles.td} colSpan={9}>No coaches found.</td></tr>}
            {!loading && rows.map((r) => {
              const st = STATUS_STYLE[r.status] || STATUS_STYLE.active;
              const lp = r.lastPayment;
              return (
                <tr key={r._id}>
                  <td style={styles.td}>
                    <div style={styles.name}>
                      {r.name}
                      {r.isAdmin && <span style={{ ...styles.tag, marginLeft: 6, color: "#7c3aed", background: "rgba(139,92,246,0.14)" }}>Admin</span>}
                      {r.isElite && !r.isAdmin && <span style={{ ...styles.tag, marginLeft: 6, color: "#7c3aed", background: "rgba(139,92,246,0.14)" }}>Elite</span>}
                    </div>
                    {r.username && <div style={styles.muted}>@{r.username}</div>}
                    {r.email && <div style={styles.muted}>{r.email}</div>}
                  </td>
                  <td style={styles.td}>{PLAN_LABEL[r.plan] || r.plan}</td>
                  <td style={styles.td}>
                    {r.hasPaid
                      ? <span style={{ ...styles.tag, color: "#047857", background: "rgba(16,185,129,0.14)" }}>Paid</span>
                      : r.plan === "elite_free"
                        ? <span style={styles.muted}>Free (Elite)</span>
                        : <span style={styles.muted}>{(r.plan === "trial" || r.plan === "free") ? "Free" : "No"}</span>}
                  </td>
                  <td style={styles.td}>
                    {lp ? <><strong>{money(lp.amount, lp.currency)}</strong><div style={styles.muted}>{fmtDate(lp.paidAt)}</div></> : "—"}
                  </td>
                  <td style={styles.td}>{lp ? `${lp.months} month${lp.months === 1 ? "" : "s"}` : "—"}</td>
                  <td style={styles.td}>
                    {fmtDate(r.periodEnd)}
                    {r.periodEnd && (
                      <div style={{ ...styles.muted, color: r.expired ? "#b91c1c" : "#16a34a" }}>
                        {r.expired ? "expired" : "active"}
                      </div>
                    )}
                  </td>
                  <td style={styles.td}>
                    {totalsLabel(r.totalPaidByCurrency)}
                    {r.paymentCount > 0 && <div style={styles.muted}>{r.paymentCount} payment{r.paymentCount === 1 ? "" : "s"}</div>}
                  </td>
                  <td style={styles.td}>{r.studentsCount}</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.tag, color: st.color, background: st.bg }}>{st.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div style={styles.pager}>
          <button style={styles.secondaryBtn} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>← Prev</button>
          <span style={styles.muted}>Page {page} of {totalPages}</span>
          <button style={styles.secondaryBtn} disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next →</button>
        </div>
      )}

      {/* ── Grant plan modal (comp collaborators / YouTubers) ── */}
      {grantFor && (
        <div onClick={() => setGrantFor(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "grid", placeItems: "center", zIndex: 2000, padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 'var(--radius-lg)', padding: 22, width: "min(420px, 94vw)", boxShadow: "0 24px 60px rgba(0,0,0,0.3)" }}>
            <h3 style={{ margin: "0 0 4px", color: "#1f2937" }}>🎁 Grant a plan free</h3>
            <p style={{ margin: "0 0 16px", color: "#6b7280", fontSize: 13 }}>
              Give <b>@{grantFor.username}</b> free access (e.g. a collaborator / YouTuber).
              No payment; marked as comped and revocable.
            </p>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Plan</label>
            <select value={grantPlan} onChange={e => setGrantPlan(e.target.value)}
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 14 }}>
              {/* One list now: both paid plans include the unlimited classroom,
                  so there is nothing to split "with"/"without live" on. */}
              <option value="pro">Pro — 70 students · unlimited classroom</option>
              <option value="coach">Coach — 150 students · unlimited classroom</option>
            </select>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Duration</label>
            <select value={grantMonths} onChange={e => setGrantMonths(e.target.value)}
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 14 }}>
              <option value="never">Never expires</option>
              <option value="1">1 month</option>
              <option value="3">3 months</option>
              <option value="6">6 months</option>
              <option value="12">12 months</option>
            </select>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 4 }}>Reason (optional)</label>
            <input value={grantReason} onChange={e => setGrantReason(e.target.value)}
              placeholder="e.g. YouTube collaboration"
              style={{ width: "100%", padding: "9px 10px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", marginBottom: 18, boxSizing: "border-box" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button onClick={() => setGrantFor(null)} disabled={grantBusy}
                style={{ padding: "9px 16px", borderRadius: 'var(--radius-md)', border: "1px solid #d1d5db", background: "#fff", color: "#374151", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
              <button onClick={submitGrant} disabled={grantBusy}
                style={{ padding: "9px 16px", borderRadius: 'var(--radius-md)', border: "none", background: "#7c3aed", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                {grantBusy ? "Granting…" : "Grant plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
