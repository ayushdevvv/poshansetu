"""Create worker-verified digital MCP card records."""
from alembic import op
from app.models import DigitalMCPCard

revision = "0004_digital_mcp_cards"
down_revision = "0003_care"
branch_labels = None
depends_on = None


def upgrade():
    DigitalMCPCard.__table__.create(bind=op.get_bind(), checkfirst=True)


def downgrade():
    DigitalMCPCard.__table__.drop(bind=op.get_bind(), checkfirst=True)
