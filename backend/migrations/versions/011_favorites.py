"""Add per-user event favorites."""
import sqlalchemy as sa
from alembic import op
revision = '011_favorites'
down_revision = '010_ticket_categories'
branch_labels = None
depends_on = None
def upgrade():
    if not sa.inspect(op.get_bind()).has_table('favorites'):
        op.create_table('favorites', sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), primary_key=True),
                        sa.Column('event_id', sa.Integer(), sa.ForeignKey('events.id'), primary_key=True))
def downgrade():
    op.drop_table('favorites')
