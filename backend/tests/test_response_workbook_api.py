from io import BytesIO
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings


def test_admin_workbook_view_and_download_share_saved_survey_rows():
    if not settings.SEED_ADMIN_EMAIL or not settings.SEED_ADMIN_PASSWORD:
        pytest.skip("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD for database integration tests")
    client = TestClient(app)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": settings.SEED_ADMIN_EMAIL, "password": settings.SEED_ADMIN_PASSWORD},
    )
    if login.status_code != 200:
        pytest.skip("The local integration database has no seeded admin account")
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    view = client.get("/api/v1/responses/workbook", headers=headers)
    counts = client.get("/api/v1/responses/summary", headers=headers)
    download = client.get("/api/v1/responses/export.xlsx", headers=headers)
    assert view.status_code == counts.status_code == download.status_code == 200

    sheets = view.json()["sheets"]
    response_counts = {item["survey_id"]: item["response_count"] for item in counts.json()}
    assert len(sheets) == len(client.get("/api/v1/surveys", headers=headers).json())
    for sheet in sheets:
        assert all(row["survey_id"] == sheet["survey_id"] for row in sheet["rows"])
        assert sheet["response_count"] == len(sheet["rows"])
        assert sheet["response_count"] == response_counts.get(sheet["survey_id"], 0)
        assert [column["label"] for column in sheet["columns"][:7]] == [
            "Survey ID", "Response ID", "Submitted At", "Surveyor", "Location Name", "Assignment ID", "Survey Version",
        ]
        assert all("Latitude" not in column["label"] and "Longitude" not in column["label"] for column in sheet["columns"])

    with ZipFile(BytesIO(download.content)) as workbook:
        assert workbook.testzip() is None
        workbook_xml = workbook.read("xl/workbook.xml").decode("utf-8")
        assert workbook_xml.count("<sheet ") == len(sheets) + 1
        for name in workbook.namelist():
            if name.startswith("xl/worksheets/sheet"):
                worksheet = workbook.read(name).decode("utf-8")
                assert "Latitude" not in worksheet and "Longitude" not in worksheet


def test_workbook_routes_require_admin_authentication():
    client = TestClient(app)
    assert client.get("/api/v1/responses/workbook").status_code == 401
    assert client.get("/api/v1/responses/summary").status_code == 401
    assert client.get("/api/v1/responses/export.xlsx").status_code == 401
