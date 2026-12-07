"""Add user profile avatars."""
import sqlalchemy as sa
from alembic import op
revision = '013_user_avatar'
down_revision = '012_event_top'
branch_labels = None
depends_on = None
def upgrade():
    if 'avatar' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('users')}:
        op.add_column('users', sa.Column('avatar', sa.String(500), nullable=False, server_default=''))
def downgrade():
    op.drop_column('users', 'avatar')
