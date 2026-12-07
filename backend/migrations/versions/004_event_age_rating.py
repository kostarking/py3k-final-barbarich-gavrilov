"""Add age ratings to existing events."""

import sqlalchemy as sa
from alembic import op

revision = '004_event_age_rating'
down_revision = '003_user_profile'
branch_labels = None
depends_on = None


def upgrade():
    # A fresh database already has this column via the initial metadata migration.
    columns = {column['name'] for column in sa.inspect(op.get_bind()).get_columns('events')}
    if 'age_rating' not in columns:
        op.add_column('events', sa.Column('age_rating', sa.Integer(), nullable=False, server_default='14'))
        op.create_check_constraint('ck_events_age_rating', 'events', 'age_rating IN (0, 6, 10, 12, 14, 18)')


def downgrade():
    op.drop_constraint('ck_events_age_rating', 'events', type_='check')
    op.drop_column('events', 'age_rating')
