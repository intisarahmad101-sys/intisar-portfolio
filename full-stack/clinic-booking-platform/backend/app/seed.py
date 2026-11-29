import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Doctor, Role, User
from .security import hash_password

# Sample data for a fictional clinic.
DOCTORS = [
    ("Dr. Sara Malik", "General Practice", 20, 150),
    ("Dr. Omar Haddad", "Dermatology", 30, 300),
    ("Dr. Lina Farouk", "Paediatrics", 30, 250),
    ("Dr. Imran Qureshi", "Dentistry", 45, 350),
]


def seed(db: Session) -> None:
    if not db.scalar(select(Doctor).limit(1)):
        db.add_all(Doctor(name=n, specialty=s, slot_minutes=m, fee=f) for n, s, m, f in DOCTORS)
    admin_email = os.getenv("ADMIN_EMAIL", "admin@clinic.example")
    if not db.scalar(select(User).where(User.email == admin_email)):
        db.add(User(email=admin_email, full_name="Front Desk", phone="+971 4 555 0100",
                    password_hash=hash_password(os.getenv("ADMIN_PASSWORD", "change-me-now")), role=Role.admin))
    db.commit()
