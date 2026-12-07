"""Store surnames and dates of birth while preserving existing accounts."""

import sqlalchemy as sa
from alembic import op

revision = '003_user_profile'
down_revision = '002_event_admission'
branch_labels = None
depends_on = None


def upgrade():
    # The initial migration creates tables from current model metadata.
    columns = {column['name'] for column in sa.inspect(op.get_bind()).get_columns('users')}
    if 'last_name' not in columns:
        op.add_column('users', sa.Column('last_name', sa.String(100), nullable=True))
    if 'birth_date' not in columns:
        op.add_column('users', sa.Column('birth_date', sa.Date(), nullable=True))


def downgrade():
    op.drop_column('users', 'birth_date')
    op.drop_column('users', 'last_name')
