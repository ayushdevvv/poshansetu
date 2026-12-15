"""Pregnancies, service history and atomic field write receipts."""

from alembic import op
from app.models import Pregnancy, CareEvent, SyncReceipt

revision = "0003_care"
down_revision = "0002_user_area_scope"
branch_labels = depends_on = None


def upgrade():
    for model in (Pregnancy, CareEvent, SyncReceipt):
        model.__table__.create(bind=op.get_bind(), checkfirst=True)


def downgrade():
    for model in (SyncReceipt, CareEvent, Pregnancy):
        model.__table__.drop(bind=op.get_bind(), checkfirst=True)
