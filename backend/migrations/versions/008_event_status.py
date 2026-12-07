"""Preserve booking history for cancelled and removed events."""
import sqlalchemy as sa
from alembic import op
revision = '008_event_status'
down_revision = '007_venue_capacity'
branch_labels = None
depends_on = None
def upgrade():
    columns = {c['name'] for c in sa.inspect(op.get_bind()).get_columns('events')}
    for name in ('cancelled', 'deleted'):
        if name not in columns:
            op.add_column('events', sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false()))
def downgrade():
    op.drop_column('events', 'deleted')
    op.drop_column('events', 'cancelled')
