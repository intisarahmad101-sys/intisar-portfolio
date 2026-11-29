"use client";
import { useEffect, useState } from "react";
import { api, fmtDate, fmtTime, session, type Appointment } from "@/lib/api";

export default function MyAppointments() {
  const [rows, setRows] = useState<Appointment[] | null>(null);
  const [error, setError] = useState("");

  const load = () => api<Appointment[]>("/appointments/me").then(setRows).catch((e) => setError(e.message));
  useEffect(() => { if (!session.token()) location.href = "/login?next=/my"; else load(); }, []);

  async function cancel(id: number) {
    setError("");
    try { await api(`/appointments/${id}/cancel`, { method: "POST" }); load(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <h1>My appointments</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {rows?.length === 0 && <p className="lead">No appointments yet. <a href="/">Book one</a>.</p>}
      {rows && rows.length > 0 && (
        <table>
          <thead><tr><th>When</th><th>Doctor</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>{fmtDate(a.start_at)} · {fmtTime(a.start_at)}</td>
                <td>{a.doctor.name}<br /><small>{a.doctor.specialty}</small></td>
                <td><span className={`badge ${a.status}`}>{a.status.replace("_", " ")}</span></td>
                <td>{a.status === "booked" && <button className="link" onClick={() => cancel(a.id)}>Cancel</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
