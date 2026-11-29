from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from . import scheduling
from .config import settings
from .db import Base, SessionLocal, engine, get_db
from .models import Appointment, Doctor, Role, Status, User
from .schemas import (AppointmentOut, BookIn, DoctorOut, RegisterIn, SlotsOut, StatsOut, StatusIn, TokenOut,
                      UserOut)
from .security import admin_user, create_token, current_user, hash_password, verify_password
from .seed import seed


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed(db)
    yield


app = FastAPI(title="Clinic Booking API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins), allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

_with_relations = (selectinload(Appointment.doctor), selectinload(Appointment.patient))


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


# ---------- auth ----------
@app.post("/auth/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "An account with this email already exists. Log in instead.")
    user = User(email=body.email.lower(), full_name=body.full_name, phone=body.phone,
                password_hash=hash_password(body.password), role=Role.patient)
    db.add(user)
    db.commit()
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@app.post("/auth/login", response_model=TokenOut)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    if not user or not verify_password(form.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect.")
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@app.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


# ---------- doctors & slots ----------
@app.get("/doctors", response_model=list[DoctorOut])
def doctors(db: Session = Depends(get_db)):
    return db.scalars(select(Doctor).order_by(Doctor.specialty, Doctor.name)).all()


@app.get("/doctors/{doctor_id}/slots", response_model=SlotsOut)
def slots(doctor_id: int, day: date, db: Session = Depends(get_db)):
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise HTTPException(404, "Doctor not found.")
    return SlotsOut(doctor_id=doctor_id, day=day, slots=scheduling.free_slots(db, doctor, day))


# ---------- patient appointments ----------
@app.post("/appointments", response_model=AppointmentOut, status_code=201)
def book(body: BookIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doctor = db.get(Doctor, body.doctor_id)
    if not doctor:
        raise HTTPException(404, "Doctor not found.")
    start = body.start_at if body.start_at.tzinfo else body.start_at.replace(tzinfo=scheduling.TZ)
    start = start.astimezone(scheduling.TZ)
    if start not in scheduling.free_slots(db, doctor, start.date()):
        raise HTTPException(409, "That time is no longer available. Pick another slot from the list.")
    appt = Appointment(patient_id=user.id, doctor_id=doctor.id, start_at=scheduling.to_db(start),
                       end_at=scheduling.to_db(start + timedelta(minutes=doctor.slot_minutes)), reason=body.reason)
    db.add(appt)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Someone booked that slot a moment ago. Pick another time.") from None
    return db.scalar(select(Appointment).options(*_with_relations).where(Appointment.id == appt.id))


@app.get("/appointments/me", response_model=list[AppointmentOut])
def my_appointments(user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(Appointment).options(*_with_relations).where(Appointment.patient_id == user.id)
    return db.scalars(q.order_by(Appointment.start_at.desc())).all()


@app.post("/appointments/{appt_id}/cancel", response_model=AppointmentOut)
def cancel(appt_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    appt = db.scalar(select(Appointment).options(*_with_relations).where(Appointment.id == appt_id))
    if not appt or (appt.patient_id != user.id and user.role is not Role.admin):
        raise HTTPException(404, "Appointment not found.")
    if appt.status is not Status.booked:
        raise HTTPException(409, f"Only booked appointments can be cancelled (this one is {appt.status.value}).")
    start = scheduling._aware(appt.start_at)
    if user.role is not Role.admin and start - datetime.now(scheduling.TZ) < timedelta(hours=2):
        raise HTTPException(409, "Appointments can be cancelled online up to 2 hours before. Please call the clinic.")
    appt.status = Status.cancelled
    db.commit()
    return appt


# ---------- admin ----------
@app.get("/admin/appointments", response_model=list[AppointmentOut])
def admin_list(day: date, doctor_id: int | None = None, _: User = Depends(admin_user), db: Session = Depends(get_db)):
    lo, hi = scheduling.day_bounds(day)
    q = select(Appointment).options(*_with_relations).where(Appointment.start_at >= lo, Appointment.start_at < hi)
    if doctor_id:
        q = q.where(Appointment.doctor_id == doctor_id)
    return db.scalars(q.order_by(Appointment.start_at)).all()


@app.patch("/admin/appointments/{appt_id}", response_model=AppointmentOut)
def admin_set_status(appt_id: int, body: StatusIn, _: User = Depends(admin_user), db: Session = Depends(get_db)):
    appt = db.scalar(select(Appointment).options(*_with_relations).where(Appointment.id == appt_id))
    if not appt:
        raise HTTPException(404, "Appointment not found.")
    appt.status = body.status
    db.commit()
    return appt


@app.get("/admin/stats", response_model=StatsOut)
def admin_stats(day: date = Query(default_factory=lambda: datetime.now(scheduling.TZ).date()),
                _: User = Depends(admin_user), db: Session = Depends(get_db)):
    lo, hi = scheduling.day_bounds(day)
    rows = db.execute(
        select(Appointment.status, func.count(), func.coalesce(func.sum(Doctor.fee), 0))
        .join(Doctor).where(Appointment.start_at >= lo, Appointment.start_at < hi).group_by(Appointment.status)
    ).all()
    counts = {s: 0 for s in Status}
    revenue = 0
    for st, n, fees in rows:
        counts[st] = n
        if st in (Status.booked, Status.completed):
            revenue += fees
    capacity = sum(len(scheduling.all_slots(d, day)) for d in db.scalars(select(Doctor)))
    used = counts[Status.booked] + counts[Status.completed] + counts[Status.no_show]
    return StatsOut(day=day, booked=counts[Status.booked], completed=counts[Status.completed],
                    no_show=counts[Status.no_show], cancelled=counts[Status.cancelled], expected_revenue=revenue,
                    utilisation_pct=round(100 * used / capacity, 1) if capacity else 0.0)
