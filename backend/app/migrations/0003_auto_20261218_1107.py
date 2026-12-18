from tortoise import migrations
from tortoise.migrations import operations as ops
from tortoise.fields.base import OnDelete
from uuid import uuid4
from tortoise import fields
from tortoise.indexes import Index

class Migration(migrations.Migration):
    dependencies = [('models', '0002_auto_20261217_1225')]

    initial = False

    operations = [
        ops.CreateModel(
            name='Tab',
            fields=[
                ('id', fields.UUIDField(primary_key=True, default=uuid4, unique=True, db_index=True)),
                ('uploader', fields.ForeignKeyField('models.User', source_field='uploader_id', db_constraint=True, to_field='id', related_name='tabs', on_delete=OnDelete.CASCADE)),
                ('title', fields.CharField(db_index=True, max_length=140)),
                ('artist', fields.CharField(db_index=True, max_length=140)),
                ('author_credit', fields.CharField(max_length=160)),
                ('source', fields.CharField(max_length=500)),
                ('body', fields.TextField(unique=False)),
                ('created_at', fields.DatetimeField(auto_now=False, auto_now_add=True)),
                ('updated_at', fields.DatetimeField(auto_now=True, auto_now_add=False)),
            ],
            options={'table': 'tabs', 'app': 'models', 'pk_attr': 'id'},
            bases=['Model'],
        ),
        ops.CreateModel(
            name='TabRating',
            fields=[
                ('id', fields.UUIDField(primary_key=True, default=uuid4, unique=True, db_index=True)),
                ('tab', fields.ForeignKeyField('models.Tab', source_field='tab_id', db_constraint=True, to_field='id', related_name='ratings', on_delete=OnDelete.CASCADE)),
                ('user', fields.ForeignKeyField('models.User', source_field='user_id', db_constraint=True, to_field='id', related_name='tab_ratings', on_delete=OnDelete.CASCADE)),
                ('score', fields.SmallIntField()),
            ],
            options={'table': 'tab_ratings', 'app': 'models', 'unique_together': (('tab', 'user'),), 'pk_attr': 'id'},
            bases=['Model'],
        ),
        ops.CreateModel(
            name='TabReport',
            fields=[
                ('id', fields.UUIDField(primary_key=True, default=uuid4, unique=True, db_index=True)),
                ('tab', fields.ForeignKeyField('models.Tab', source_field='tab_id', null=True, db_constraint=True, to_field='id', related_name='reports', on_delete=OnDelete.SET_NULL)),
                ('reporter', fields.ForeignKeyField('models.User', source_field='reporter_id', db_constraint=True, to_field='id', related_name='tab_reports', on_delete=OnDelete.CASCADE)),
                ('reviewer', fields.ForeignKeyField('models.User', source_field='reviewer_id', null=True, db_constraint=True, to_field='id', related_name='reviewed_reports', on_delete=OnDelete.SET_NULL)),
                ('tab_label', fields.CharField(max_length=285)),
                ('reason', fields.TextField(unique=False)),
                ('status', fields.CharField(default='pending', db_index=True, max_length=12)),
                ('created_at', fields.DatetimeField(auto_now=False, auto_now_add=True)),
                ('reviewed_at', fields.DatetimeField(null=True, auto_now=False, auto_now_add=False)),
            ],
            options={'table': 'tab_reports', 'app': 'models', 'unique_together': (('tab', 'reporter'),), 'pk_attr': 'id'},
            bases=['Model'],
        ),
        ops.CreateModel(
            name='UserRestriction',
            fields=[
                ('id', fields.UUIDField(primary_key=True, default=uuid4, unique=True, db_index=True)),
                ('user', fields.ForeignKeyField('models.User', source_field='user_id', db_constraint=True, to_field='id', related_name='restrictions', on_delete=OnDelete.CASCADE)),
                ('moderator', fields.ForeignKeyField('models.User', source_field='moderator_id', null=True, db_constraint=True, to_field='id', related_name='issued_restrictions', on_delete=OnDelete.SET_NULL)),
                ('action', fields.CharField(max_length=12)),
                ('reason', fields.TextField(unique=False)),
                ('created_at', fields.DatetimeField(auto_now=False, auto_now_add=True)),
                ('expires_at', fields.DatetimeField(null=True, auto_now=False, auto_now_add=False)),
                ('lifted_at', fields.DatetimeField(null=True, auto_now=False, auto_now_add=False)),
            ],
            options={'table': 'user_restrictions', 'app': 'models', 'indexes': [Index(fields=['user_id', 'action', 'lifted_at'])], 'pk_attr': 'id'},
            bases=['Model'],
        ),
    ]
