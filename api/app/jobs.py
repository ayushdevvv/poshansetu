"""Scheduled operational jobs for PoshanSetu."""
from __future__ import annotations
from app.database import SessionLocal
from app.services import apply_due_escalations


def main() -> int:
    with SessionLocal() as db:
        try:
            changed = apply_due_escalations(db, user_id=None)
            db.commit()
            print(f"PoshanSetu escalation run complete. Updated actions: {changed}")
            return changed
        except Exception:
            db.rollback()
            raise


if __name__ == "__main__":
    main()
