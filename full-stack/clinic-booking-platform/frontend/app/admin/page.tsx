"use client";
import { useCallback, useEffect, useState } from "react";
import { api, fmtTime, session, today, type Appointment, type Stats, type Status } from "@/lib/api";

const STATUSES: Status[] = ["booked", "completed", "no_show", "cancelled"];

export default function Dashboard() {
  const [day, setDay] = useState(today());
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<Appointment[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([api<Stats>(`/admin/stats?day=${day}`), api<Appointment[]>(`/admin/appointments?day=${day}`)])
      .then(([s, r]) => { setStats(s); setRows(r); })
      .catch((e) => setError(e.message));
  }, [day]);

  useEffect(() => {
    if (session.user()?.role !== "admin") { location.href = "/login?next=/admin"; return; }
    load();
  }, [load]);

  async function setStatus(id: number, status: Status) {
    try { await api(`/admin/appointments/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); load(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <h1>Front desk</h1>
      <input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ maxWidth: 220 }} aria-label="Day" />
      {error && <p className="error" role="alert">{error}</p>}
      {stats && (
        <div className="kpis">
          <div className="panel kpi"><b>{stats.booked}</b><span>Booked</span></div>
          <div className="panel kpi"><b>{stats.completed}</b><span>Completed</span></div>
          <div className="panel kpi"><b>{stats.no_show}</b><span>No-shows</span></div>
          <div className="panel kpi"><b>AED {stats.expected_revenue}</b><span>Expected revenue</span></div>
          <div className="panel kpi"><b>{stats.utilisation_pct}%</b><span>Chair utilisation</span></div>
        </div>
      )}
      <table>
        <thead><tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Status</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={5}>No appointments on this day.</td></tr>}
          {rows.map((a) => (
            <tr key={a.id}>
              <td>{fmtTime(a.start_at)}</td>
              <td>{a.patient.full_name}<br /><small>{a.patient.email}</small></td>
              <td>{a.doctor.name}</td>
              <td>{a.reason || "—"}</td>
              <td>
                <select value={a.status} onChange={(e) => setStatus(a.id, e.target.value as Status)} aria-label={`Status for ${a.patient.full_name}`}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
