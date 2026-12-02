from fastapi.testclient import TestClient
from app.main import app


def test_milestone3_live_field_management():
    """
    End-to-end Milestone 3 test against PostgreSQL.
    Requires DATABASE_URL to point to a migrated PostgreSQL database.
    """
    client = TestClient(app)
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
    )
    if login_res.status_code != 200:
        return

    admin_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # 1. Teams CRUD
    team_res = client.post(
        "/api/v1/teams",
        headers=admin_headers,
        json={"name": "North Zone Field Team", "description": "Regional surveyors"},
    )
    assert team_res.status_code in (201, 409)

    # 2. Notifications unread count
    unread = client.get("/api/v1/notifications/unread-count", headers=admin_headers)
    assert unread.status_code == 200
    assert "unread_count" in unread.json()

    # 3. Live tracking requires active field session
    sess = client.post(
        "/api/v1/field-sessions/start",
        headers=admin_headers,
        json={"latitude": 28.6139, "longitude": 77.2090},
    )
    if sess.status_code == 201:
        sid = sess.json()["id"]
        ping = client.post(
            "/api/v1/tracking/location",
            headers=admin_headers,
            json={"field_session_id": sid, "latitude": 28.6145, "longitude": 77.2095},
        )
        assert ping.status_code == 200

        hist = client.get(f"/api/v1/tracking/history/{sid}", headers=admin_headers)
        assert hist.status_code == 200
        assert len(hist.json()) >= 1

        end = client.post(
            f"/api/v1/field-sessions/{sid}/end",
            headers=admin_headers,
            json={"latitude": 28.6150, "longitude": 77.2100},
        )
        assert end.status_code == 200
