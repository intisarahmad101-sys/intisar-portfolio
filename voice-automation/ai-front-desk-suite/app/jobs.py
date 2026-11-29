"""Run from cron: `python -m app.jobs` sends queued texts and due sequence steps."""
from .compliance import flush_queue
from .db import Base, Session, engine
from .sequences import run_due

if __name__ == "__main__":
    Base.metadata.create_all(engine)
    with Session() as db:
        print({"queued_sent": flush_queue(db), "sequence_messages": run_due(db)})
