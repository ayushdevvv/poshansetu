"""Add district/block visibility scope to user accounts."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0002_user_area_scope"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

def upgrade():
    columns = {column["name"] for column in inspect(op.get_bind()).get_columns("users")}
    if "scope_district" not in columns:
        op.add_column("users", sa.Column("scope_district", sa.String(length=120), nullable=True))
    if "scope_block" not in columns:
        op.add_column("users", sa.Column("scope_block", sa.String(length=120), nullable=True))

def downgrade():
    columns = {column["name"] for column in inspect(op.get_bind()).get_columns("users")}
    if "scope_block" in columns:
        op.drop_column("users", "scope_block")
    if "scope_district" in columns:
        op.drop_column("users", "scope_district")
