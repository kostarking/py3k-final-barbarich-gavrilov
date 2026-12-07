"""Allow the 16+ event rating."""

from alembic import op

revision = '005_age_rating_16'
down_revision = '004_event_age_rating'
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint('ck_events_age_rating', 'events', type_='check')
    op.create_check_constraint('ck_events_age_rating', 'events', 'age_rating IN (0, 6, 10, 12, 14, 16, 18)')


def downgrade():
    op.drop_constraint('ck_events_age_rating', 'events', type_='check')
    op.create_check_constraint('ck_events_age_rating', 'events', 'age_rating IN (0, 6, 10, 12, 14, 18)')
