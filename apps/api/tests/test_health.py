def test_health_endpoint_structure(client):
    """Verifies that /api/v1/health returns the correct structured schema."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200

    data = response.json()
    assert "status" in data
    assert data["status"] in ["ok", "degraded"]
    assert "version" in data
    assert data["version"] == "3.0.0"
    assert "environment" in data
    assert "timestamp" in data
    assert "database" in data
    assert data["database"] in ["connected", "disconnected"]
    assert isinstance(data["serverless"], bool)

    # Ensure sensitive system details are not leaked
    assert "password" not in str(data).lower()
    assert "secret" not in str(data).lower()
    assert "postgresql://" not in str(data)


def test_root_endpoint(client):
    """Verifies that root entrypoint provides API metadata and links."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "SABTRACK API"
    assert "/api/v1/docs" in data["docs_url"]
    assert "/api/v1/health" in data["health_url"]


def test_not_found_returns_structured_error(client):
    """Verifies that 404 errors adhere to the standard error envelope."""
    response = client.get("/api/v1/nonexistent-route-xyz")
    assert response.status_code == 404
    data = response.json()
    assert "error" in data
    assert data["error"]["code"] == "HTTP_404"
    assert "message" in data["error"]


def test_serverless_runtime_does_not_initialize_local_storage(monkeypatch, tmp_path):
    from pathlib import Path

    from fastapi.testclient import TestClient

    from app.core import config
    from app.main import app

    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.setattr(config, "_API_DIR", Path("/var/task"))
    serverless = config.Settings(_env_file=None)
    assert serverless.VERCEL is True
    assert serverless.SESSION_COOKIE_SECURE is True
    assert serverless.MAX_UPLOAD_SIZE_BYTES == 4 * 1024 * 1024

    monkeypatch.setattr(config.settings, "VERCEL", serverless.VERCEL)
    monkeypatch.setattr(config.settings, "STORAGE_UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr(config.settings, "STORAGE_EMAIL_DIR", tmp_path / "emails")
    with TestClient(app):
        assert not config.settings.STORAGE_UPLOAD_DIR.exists()
        assert not config.settings.STORAGE_EMAIL_DIR.exists()

    monkeypatch.setattr(config, "_API_DIR", tmp_path)
    assert config.Settings(_env_file=None).VERCEL is False
