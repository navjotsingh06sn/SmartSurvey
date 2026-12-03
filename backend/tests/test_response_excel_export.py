from io import BytesIO
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from app.services.excel_export_service import build_responses_workbook


MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def _inline_text(cell):
    inline = cell.find(f"{{{MAIN_NS}}}is")
    if inline is None:
        return ""
    return "".join(node.text or "" for node in inline.iter(f"{{{MAIN_NS}}}t"))


def test_response_workbook_uses_one_sheet_per_survey_and_preserves_answers():
    workbook_bytes = build_responses_workbook([
        {
            "survey_id": "survey-1",
            "title": "North / Ward: Follow-up",
            "questions": [
                {"id": "question-1", "text": "What changed?"},
                {"id": "question-2", "text": "Would you return?"},
            ],
            "responses": [
                {
                    "survey_id": "survey-1",
                    "response_id": "response-1",
                    "submitted_at": "2026-12-01 10:30:00+00:00",
                    "surveyor": "Casey Surveyor",
                    "location_name": "North Ward",
                    "assignment_id": "assignment-1",
                    "latitude": 30.74,
                    "longitude": 76.78,
                    "survey_version_id": "version-1",
                    "answers": [
                        {"question_id": "question-1", "answer_text": "A long written answer\nwith a second line."},
                        {"question_id": "question-2", "answer_boolean": False},
                    ],
                },
                {
                    "survey_id": "survey-1",
                    "response_id": "response-2",
                    "submitted_at": "2026-12-02 11:30:00+00:00",
                    "surveyor": "Casey Surveyor",
                    "location_name": "South Ward",
                    "assignment_id": "assignment-1",
                    "latitude": 30.75,
                    "longitude": 76.79,
                    "survey_version_id": "version-1",
                    "answers": [
                        {"question_id": "question-1", "answer_text": "A separate day response."},
                    ],
                },
            ],
        },
        {
            "survey_id": "survey-2",
            "title": "North / Ward: Follow-up",
            "questions": [],
            "responses": [],
        },
    ])

    with ZipFile(BytesIO(workbook_bytes)) as workbook:
        assert workbook.testzip() is None
        workbook_xml = ET.fromstring(workbook.read("xl/workbook.xml"))
        sheets = workbook_xml.findall(f"{{{MAIN_NS}}}sheets/{{{MAIN_NS}}}sheet")
        assert len(sheets) == 3
        assert sheets[0].attrib["name"] == "Select Survey"
        assert sheets[1].attrib["name"] == "North Ward Follow-up"
        assert sheets[2].attrib["name"] != sheets[1].attrib["name"]

        defined_name = workbook_xml.find(f"{{{MAIN_NS}}}definedNames/{{{MAIN_NS}}}definedName")
        assert defined_name is not None and defined_name.attrib["name"] == "SurveyOptions"
        selector = ET.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
        validations = selector.find(f"{{{MAIN_NS}}}dataValidations")
        assert validations is not None
        assert validations.find(f"{{{MAIN_NS}}}dataValidation").attrib["sqref"] == "B3"
        selector_link = selector.find(f"{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row[@r='4']/{{{MAIN_NS}}}c[@r='A4']")
        assert "HYPERLINK" in selector_link.find(f"{{{MAIN_NS}}}f").text
        assert selector_link.find(f"{{{MAIN_NS}}}v").text == "Open selected survey"
        selector_text = " ".join(_inline_text(cell) for cell in selector.findall(f"{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row/{{{MAIN_NS}}}c"))
        assert "North / Ward: Follow-up" in selector_text

        rels = ET.fromstring(workbook.read("xl/_rels/workbook.xml.rels"))
        worksheet_target = next(
            relation.attrib["Target"]
            for relation in rels.findall(f"{{http://schemas.openxmlformats.org/package/2006/relationships}}Relationship")
            if relation.attrib["Id"] == sheets[1].attrib[f"{{{REL_NS}}}id"]
        )
        sheet_xml = ET.fromstring(workbook.read(f"xl/{worksheet_target}"))
        rows = sheet_xml.findall(f"{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row")
        assert len(rows) == 3
        header_text = [_inline_text(cell) for cell in rows[0].findall(f"{{{MAIN_NS}}}c")]
        assert header_text[:7] == [
            "Survey ID", "Response ID", "Submitted At", "Surveyor", "Location Name", "Assignment ID", "Survey Version",
        ]
        assert "Latitude" not in header_text and "Longitude" not in header_text
        assert any(text.startswith("What changed? (QID ") for text in header_text)

        first_response = [_inline_text(cell) for cell in rows[1].findall(f"{{{MAIN_NS}}}c")]
        assert "Casey Surveyor" in first_response
        assert "North Ward" in first_response
        assert "A long written answer\nwith a second line." in first_response
        assert "No" in first_response

        second_response = [_inline_text(cell) for cell in rows[2].findall(f"{{{MAIN_NS}}}c")]
        assert "2026-12-02 11:30:00+00:00" in second_response
        assert "South Ward" in second_response


def test_response_workbook_is_valid_when_project_has_no_surveys():
    workbook_bytes = build_responses_workbook([])
    with ZipFile(BytesIO(workbook_bytes)) as workbook:
        assert workbook.testzip() is None
        workbook_xml = ET.fromstring(workbook.read("xl/workbook.xml"))
        sheets = workbook_xml.findall(f"{{{MAIN_NS}}}sheets/{{{MAIN_NS}}}sheet")
        assert len(sheets) == 2
        assert sheets[0].attrib["name"] == "Select Survey"
        assert sheets[1].attrib["name"] == "No surveys"


def test_selector_defaults_to_first_survey_with_saved_responses():
    workbook_bytes = build_responses_workbook([
        {"survey_id": "empty", "title": "Empty survey", "questions": [], "responses": []},
        {
            "survey_id": "has-data",
            "title": "Survey with responses",
            "questions": [],
            "responses": [{"response_id": "response-1", "answers": []}],
        },
    ])
    with ZipFile(BytesIO(workbook_bytes)) as workbook:
        selector = ET.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
        selected_cell = selector.find(f"{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row[@r='3']/{{{MAIN_NS}}}c[@r='B3']")
        assert _inline_text(selected_cell) == "Survey with responses"
