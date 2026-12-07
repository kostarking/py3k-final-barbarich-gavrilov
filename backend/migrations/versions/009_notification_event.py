"""Link event notifications to their event."""
import sqlalchemy as sa
from alembic import op
revision = '009_notification_event'
down_revision = '008_event_status'
branch_labels = None
depends_on = None
def upgrade():
    if 'event_id' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('notifications')}:
        op.add_column('notifications', sa.Column('event_id', sa.Integer(), sa.ForeignKey('events.id'), nullable=True))
def downgrade():
    op.drop_column('notifications', 'event_id')
