from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings
import pytest
from app.services.pdf_service import generate_survey_pdf_bytes


def test_security_headers_present():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"


def test_reportlab_pdf_generation():
    pdf_bytes = generate_survey_pdf_bytes(
        survey_title="Water Quality Field Survey",
        survey_description="Regional assessment",
        survey_status="published",
        total_responses=12,
        gps_responses=10,
        completion_rate=75.0,
        question_summaries=[
            {
                "question_text": "Is water clear?",
                "question_type": "yes_no",
                "answer_count": 12,
                "summary": "Top: 'Yes' (9x)",
            }
        ],
        date_series=[{"date": "2026-11-30", "count": 12}],
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 500


def test_milestone4_analytics_and_pdf_endpoint():
    client = TestClient(app)
    if not settings.SEED_ADMIN_EMAIL or not settings.SEED_ADMIN_PASSWORD:
        pytest.skip("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD for database integration tests")
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": settings.SEED_ADMIN_EMAIL, "password": settings.SEED_ADMIN_PASSWORD},
    )
    if login_res.status_code != 200:
        pytest.skip("Configured seed Admin is not available in the integration database")

    admin_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}
    overview = client.get("/api/v1/analytics/overview", headers=admin_headers)
    assert overview.status_code == 200
    data = overview.json()
    assert "total_responses" in data
    assert "survey_wise_stats" in data

    if data["survey_wise_stats"]:
        sid = data["survey_wise_stats"][0]["survey_id"]
        pdf_res = client.get(f"/api/v1/analytics/surveys/{sid}/pdf", headers=admin_headers)
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert pdf_res.content.startswith(b"%PDF-")
