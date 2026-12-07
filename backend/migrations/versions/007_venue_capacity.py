"""Add optional venue capacity."""
import sqlalchemy as sa
from alembic import op
revision = '007_venue_capacity'
down_revision = '006_notifications'
branch_labels = None
depends_on = None
def upgrade():
    if 'capacity' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('venues')}:
        op.add_column('venues', sa.Column('capacity', sa.Integer(), nullable=True))
def downgrade():
    op.drop_column('venues', 'capacity')
