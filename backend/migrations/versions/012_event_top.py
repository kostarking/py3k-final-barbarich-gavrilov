"""Add manually curated top positions."""
import sqlalchemy as sa
from alembic import op
revision = '012_event_top'
down_revision = '011_favorites'
branch_labels = None
depends_on = None
def upgrade():
    if 'top_rank' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('events')}:
        op.add_column('events', sa.Column('top_rank', sa.Integer(), nullable=True))
        op.create_unique_constraint('uq_events_top_rank', 'events', ['top_rank'])
def downgrade():
    op.drop_constraint('uq_events_top_rank', 'events', type_='unique')
    op.drop_column('events', 'top_rank')
