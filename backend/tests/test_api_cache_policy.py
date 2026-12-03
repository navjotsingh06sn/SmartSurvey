from fastapi.testclient import TestClient

from app.main import app


def test_api_responses_are_never_cached():
    client = TestClient(app)
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store, no-cache, must-revalidate, max-age=0"
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["expires"] == "0"
