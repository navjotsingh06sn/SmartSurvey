"""Create an Excel-compatible workbook without storing a second copy of responses."""

from __future__ import annotations

from io import BytesIO
import json
import math
import re
from typing import Any, Dict, List, Sequence
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
CONTENT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
ET.register_namespace("", MAIN_NS)
ET.register_namespace("r", REL_NS)


def _tag(name: str) -> str:
    return f"{{{MAIN_NS}}}{name}"


def _column_name(index: int) -> str:
    value = index + 1
    letters = ""
    while value:
        value, remainder = divmod(value - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def _sheet_title(title: str, index: int, used: set[str]) -> str:
    base = re.sub(r"\s+", " ", re.sub(r"[\[\]:*?/\\]", " ", title or "")).strip(" '") or f"Survey {index}"
    base = base[:31]
    candidate = base
    suffix_number = 2
    while candidate.casefold() in used:
        suffix = f" ({suffix_number})"
        candidate = f"{base[:31 - len(suffix)]}{suffix}"
        suffix_number += 1
    used.add(candidate.casefold())
    return candidate


def _answer_value(answer: Dict[str, Any] | Any | None) -> Any:
    if answer is None or answer == {}:
        return ""
    if not isinstance(answer, dict):
        return answer
    if answer.get("is_skipped"):
        return "Skipped"
    if answer.get("answer_text") is not None:
        return answer["answer_text"]
    if answer.get("answer_number") is not None:
        return answer["answer_number"]
    if answer.get("answer_boolean") is not None:
        return "Yes" if answer["answer_boolean"] else "No"
    if answer.get("answer_json") is not None:
        return json.dumps(answer["answer_json"], ensure_ascii=False, default=str)
    return ""


def _cell_value(cell: ET.Element, value: Any, style: int) -> None:
    cell.set("s", str(style))
    if value is None:
        return
    if isinstance(value, bool):
        cell.set("t", "b")
        cell_value = ET.SubElement(cell, _tag("v"))
        cell_value.text = "1" if value else "0"
    elif isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
        cell_value = ET.SubElement(cell, _tag("v"))
        cell_value.text = str(value)
    else:
        if isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False, default=str)
        cell.set("t", "inlineStr")
        inline = ET.SubElement(cell, _tag("is"))
        text = ET.SubElement(inline, _tag("t"))
        text.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        text.text = str(value)


def _styles_xml() -> bytes:
    root = ET.Element(_tag("styleSheet"))
    fonts = ET.SubElement(root, _tag("fonts"), count="2")
    ET.SubElement(fonts, _tag("font"))
    header_font = ET.SubElement(fonts, _tag("font"))
    ET.SubElement(header_font, _tag("b"))
    ET.SubElement(header_font, _tag("color"), rgb="FFFFFFFF")
    ET.SubElement(header_font, _tag("sz"), val="10")

    fills = ET.SubElement(root, _tag("fills"), count="3")
    ET.SubElement(ET.SubElement(fills, _tag("fill")), _tag("patternFill"), patternType="none")
    ET.SubElement(ET.SubElement(fills, _tag("fill")), _tag("patternFill"), patternType="gray125")
    header_fill = ET.SubElement(ET.SubElement(fills, _tag("fill")), _tag("patternFill"), patternType="solid")
    ET.SubElement(header_fill, _tag("fgColor"), rgb="FF2F6F92")
    ET.SubElement(header_fill, _tag("bgColor"), indexed="64")

    borders = ET.SubElement(root, _tag("borders"), count="2")
    ET.SubElement(borders, _tag("border"))
    border = ET.SubElement(borders, _tag("border"))
    for side in ("left", "right", "top", "bottom"):
        ET.SubElement(ET.SubElement(border, _tag(side)), _tag("color"), rgb="FFD7E4EC")
    ET.SubElement(border, _tag("diagonal"))

    cell_style_xfs = ET.SubElement(root, _tag("cellStyleXfs"), count="1")
    ET.SubElement(cell_style_xfs, _tag("xf"), numFmtId="0", fontId="0", fillId="0", borderId="0")
    cell_xfs = ET.SubElement(root, _tag("cellXfs"), count="3")
    ET.SubElement(cell_xfs, _tag("xf"), numFmtId="0", fontId="0", fillId="0", borderId="0", xfId="0")
    header_xf = ET.SubElement(cell_xfs, _tag("xf"), numFmtId="0", fontId="1", fillId="2", borderId="1", xfId="0", applyAlignment="1")
    ET.SubElement(header_xf, _tag("alignment"), vertical="center", wrapText="1")
    body_xf = ET.SubElement(cell_xfs, _tag("xf"), numFmtId="0", fontId="0", fillId="0", borderId="1", xfId="0", applyAlignment="1")
    ET.SubElement(body_xf, _tag("alignment"), vertical="top", wrapText="1")
    cell_styles = ET.SubElement(root, _tag("cellStyles"), count="1")
    ET.SubElement(cell_styles, _tag("cellStyle"), name="Normal", xfId="0", builtinId="0")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _worksheet_xml(sheet: Dict[str, Any], headers: List[str]) -> bytes:
    rows = sheet.get("responses", [])
    last_col = _column_name(max(len(headers) - 1, 0))
    root = ET.Element(_tag("worksheet"))
    ET.SubElement(root, _tag("dimension"), ref=f"A1:{last_col}{len(rows) + 1}")
    views = ET.SubElement(root, _tag("sheetViews"))
    view = ET.SubElement(views, _tag("sheetView"), showGridLines="0", workbookViewId="0")
    ET.SubElement(view, _tag("pane"), xSplit="7", ySplit="1", topLeftCell="H2", activePane="bottomRight", state="frozen")
    ET.SubElement(view, _tag("selection"), pane="bottomRight", activeCell="H2", sqref="H2")
    ET.SubElement(root, _tag("sheetFormatPr"), defaultRowHeight="36")
    cols = ET.SubElement(root, _tag("cols"))
    for idx, heading in enumerate(headers, start=1):
        width = min(58, max(16, min(len(str(heading)), 48) + 3))
        if idx in (2, 5):
            width = max(width, 26)
        ET.SubElement(cols, _tag("col"), min=str(idx), max=str(idx), width=str(width), customWidth="1")

    sheet_data = ET.SubElement(root, _tag("sheetData"))
    header_row = ET.SubElement(sheet_data, _tag("row"), r="1", ht="42", customHeight="1")
    for col_idx, heading in enumerate(headers):
        cell = ET.SubElement(header_row, _tag("c"), r=f"{_column_name(col_idx)}1")
        _cell_value(cell, heading, 1)

    for row_idx, response in enumerate(rows, start=2):
        row = ET.SubElement(sheet_data, _tag("row"), r=str(row_idx), ht="44", customHeight="1")
        response_answers = response.get("answers", [])
        answer_map = (
            {str(key): value for key, value in response_answers.items()}
            if isinstance(response_answers, dict)
            else {str(item.get("question_id")): item for item in response_answers}
        )
        values = [
            response.get("survey_id", sheet.get("survey_id", "")),
            response.get("response_id", ""),
            response.get("submitted_at", ""),
            response.get("surveyor", ""),
            response.get("location_name", ""),
            response.get("assignment_id", ""),
            response.get("survey_version", response.get("survey_version_id", "")),
        ]
        values.extend(_answer_value(answer_map.get(str(question.get("id")))) for question in sheet.get("questions", []))
        for col_idx, value in enumerate(values):
            cell = ET.SubElement(row, _tag("c"), r=f"{_column_name(col_idx)}{row_idx}")
            _cell_value(cell, value, 2)

    if headers:
        auto_filter = ET.SubElement(root, _tag("autoFilter"), ref=f"A1:{last_col}{len(rows) + 1}")
    ET.SubElement(root, _tag("pageMargins"), left="0.25", right="0.25", top="0.5", bottom="0.5", header="0.2", footer="0.2")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _selector_worksheet_xml(
    surveys: Sequence[Dict[str, Any]], sheet_titles: Sequence[str], selected_title: str
) -> bytes:
    last_row = len(surveys) + 6
    root = ET.Element(_tag("worksheet"))
    ET.SubElement(root, _tag("dimension"), ref=f"A1:D{last_row}")
    views = ET.SubElement(root, _tag("sheetViews"))
    view = ET.SubElement(views, _tag("sheetView"), showGridLines="0", workbookViewId="0")
    ET.SubElement(view, _tag("pane"), ySplit="6", topLeftCell="A7", activePane="bottomLeft", state="frozen")
    ET.SubElement(view, _tag("selection"), pane="bottomLeft", activeCell="A7", sqref="A7")
    ET.SubElement(root, _tag("sheetFormatPr"), defaultRowHeight="30")
    cols = ET.SubElement(root, _tag("cols"))
    for idx, width in enumerate((36, 40, 18, 34), start=1):
        ET.SubElement(cols, _tag("col"), min=str(idx), max=str(idx), width=str(width), customWidth="1")

    sheet_data = ET.SubElement(root, _tag("sheetData"))
    title_row = ET.SubElement(sheet_data, _tag("row"), r="1", ht="36", customHeight="1")
    title_cell = ET.SubElement(title_row, _tag("c"), r="A1")
    _cell_value(title_cell, "SmartSurvey · Survey Workbook", 1)
    ET.SubElement(sheet_data, _tag("row"), r="2")
    selector_row = ET.SubElement(sheet_data, _tag("row"), r="3", ht="30", customHeight="1")
    for ref, value, style in (("A3", "Select a survey", 1), ("B3", selected_title, 2)):
        cell = ET.SubElement(selector_row, _tag("c"), r=ref)
        _cell_value(cell, value, style)

    link_row = ET.SubElement(sheet_data, _tag("row"), r="4", ht="28", customHeight="1")
    link_cell = ET.SubElement(link_row, _tag("c"), r="A4", t="str", s="2")
    formula = ET.SubElement(link_cell, _tag("f"))
    formula.text = 'HYPERLINK("#\'"&SUBSTITUTE(B3,"\'","\'\'")&"\'!A1","Open selected survey")'
    ET.SubElement(link_cell, _tag("v")).text = "Open selected survey"
    ET.SubElement(sheet_data, _tag("row"), r="5")

    headings = ET.SubElement(sheet_data, _tag("row"), r="6", ht="32", customHeight="1")
    for idx, heading in enumerate(("Survey", "Survey ID", "Saved responses", "Worksheet tab")):
        cell = ET.SubElement(headings, _tag("c"), r=f"{_column_name(idx)}6")
        _cell_value(cell, heading, 1)

    hyperlinks = ET.Element(_tag("hyperlinks"))
    for index, (survey, sheet_title) in enumerate(zip(surveys, sheet_titles), start=7):
        row = ET.SubElement(sheet_data, _tag("row"), r=str(index), ht="32", customHeight="1")
        values = [survey.get("title") or sheet_title, survey.get("survey_id", ""), len(survey.get("responses", [])), sheet_title]
        for col_idx, value in enumerate(values):
            ref = f"{_column_name(col_idx)}{index}"
            cell = ET.SubElement(row, _tag("c"), r=ref)
            _cell_value(cell, value, 2)
        location = sheet_title.replace("'", "''")
        ET.SubElement(hyperlinks, _tag("hyperlink"), ref=f"A{index}", location=f"'{location}'!A1", display=str(values[0]))

    if len(surveys) > 0:
        ET.SubElement(root, _tag("autoFilter"), ref=f"A6:D{last_row}")
        validations = ET.SubElement(root, _tag("dataValidations"), count="1")
        validation = ET.SubElement(validations, _tag("dataValidation"), type="list", allowBlank="0", showErrorMessage="1", sqref="B3")
        ET.SubElement(validation, _tag("formula1")).text = "SurveyOptions"
        root.append(hyperlinks)
    ET.SubElement(root, _tag("pageMargins"), left="0.25", right="0.25", top="0.5", bottom="0.5", header="0.2", footer="0.2")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def build_responses_workbook(surveys: Sequence[Dict[str, Any]]) -> bytes:
    """Return an .xlsx workbook with one sheet per survey and saved response rows."""
    if not surveys:
        surveys = [{"title": "No surveys", "survey_id": "", "questions": [], "responses": []}]
    output = BytesIO()
    used_titles: set[str] = {"select survey"}
    sheet_titles = [_sheet_title(survey.get("title", ""), idx, used_titles) for idx, survey in enumerate(surveys, 1)]
    selected_title = next(
        (title for survey, title in zip(surveys, sheet_titles) if survey.get("responses")),
        sheet_titles[0],
    )

    with ZipFile(output, "w", compression=ZIP_DEFLATED) as workbook:
        content_types = ET.Element(f"{{{CONTENT_NS}}}Types")
        ET.SubElement(content_types, f"{{{CONTENT_NS}}}Default", Extension="rels", ContentType="application/vnd.openxmlformats-package.relationships+xml")
        ET.SubElement(content_types, f"{{{CONTENT_NS}}}Default", Extension="xml", ContentType="application/xml")
        ET.SubElement(content_types, f"{{{CONTENT_NS}}}Override", PartName="/xl/workbook.xml", ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")
        ET.SubElement(content_types, f"{{{CONTENT_NS}}}Override", PartName="/xl/styles.xml", ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml")
        for idx in range(0, len(surveys) + 1):
            ET.SubElement(content_types, f"{{{CONTENT_NS}}}Override", PartName=f"/xl/worksheets/sheet{idx + 1}.xml", ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml")
        workbook.writestr("xl/worksheets/sheet1.xml", _selector_worksheet_xml(surveys, sheet_titles, selected_title))
        for idx in range(1, len(surveys) + 1):
            workbook.writestr(f"xl/worksheets/sheet{idx + 1}.xml", _worksheet_xml(surveys[idx - 1], [
                "Survey ID", "Response ID", "Submitted At", "Surveyor", "Location Name", "Assignment ID", "Survey Version",
                *[
                    f"{question.get('text') or 'Question'} (QID {str(question.get('id'))[:8]})"
                    for question in surveys[idx - 1].get("questions", [])
                ],
            ]))

        workbook.writestr("[Content_Types].xml", ET.tostring(content_types, encoding="utf-8", xml_declaration=True))
        package_rels = ET.Element(f"{{{PKG_REL_NS}}}Relationships")
        ET.SubElement(package_rels, f"{{{PKG_REL_NS}}}Relationship", Id="rId1", Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument", Target="xl/workbook.xml")
        workbook.writestr("_rels/.rels", ET.tostring(package_rels, encoding="utf-8", xml_declaration=True))

        workbook_xml = ET.Element(_tag("workbook"))
        sheets_element = ET.SubElement(workbook_xml, _tag("sheets"))
        all_sheet_titles = ["Select Survey", *sheet_titles]
        for idx, title in enumerate(all_sheet_titles, 1):
            ET.SubElement(
                sheets_element,
                _tag("sheet"),
                {"name": title, "sheetId": str(idx), f"{{{REL_NS}}}id": f"rId{idx}"},
            )
        defined_names = ET.SubElement(workbook_xml, _tag("definedNames"))
        options = ET.SubElement(defined_names, _tag("definedName"), name="SurveyOptions")
        last_option_row = 6 + len(surveys)
        options.text = f"'Select Survey'!$A$7:$A${last_option_row}"
        ET.SubElement(workbook_xml, _tag("calcPr"), calcMode="auto", fullCalcOnLoad="1")
        workbook.writestr("xl/workbook.xml", ET.tostring(workbook_xml, encoding="utf-8", xml_declaration=True))

        workbook_rels = ET.Element(f"{{{PKG_REL_NS}}}Relationships")
        for idx in range(1, len(surveys) + 2):
            ET.SubElement(workbook_rels, f"{{{PKG_REL_NS}}}Relationship", Id=f"rId{idx}", Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet", Target=f"worksheets/sheet{idx}.xml")
        ET.SubElement(workbook_rels, f"{{{PKG_REL_NS}}}Relationship", Id=f"rId{len(surveys) + 2}", Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles", Target="styles.xml")
        workbook.writestr("xl/_rels/workbook.xml.rels", ET.tostring(workbook_rels, encoding="utf-8", xml_declaration=True))
        workbook.writestr("xl/styles.xml", _styles_xml())

    return output.getvalue()
