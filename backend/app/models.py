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
