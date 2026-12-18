from tortoise import fields
from tortoise.models import Model

ADMIN_LEVEL = -1
GUEST_LEVEL = 0
FREE_LEVEL = 1


class User(Model):
    id = fields.UUIDField(primary_key=True)
    username = fields.CharField(max_length=40, unique=True)
    display_name = fields.CharField(max_length=100)
    email = fields.CharField(max_length=254, null=True)
    avatar = fields.TextField(null=True)
    access_level = fields.IntField(default=FREE_LEVEL)
    created_at = fields.DatetimeField(auto_now_add=True)
    updated_at = fields.DatetimeField(auto_now=True)

    class Meta:
        table = "users"


class OAuthIdentity(Model):
    id = fields.UUIDField(primary_key=True)
    user: fields.ForeignKeyRelation[User] = fields.ForeignKeyField(
        "models.User", related_name="oauth_identities", on_delete=fields.CASCADE
    )
    provider = fields.CharField(max_length=32)
    provider_user_id = fields.CharField(max_length=255)
    provider_email = fields.CharField(max_length=254, null=True)
    created_at = fields.DatetimeField(auto_now_add=True)

    class Meta:
        table = "oauth_identities"
        unique_together = (("provider", "provider_user_id"), ("user", "provider"))


class AuthSession(Model):
    id = fields.UUIDField(primary_key=True)
    user: fields.ForeignKeyRelation[User] = fields.ForeignKeyField(
        "models.User", related_name="auth_sessions", on_delete=fields.CASCADE
    )
    refresh_id = fields.UUIDField()
    expires_at = fields.DatetimeField(db_index=True)

    class Meta:
        table = "auth_sessions"


class Tab(Model):
    id = fields.UUIDField(primary_key=True)
    uploader = fields.ForeignKeyField("models.User", related_name="tabs", on_delete=fields.CASCADE)
    title = fields.CharField(max_length=140, db_index=True)
    artist = fields.CharField(max_length=140, db_index=True)
    author_credit = fields.CharField(max_length=160)
    source = fields.CharField(max_length=500)
    body = fields.TextField()
    score = fields.JSONField(null=True)
    created_at = fields.DatetimeField(auto_now_add=True)
    updated_at = fields.DatetimeField(auto_now=True)

    class Meta:
        table = "tabs"


class TabRating(Model):
    id = fields.UUIDField(primary_key=True)
    tab = fields.ForeignKeyField("models.Tab", related_name="ratings", on_delete=fields.CASCADE)
    user = fields.ForeignKeyField("models.User", related_name="tab_ratings", on_delete=fields.CASCADE)
    score = fields.SmallIntField()

    class Meta:
        table = "tab_ratings"
        unique_together = (("tab", "user"),)


class TabReport(Model):
    id = fields.UUIDField(primary_key=True)
    tab = fields.ForeignKeyField("models.Tab", related_name="reports", null=True, on_delete=fields.SET_NULL)
    reporter = fields.ForeignKeyField("models.User", related_name="tab_reports", on_delete=fields.CASCADE)
    reviewer = fields.ForeignKeyField("models.User", related_name="reviewed_reports", null=True, on_delete=fields.SET_NULL)
    tab_label = fields.CharField(max_length=285)
    reason = fields.TextField()
    status = fields.CharField(max_length=12, default="pending", db_index=True)
    created_at = fields.DatetimeField(auto_now_add=True)
    reviewed_at = fields.DatetimeField(null=True)

    class Meta:
        table = "tab_reports"
        unique_together = (("tab", "reporter"),)


class UserRestriction(Model):
    id = fields.UUIDField(primary_key=True)
    user = fields.ForeignKeyField("models.User", related_name="restrictions", on_delete=fields.CASCADE)
    moderator = fields.ForeignKeyField("models.User", related_name="issued_restrictions", null=True, on_delete=fields.SET_NULL)
    action = fields.CharField(max_length=12)
    reason = fields.TextField()
    created_at = fields.DatetimeField(auto_now_add=True)
    expires_at = fields.DatetimeField(null=True)
    lifted_at = fields.DatetimeField(null=True)

    class Meta:
        table = "user_restrictions"
        indexes = (("user_id", "action", "lifted_at"),)


class RateLimitBucket(Model):
    key = fields.CharField(max_length=64, primary_key=True)
    hits = fields.IntField(default=0)
    expires = fields.BigIntField(db_index=True)

    class Meta:
        table = "rate_limit_buckets"
