"""Allow one ticket inventory per event alongside scheduled seats."""

import sqlalchemy as sa
from alembic import op

revision = '002_event_admission'
down_revision = '001_initial'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    # The initial migration creates tables from current model metadata.
    if 'is_admission' not in {column['name'] for column in sa.inspect(bind).get_columns('showings')}:
        op.add_column('showings', sa.Column('is_admission', sa.Boolean(), nullable=False, server_default=sa.false()))
        op.create_index('uq_showings_event_admission', 'showings', ['event_id'], unique=True,
                        postgresql_where=sa.text('is_admission'), sqlite_where=sa.text('is_admission'))

    # A single former session can become the event inventory without changing its bookings.
    op.execute(sa.text('''
        UPDATE showings SET is_admission = TRUE
        WHERE event_id IN (
            SELECT s.event_id
            FROM showings s JOIN events e ON e.id = s.event_id
            WHERE lower(trim(e.category)) NOT IN ('театр', 'кино', 'детям')
            GROUP BY s.event_id HAVING count(*) = 1
        )
    '''))


def downgrade():
    op.drop_index('uq_showings_event_admission', table_name='showings')
    op.drop_column('showings', 'is_admission')
