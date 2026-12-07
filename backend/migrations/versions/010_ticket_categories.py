"""Add ticket categories and their booking association."""
import sqlalchemy as sa
from alembic import op
revision = '010_ticket_categories'
down_revision = '009_notification_event'
branch_labels = None
depends_on = None
def upgrade():
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table('ticket_categories'):
        op.create_table('ticket_categories', sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('showing_id', sa.Integer(), sa.ForeignKey('showings.id'), nullable=False),
            sa.Column('name', sa.String(100), nullable=False), sa.Column('capacity', sa.Integer(), nullable=False),
            sa.Column('available', sa.Integer(), nullable=False), sa.Column('price_kopecks', sa.Integer(), nullable=False))
        op.create_index('ix_ticket_categories_showing_id', 'ticket_categories', ['showing_id'])
    if 'ticket_category_id' not in {c['name'] for c in inspector.get_columns('bookings')}:
        op.add_column('bookings', sa.Column('ticket_category_id', sa.Integer(), sa.ForeignKey('ticket_categories.id'), nullable=True))
def downgrade():
    op.drop_column('bookings', 'ticket_category_id')
    op.drop_table('ticket_categories')
