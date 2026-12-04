import os
from pathlib import Path
from typing import List, Optional
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolves the absolute path to the backend root directory for locating configuration files and storage.
_API_DIR = Path(__file__).resolve().parent.parent.parent
_ENV_FILE = os.getenv("ENV_FILE", str(_API_DIR / ".env"))


# Application configuration class using Pydantic Settings for type validation and environment parsing.
class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    PROJECT_NAME: str = "SABTRACK API"
    VERSION: str = "3.0.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = Field(default="development", description="Runtime environment")
    VERCEL: bool = False

    # PostgreSQL Database URL using modern psycopg 3.x driver
    DATABASE_URL: str = Field(
        default="postgresql+psycopg://postgres:postgres@localhost:5432/sabtrack_dev",
        description="PostgreSQL connection string"
    )

    # CORS Allowed Origins for browser cross-origin resource sharing
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    FRONTEND_URL: str = Field(
        default="http://localhost:3000",
        description="Base frontend URL used in password reset and email links",
    )

    LOG_LEVEL: str = "INFO"

    # Session Authentication & Cookie Settings
    SESSION_COOKIE_NAME: str = "sabtrack_session"
    CSRF_COOKIE_NAME: str = "sabtrack_csrf"
    SESSION_EXPIRE_SECONDS: int = 60 * 60 * 24 * 7  # 7 days
    SESSION_COOKIE_SECURE: bool = Field(
        default=False,
        description="Set to True in HTTPS production environments"
    )
    SESSION_COOKIE_SAMESITE: str = "lax"

    # Rate Limiting for Authentication (prevents brute-force password guessing)
    LOGIN_MAX_ATTEMPTS: int = 5
    LOGIN_LOCKOUT_MINUTES: int = 15

    # Storage settings for resident report images and uploads
    STORAGE_UPLOAD_DIR: Path = Field(
        default=_API_DIR / "storage" / "uploads",
        description="Protected local directory for uploaded files"
    )
    MAX_UPLOAD_SIZE_BYTES: int = Field(
        default=30 * 1024 * 1024,  # 30 MB
        description="Maximum allowed image upload size in bytes"
    )
    SUPABASE_URL: Optional[str] = None
    SUPABASE_STORAGE_SERVICE_ROLE_KEY: Optional[str] = None
    EVIDENCE_STORAGE_BUCKET: Optional[str] = None

    # Email & Notification Settings (100% Free via Gmail SMTP or Local Dev Simulator)
    SMTP_ENABLED: bool = Field(default=False, description="Enable real SMTP email dispatching")
    RESEND_API_KEY: Optional[str] = None
    CRON_SECRET: Optional[str] = None
    SMTP_HOST: str = Field(default="smtp.gmail.com", description="SMTP server hostname")
    SMTP_PORT: int = Field(default=587, description="SMTP server port (587 for TLS, 465 for SSL)")
    SMTP_USER: Optional[str] = Field(default=None, description="Sender email address")
    SMTP_PASSWORD: Optional[str] = Field(default=None, description="Gmail 16-character App Password")
    SMTP_FROM_NAME: str = Field(default="SABTRACK - Barangay Sabang", description="Sender display name")
    SMTP_FROM_EMAIL: Optional[str] = Field(default=None, description="Sender email address")
    SMTP_USE_TLS: bool = Field(default=True, description="Use TLS encryption")
    STORAGE_EMAIL_DIR: Path = Field(
        default=_API_DIR / "storage" / "emails",
        description="Local directory for offline simulated email previews"
    )

    # EcoBot & AI Settings (Google Gemini 1.5 Flash Search Grounding)
    GEMINI_API_KEY: Optional[str] = Field(
        default=None,
        description="Google AI Studio Gemini API key for free web-grounded EcoBot search"
    )
    GEMINI_API_KEYS: Optional[str] = Field(
        default=None,
        description="Comma-separated list of Gemini API keys for zero-cost quota rotation"
    )

    @model_validator(mode="after")
    def configure_runtime(self) -> "Settings":
        for scheme in ("postgres://", "postgresql://"):
            if self.DATABASE_URL.startswith(scheme):
                self.DATABASE_URL = "postgresql+psycopg://" + self.DATABASE_URL[len(scheme):]
                break
        # Vercel can omit system environment variables from the Python process.
        self.VERCEL = self.VERCEL or _API_DIR.is_relative_to(Path("/var/task"))
        if self.VERCEL:
            self.MAX_UPLOAD_SIZE_BYTES = min(self.MAX_UPLOAD_SIZE_BYTES, 4 * 1024 * 1024)
        if self.VERCEL or self.ENVIRONMENT.lower() == "production":
            self.SESSION_COOKIE_SECURE = True
        return self

    # Configuration for loading environment variables from .env file
    model_config = SettingsConfigDict(
        env_file=_ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )


# Instantiates the global singleton settings object used across the application.
settings = Settings()
