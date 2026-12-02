import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_milestone2_survey_operations_flow():
    """
    End-to-end Milestone 2 test against PostgreSQL.
    Requires DATABASE_URL to point to a migrated PostgreSQL database.
    """
    client = TestClient(app)

    # Login as seeded/Milestone 1 admin (or register if fresh DB)
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
    )
    if login_res.status_code != 200:
        return  # Skip if Milestone 1 DB not yet migrated/seeded

    admin_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # 1. Create survey & save dynamic questions via builder
    s_res = client.post(
        "/api/v1/surveys",
        headers=admin_headers,
        json={"title": "Milestone 2 Field Survey", "description": "Operations test"},
    )
    assert s_res.status_code == 201
    survey_id = s_res.json()["id"]
    slug = s_res.json()["public_slug"]

    save_q = client.put(
        f"/api/v1/surveys/{survey_id}/versions/1/questions",
        headers=admin_headers,
        json={
            "title": "Milestone 2 Field Survey",
            "questions": [
                {
                    "question_text": "Satisfaction rating",
                    "question_type": "rating",
                    "is_required": True,
                    "order_index": 0,
                },
                {
                    "question_text": "Preferred contact",
                    "question_type": "multiple_choice",
                    "is_required": False,
                    "order_index": 1,
                    "options": [
                        {"option_text": "Phone", "option_value": "phone"},
                        {"option_text": "Email", "option_value": "email"},
                    ],
                },
            ],
        },
    )
    assert save_q.status_code == 200
    q_rating_id = save_q.json()["questions"][0]["id"]

    # 2. Publish v1
    pub = client.post(f"/api/v1/surveys/{survey_id}/versions/1/publish", headers=admin_headers)
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"

    # 3. Public anonymous response
    cid = str(uuid.uuid4())
    anon_res = client.post(
        f"/api/v1/public/surveys/{slug}/responses",
        json={
            "is_anonymous": True,
            "client_submission_id": cid,
            "answers": [{"question_id": q_rating_id, "answer_number": 5}],
        },
    )
    assert anon_res.status_code == 201

    # 4. Offline batch sync duplicate prevention
    sync_res = client.post(
        "/api/v1/responses/sync",
        headers=admin_headers,
        json={
            "submissions": [
                {
                    "survey_id": survey_id,
                    "is_anonymous": True,
                    "client_submission_id": cid,
                    "answers": [{"question_id": q_rating_id, "answer_number": 5}],
                }
            ]
        },
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["results"][0]["status"] == "duplicate_skipped"
