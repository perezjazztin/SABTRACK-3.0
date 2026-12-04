from datetime import datetime
import re
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.core.security import UserRole


# Schema for handling login credentials submitted via POST /auth/login.
class LoginRequest(BaseModel):
    """Credentials submitted for authentication."""
    email: str = Field(..., max_length=255, description="Registered account email")
    password: str = Field(..., min_length=6, max_length=128, description="Account password")


# Account identity details for authorized profile and user management responses.
class UserRead(BaseModel):
    """Account identity representation without credentials."""
    id: int
    email: str
    full_name: str
    role: UserRole
    area_id: int | None = None
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SessionUserRead(UserRead):
    display_name: str | None = None


# Response returned upon successful authentication containing user profile, active permissions, and CSRF token.
class SessionUserResponse(BaseModel):
    """Session status and current user permissions."""
    user: SessionUserRead
    permissions: list[str]
    csrf_token: str


def display_name_comparison_key(value: str) -> str:
    return "".join(
        char for char in unicodedata.normalize("NFKD", value.casefold()) if char.isalnum()
    )


class DisplayNameUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(max_length=32)

    @field_validator("display_name", mode="before")
    @classmethod
    def validate_display_name(cls, value: object) -> object:
        if not isinstance(value, str):
            return value

        name = re.sub(r" +", " ", unicodedata.normalize("NFC", value).strip())
        if not re.fullmatch(r"(?=.*[A-Za-zÀ-ÖØ-öø-ÿ])[A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]{2,32}", name):
            raise ValueError("Use 2 to 32 characters with letters, numbers, spaces, apostrophes, or hyphens.")

        identity = display_name_comparison_key(name).translate(str.maketrans("013457", "oieast"))
        reserved = (
            "admin", "staff", "official", "moderator", "sabtrack", "ecogabay",
            "barangay", "kapitan", "captain", "kagawad", "chairperson", "system",
        )
        if identity in {"dpo", "you"} or any(title in identity for title in reserved):
            raise ValueError("Choose a display name without official titles or system names.")
        return name


# Generic JSON response envelope for operation feedback.
class MessageResponse(BaseModel):
    """Standard message response envelope."""
    message: str


# Schema for requesting a password reset email link.
class ForgotPasswordRequest(BaseModel):
    """Payload to initiate a password reset for a registered email."""
    email: str = Field(..., min_length=3, max_length=255)


# Schema for completing password reset using an emailed token.
class ResetPasswordRequest(BaseModel):
    """Payload to set a new password using a valid reset token."""
    token: str = Field(..., min_length=16, max_length=255)
    new_password: str = Field(..., min_length=8, max_length=128)


# Schema for creating/registering a new resident or staff user.
class UserCreate(BaseModel):
    """Payload to provision a new user account."""
    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: UserRole = Field(default=UserRole.RESIDENT)
    area_id: int | None = Field(default=None)
    resident_id_num: str | None = Field(default=None, max_length=50)
    verification_token: str | None = Field(default=None, description="Signed single-use identity verification token")


# Schema for toggling active account status.
class UserStatusUpdate(BaseModel):
    """Payload to activate or deactivate a user account."""
    is_active: bool


# Schema for changing user role in administrative dashboard.
class UserRoleUpdate(BaseModel):
    """Payload to modify a user's role."""
    role: UserRole


# Response schema for paginated or listed user directory results.
class UserListResponse(BaseModel):
    """Paginated or filtered list of user accounts."""
    items: list[UserRead]
    total: int
