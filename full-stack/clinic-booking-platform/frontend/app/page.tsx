"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, fmtTime, session, today, type Doctor } from "@/lib/api";

export default function BookPage() {
  const router = useRouter();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [day, setDay] = useState(today());
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<Doctor[]>("/doctors").then(setDoctors).catch((e) => setMsg({ ok: false, text: e.message })); }, []);

  useEffect(() => {
    if (!doctor) return;
    setSlot(null);
    api<{ slots: string[] }>(`/doctors/${doctor.id}/slots?day=${day}`)
      .then((r) => setSlots(r.slots))
      .catch((e) => setMsg({ ok: false, text: e.message }));
  }, [doctor, day]);

  async function book() {
    if (!session.token()) { router.push("/login?next=/"); return; }
    setBusy(true); setMsg(null);
    try {
      await api("/appointments", { method: "POST", body: JSON.stringify({ doctor_id: doctor!.id, start_at: slot, reason }) });
      setMsg({ ok: true, text: `Booked with ${doctor!.name} at ${fmtTime(slot!)}. You'll find it under My appointments.` });
      setSlots((s) => s.filter((x) => x !== slot)); setSlot(null); setReason("");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  }

  return (
    <>
      <h1>Book an appointment</h1>
      <p className="lead">Choose a doctor, pick a day and a free time. Sample clinic for demonstration.</p>
      <div className="grid">
        {doctors.map((d) => (
          <button key={d.id} className="panel doctor" aria-pressed={doctor?.id === d.id} onClick={() => setDoctor(d)}>
            <strong>{d.name}</strong>
            <small>{d.specialty}</small>
            <small>{d.slot_minutes} min · AED {d.fee}</small>
          </button>
        ))}
      </div>
      {doctor && (
        <section className="panel" style={{ marginTop: 20 }}>
          <label htmlFor="day">Day</label>
          <input id="day" type="date" min={today()} value={day} onChange={(e) => setDay(e.target.value)} style={{ maxWidth: 220 }} />
          <div className="slots" role="group" aria-label="Free times">
            {slots.length === 0 && <span className="lead">No free times this day (Sundays are closed). Try another date.</span>}
            {slots.map((s) => (
              <button key={s} className="slot" aria-pressed={slot === s} onClick={() => setSlot(s)}>{fmtTime(s)}</button>
            ))}
          </div>
          <label htmlFor="reason">Reason for visit (optional)</label>
          <textarea id="reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p><button className="primary" disabled={!slot || busy} onClick={book}>{busy ? "Booking…" : "Confirm booking"}</button></p>
        </section>
      )}
      {msg && <p className={msg.ok ? "ok" : "error"} role="status">{msg.text}</p>}
    </>
  );
}
