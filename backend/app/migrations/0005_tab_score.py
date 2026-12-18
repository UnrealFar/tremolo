from tortoise import fields, migrations
from tortoise.migrations import operations as ops


class Migration(migrations.Migration):
    dependencies = [("models", "0004_auto_20261218_1111")]
    operations = [ops.AddField(model_name="Tab", name="score", field=fields.JSONField(null=True))]
