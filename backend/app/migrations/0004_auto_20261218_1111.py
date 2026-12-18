from tortoise import migrations
from tortoise.migrations import operations as ops
from tortoise import fields

class Migration(migrations.Migration):
    dependencies = [('models', '0003_auto_20261218_1107')]

    initial = False

    operations = [
        ops.CreateModel(
            name='RateLimitBucket',
            fields=[
                ('key', fields.CharField(primary_key=True, unique=True, db_index=True, max_length=64)),
                ('hits', fields.IntField(default=0)),
                ('expires', fields.BigIntField(db_index=True)),
            ],
            options={'table': 'rate_limit_buckets', 'app': 'models', 'pk_attr': 'key'},
            bases=['Model'],
        ),
    ]
