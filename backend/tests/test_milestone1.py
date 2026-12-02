from fastapi.testclient import TestClient
from app.main import app


def test_health_check():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_full_milestone1_flow():
    """
    End-to-end Milestone 1 test against the configured PostgreSQL database.
    Requires DATABASE_URL to point to a migrated PostgreSQL database.
    """
    client = TestClient(app)

    # 1. Register first admin
    admin_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "admin@example.com",
            "password": "AdminPassword123!",
            "full_name": "Test Admin",
            "role": "admin",
        },
    )
    if admin_res.status_code == 409:
        # DB already seeded from prior run; skip destructive assumptions
        return

    assert admin_res.status_code == 201, admin_res.text
    admin_token = admin_res.json()["verification_token_dev"]
    assert admin_token

    # 2. Verify admin email
    verify_res = client.post("/api/v1/auth/verify-email", json={"token": admin_token})
    assert verify_res.status_code == 200

    # 3. Login as admin
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
    )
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
    surv_verify_token = surv_res.json()["verification_token_dev"]

    assert client.post("/api/v1/auth/verify-email", json={"token": surv_verify_token}).status_code == 200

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
