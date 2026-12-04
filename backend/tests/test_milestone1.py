from fastapi.testclient import TestClient
import pytest
from app.main import app
from app.core.config import settings
from app.db.session import get_db


def test_health_check():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_admin_role_is_rejected_by_public_registration():
    class EmptyQuery:
        def filter(self, *_args, **_kwargs):
            return self

        def first(self):
            return None

    class EmptyDb:
        def query(self, *_args, **_kwargs):
            return EmptyQuery()

    db = EmptyDb()
    app.dependency_overrides[get_db] = lambda: db
    try:
        response = TestClient(app).post(
            "/api/v1/auth/register",
            json={
                "email": "blocked-admin-test@example.com",
                "password": "TestPassword123!",
                "full_name": "Blocked Admin",
                "role": "admin",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert "cannot be created through public registration" in response.json()["detail"]


def test_full_milestone1_flow(monkeypatch):
    """
    End-to-end Milestone 1 test against the configured PostgreSQL database.
    Requires DATABASE_URL to point to a migrated PostgreSQL database.
    """
    client = TestClient(app)

    from app.routers import auth as auth_router, users as users_router

    sent_codes = {}

    async def capture_verification_email(email, otp):
        sent_codes[email] = otp
        return True

    async def accept_notification_email(_email):
        return True

    monkeypatch.setattr(auth_router, "send_verification_email", capture_verification_email)
    monkeypatch.setattr(users_router, "send_approval_email", accept_notification_email)

    if not settings.SEED_ADMIN_EMAIL or not settings.SEED_ADMIN_PASSWORD:
        pytest.skip("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD for database integration tests")

    # Use the Admin configured for this environment; never assume demo credentials.
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": settings.SEED_ADMIN_EMAIL, "password": settings.SEED_ADMIN_PASSWORD},
    )
    if login_res.status_code != 200:
        pytest.skip("Configured seed Admin is not available in the integration database")
    assert login_res.status_code == 200, login_res.text
    admin_jwt = login_res.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_jwt}"}

    # 4. Register surveyor
    surv_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "surveyor@example.com",
            "password": "SurveyorPassword123!",
            "full_name": "Field Surveyor",
            "role": "surveyor",
        },
    )
    assert surv_res.status_code == 201, surv_res.text
    surv_id = surv_res.json()["user"]["id"]
    surv_verify_code = sent_codes["surveyor@example.com"]

    assert client.post(
        "/api/v1/auth/verify-email",
        json={"email": "surveyor@example.com", "otp": surv_verify_code},
    ).status_code == 200

    # 5. Surveyor cannot login before admin approval
    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "surveyor@example.com", "password": "SurveyorPassword123!"},
    )
    assert blocked_login.status_code == 403

    # 6. Admin approves surveyor
    approve_res = client.post(f"/api/v1/users/{surv_id}/approve", headers=admin_headers)
    assert approve_res.status_code == 200
    assert approve_res.json()["is_approved"] is True

    # 7. Surveyor can now login
    surv_login = client.post(
        "/api/v1/auth/login",
        json={"email": "surveyor@example.com", "password": "SurveyorPassword123!"},
    )
    assert surv_login.status_code == 200
    surv_headers = {"Authorization": f"Bearer {surv_login.json()['access_token']}"}

    # 8. RBAC: Surveyor cannot create survey or list users
    assert client.get("/api/v1/users", headers=surv_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/surveys",
            headers=surv_headers,
            json={"title": "Unauthorized Survey"},
        ).status_code
        == 403
    )

    # 9. Admin creates and publishes a survey
    create_survey = client.post(
        "/api/v1/surveys",
        headers=admin_headers,
        json={
            "title": "Community Water Access Survey",
            "description": "Milestone 1 baseline survey",
            "questions": [
                {
                    "question_text": "Primary water source?",
                    "question_type": "short_text",
                    "is_required": True,
                }
            ],
        },
    )
    assert create_survey.status_code == 201, create_survey.text
    survey_id = create_survey.json()["id"]

    pub_res = client.patch(
        f"/api/v1/surveys/{survey_id}",
        headers=admin_headers,
        json={"status": "published"},
    )
    assert pub_res.status_code == 200
    assert pub_res.json()["status"] == "published"

    # 10. Dashboard summaries reflect real PostgreSQL counts
    admin_dash = client.get("/api/v1/dashboard/summary", headers=admin_headers)
    assert admin_dash.status_code == 200
    assert admin_dash.json()["total_users"] >= 2
    assert admin_dash.json()["active_surveys"] >= 1

    surv_dash = client.get("/api/v1/dashboard/summary", headers=surv_headers)
    assert surv_dash.status_code == 200
    assert surv_dash.json()["published_surveys_available"] >= 1
