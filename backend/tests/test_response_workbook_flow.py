from io import BytesIO
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.main import app
from app.core.config import settings
from app.models.operations import FieldSession, SurveyAssignment, SurveyResponse


def test_surveyor_submissions_stay_in_their_survey_and_workbook_sheet():
    if not settings.SEED_ADMIN_EMAIL or not settings.SEED_ADMIN_PASSWORD:
        pytest.skip("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD for database integration tests")
    client = TestClient(app)
    admin_login = client.post(
        "/api/v1/auth/login",
        json={"email": settings.SEED_ADMIN_EMAIL, "password": settings.SEED_ADMIN_PASSWORD},
    )
    if admin_login.status_code != 200:
        pytest.skip("The local integration database has no seeded admin account")
    admin = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    surveyor_list = client.get("/api/v1/users?role=surveyor", headers=admin)
    candidates = [user for user in surveyor_list.json() if user["is_approved"] and user["is_active"]]
    if surveyor_list.status_code != 200 or not candidates:
        pytest.skip("The local integration database has no approved surveyor account")
    surveyor = next((user for user in candidates if user["email"] == "surveyor@example.com"), candidates[0])
    surveyor_id = surveyor["id"]
    surveyor_login = client.post(
        "/api/v1/auth/login",
        json={"email": surveyor["email"], "password": "SurveyorPassword123!"},
    )
    if surveyor_login.status_code != 200:
        pytest.skip("The seeded surveyor credentials are unavailable for submission-flow verification")
    field_headers = {"Authorization": f"Bearer {surveyor_login.json()['access_token']}"}

    survey_ids = []
    assignment_ids = []
    session_ids = []
    question_ids = {}
    try:
        for title in ("Workbook Flow Survey A", "Workbook Flow Survey B"):
            created = client.post("/api/v1/surveys", headers=admin, json={
                "title": title,
                "questions": [
                    {"question_text": "What did you observe?", "question_type": "short_text", "is_required": True},
                    {"question_text": "Optional follow-up", "question_type": "short_text", "is_required": False},
                ],
            })
            assert created.status_code == 201, created.text
            survey_id = created.json()["id"]
            survey_ids.append(survey_id)
            published = client.post(f"/api/v1/surveys/{survey_id}/versions/1/publish", headers=admin)
            assert published.status_code == 200, published.text
            details = client.get(f"/api/v1/surveys/{survey_id}", headers=admin).json()
            question_ids[survey_id] = [question["id"] for question in details["versions"][0]["questions"]]

        db: Session = SessionLocal()
        try:
            for survey_id in survey_ids:
                assignment = SurveyAssignment(
                    survey_id=survey_id,
                    surveyor_id=surveyor_id,
                    assigned_by=admin_login.json()["user"]["id"],
                    target_responses=10,
                    assigned_area="Workbook test area",
                )
                db.add(assignment)
                db.flush()
                assignment_ids.append(str(assignment.id))
            db.commit()
        finally:
            db.close()

        submission_plan = [
            (survey_ids[0], 0, "North site", "First survey response", "2026-12-01T09:00:00+00:00"),
            (survey_ids[0], 0, "South site", "Second day response", "2026-12-02T09:00:00+00:00"),
            (survey_ids[1], 1, "East site", "Different survey response", "2026-12-02T10:00:00+00:00"),
        ]
        for survey_id, assignment_index, location, answer_text, submitted_at in submission_plan:
            started = client.post("/api/v1/field-sessions/start", headers=field_headers, json={
                "assignment_id": assignment_ids[assignment_index], "latitude": 30.74, "longitude": 76.78,
            })
            assert started.status_code == 201, started.text
            session_id = started.json()["id"]
            session_ids.append(session_id)
            submission = client.post("/api/v1/responses", headers=field_headers, json={
                "survey_id": survey_id,
                "assignment_id": assignment_ids[assignment_index],
                "field_session_id": session_id,
                "is_anonymous": False,
                "client_submission_id": f"workbook-flow-{len(session_ids)}",
                "latitude": 30.74,
                "longitude": 76.78,
                "location_label": location,
                "submitted_at": submitted_at,
                "answers": [{"question_id": question_ids[survey_id][0], "answer_text": answer_text}],
            })
            assert submission.status_code == 201, submission.text
            assert len(submission.json()["answers"]) == 2
            assert submission.json()["answers"][1]["answer_text"] is None
            ended = client.post(f"/api/v1/field-sessions/{session_id}/end", headers=field_headers, json={})
            assert ended.status_code == 200, ended.text

        assignments = client.get("/api/v1/assignments", headers=admin).json()
        test_assignments = {item["id"]: item for item in assignments if item["id"] in assignment_ids}
        assert [test_assignments[item]["collected_responses"] for item in assignment_ids] == [2, 1]
        assert [test_assignments[item]["remaining_responses"] for item in assignment_ids] == [8, 9]

        history_a = client.get(f"/api/v1/responses/survey/{survey_ids[0]}", headers=admin)
        history_b = client.get(f"/api/v1/responses/survey/{survey_ids[1]}", headers=admin)
        assert [item["location_label"] for item in history_a.json()] == ["South site", "North site"]
        assert all(item["survey_id"] == survey_ids[0] for item in history_a.json())
        assert all(item["survey_id"] == survey_ids[1] for item in history_b.json())

        workbook_view = client.get("/api/v1/responses/workbook", headers=admin).json()["sheets"]
        sheet_a = next(sheet for sheet in workbook_view if sheet["survey_id"] == survey_ids[0])
        sheet_b = next(sheet for sheet in workbook_view if sheet["survey_id"] == survey_ids[1])
        assert sheet_a["response_count"] == 2 and sheet_b["response_count"] == 1
        question_key_a = f"question:{question_ids[survey_ids[0]][0]}"
        question_key_b = f"question:{question_ids[survey_ids[1]][0]}"
        assert [row[question_key_a] for row in sheet_a["rows"]] == ["First survey response", "Second day response"]
        assert [row[question_key_b] for row in sheet_b["rows"]] == ["Different survey response"]
        assert all(row["location_name"] in {"North site", "South site"} for row in sheet_a["rows"])
        assert all(row["location_name"] == "East site" for row in sheet_b["rows"])

        download = client.get("/api/v1/responses/export.xlsx", headers=admin)
        assert download.status_code == 200
        with ZipFile(BytesIO(download.content)) as archive:
            assert archive.testzip() is None
            worksheet_xml = [archive.read(name).decode("utf-8") for name in archive.namelist() if name.startswith("xl/worksheets/sheet")]
            survey_a_sheet = next(xml for xml in worksheet_xml if "First survey response" in xml)
            survey_b_sheet = next(xml for xml in worksheet_xml if "Different survey response" in xml)
            assert "Second day response" in survey_a_sheet
            assert "Different survey response" not in survey_a_sheet
            assert "First survey response" not in survey_b_sheet
    finally:
        db = SessionLocal()
        try:
            for session_id in session_ids:
                db.query(FieldSession).filter(FieldSession.id == session_id).delete(synchronize_session=False)
            db.query(SurveyResponse).filter(SurveyResponse.survey_id.in_(survey_ids)).delete(synchronize_session=False)
            db.query(SurveyAssignment).filter(SurveyAssignment.id.in_(assignment_ids)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
        for survey_id in survey_ids:
            client.delete(f"/api/v1/surveys/{survey_id}", headers=admin)
