"""Idempotent CLI importer for official AISHE/UGC/AICTE institution datasets.

Usage (dry run first — writes nothing to PostgreSQL):
    python -m scripts.import_institutions \\
        --source AISHE \\
        --type UNIVERSITY \\
        --source-date 2026-01-01 \\
        --file data/institutions/aishe_universities.csv \\
        --dry-run

Remove --dry-run only after reviewing counts, sample rows, and flagged possible duplicates.
Never invents codes, never auto-merges name-only matches, never deletes linked institutions.
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import hashlib
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.db.session import build_async_engine, build_session_factory
from app.models import Institution, InstitutionImportBatch, InstitutionSourceRecord
from app.modules.institutions.service import normalize_institution_name
from sqlalchemy import select

STATE_NAME_TO_CODE: dict[str, str] = {
    "andaman and nicobar islands": "AN",
    "andaman & nicobar islands": "AN",
    "andhra pradesh": "AP",
    "arunachal pradesh": "AR",
    "assam": "AS",
    "bihar": "BR",
    "chandigarh": "CH",
    "chhattisgarh": "CG",
    "dadra and nagar haveli": "DN",
    "dadra and nagar haveli and daman and diu": "DN",
    "the dadra and nagar haveli and daman and diu": "DN",
    "daman and diu": "DD",
    "delhi": "DL",
    "nct of delhi": "DL",
    "goa": "GA",
    "gujarat": "GJ",
    "haryana": "HR",
    "himachal pradesh": "HP",
    "jammu and kashmir": "JK",
    "jammu & kashmir": "JK",
    "jharkhand": "JH",
    "karnataka": "KA",
    "kerala": "KL",
    "ladakh": "LA",
    "lakshadweep": "LD",
    "madhya pradesh": "MP",
    "maharashtra": "MH",
    "manipur": "MN",
    "meghalaya": "ML",
    "mizoram": "MZ",
    "nagaland": "NL",
    "odisha": "OR",
    "orissa": "OR",
    "puducherry": "PY",
    "pondicherry": "PY",
    "punjab": "PB",
    "rajasthan": "RJ",
    "sikkim": "SK",
    "tamil nadu": "TN",
    "telangana": "TS",
    "tripura": "TR",
    "uttar pradesh": "UP",
    "uttarakhand": "UK",
    "west bengal": "WB",
}

CODE_HEADERS = ("aishe code", "aishe_code", "official_code", "code", "id", "institution code")
NAME_HEADERS = ("name", "institution name", "college name", "university name", "standalone name")
STATE_HEADERS = ("state", "state name", "state_code", "state/ut")
DISTRICT_HEADERS = ("district", "district name")
AFFILIATION_HEADERS = (
    "university name",
    "affiliated university",
    "university affiliation",
    "university",
    "affiliating university",
)
SUBTYPE_HEADERS = (
    "university type",
    "college type",
    "standalone type",
    "institution type",
    "type",
)


def _excel_col_index(cell_ref: str) -> int:
    match = re.match(r"([A-Z]+)", cell_ref or "")
    if not match:
        return 0
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - 64)
    return idx - 1


def _read_xlsx_streaming(path: Path) -> list[dict[str, str]]:
    """Stream .xlsx rows using stdlib zipfile + ElementTree (handles 35MB+ AISHE exports)."""
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        shared: list[str] = []
        if "xl/sharedStrings.xml" in names:
            with zf.open("xl/sharedStrings.xml") as sf:
                for _ev, el in ET.iterparse(sf, events=("end",)):  # noqa: S314
                    if el.tag.endswith("}si"):
                        shared.append(
                            "".join(t.text or "" for t in el.iter() if t.tag.endswith("}t"))
                        )
                        el.clear()

        sheets = sorted(n for n in names if n.startswith("xl/worksheets/sheet"))
        if not sheets:
            return []

        headers: list[str] | None = None
        out: list[dict[str, str]] = []
        with zf.open(sheets[0]) as sh:
            for _ev, el in ET.iterparse(sh, events=("end",)):  # noqa: S314
                if not el.tag.endswith("}row"):
                    continue
                row_map: dict[int, str] = {}
                for cell in el:
                    if not cell.tag.endswith("}c"):
                        continue
                    ci = _excel_col_index(cell.attrib.get("r", "A1"))
                    ctype = cell.attrib.get("t", "")
                    v_el = next((x for x in cell if x.tag.endswith("}v")), None)
                    is_el = next((x for x in cell if x.tag.endswith("}is")), None)
                    if ctype == "s" and v_el is not None and v_el.text is not None:
                        val = shared[int(v_el.text)]
                    elif ctype == "inlineStr" and is_el is not None:
                        val = "".join(x.text or "" for x in is_el.iter() if x.tag.endswith("}t"))
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    else:
                        val = ""
                    row_map[ci] = val.strip()
                el.clear()
                if not row_map:
                    continue
                max_i = max(row_map.keys())
                values = [row_map.get(i, "") for i in range(max_i + 1)]
                if headers is None:
                    lowered = [_clean_header(v) for v in values]
                    if any(h in CODE_HEADERS for h in lowered):
                        headers = lowered
                    continue
                if any(values):
                    out.append(
                        {
                            headers[i]: values[i]
                            for i in range(min(len(headers), len(values)))
                            if headers[i]
                        }
                    )
        return out


def _clean_header(key: str) -> str:
    return re.sub(r"\s+", " ", key.strip().lower())


def _pick(row: dict[str, str], candidates: tuple[str, ...]) -> str:
    for cand in candidates:
        val = row.get(cand, "").strip()
        if val:
            return val
    return ""


def normalize_state_code(raw_state: str) -> str | None:
    cleaned = re.sub(r"\s+", " ", raw_state.strip().lower())
    if not cleaned:
        return None
    if len(cleaned) == 2 and cleaned.isalpha():
        return cleaned.upper()
    return STATE_NAME_TO_CODE.get(cleaned)


@dataclass(frozen=True, slots=True)
class ParsedInstitutionRow:
    official_code: str
    name: str
    normalised_name: str
    institution_type: str
    state_code: str
    district: str | None
    university_affiliation: str | None
    raw_payload: dict[str, Any]


def read_rows_from_file(path: Path) -> list[dict[str, str]]:
    """Read rows from CSV (or XLSX if openpyxl is installed) with normalized header keys."""
    suffix = path.suffix.lower()
    if suffix == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as fh:
            reader = csv.DictReader(fh)
            return [
                {_clean_header(k): (v or "").strip() for k, v in raw.items() if k is not None}
                for raw in reader
            ]
    if suffix in {".xlsx", ".xlsm"}:
        return _read_xlsx_streaming(path)
    raise RuntimeError(f"Unsupported file type '{suffix}'. Use .csv or .xlsx.")


def parse_institution_rows(
    raw_rows: list[dict[str, str]],
    *,
    default_type: str,
    source_code: str,
    source_date: str,
) -> tuple[list[ParsedInstitutionRow], list[tuple[int, str]]]:
    """Parse and validate rows; reject rows missing official code, name, or valid state."""
    parsed: list[ParsedInstitutionRow] = []
    rejected: list[tuple[int, str]] = []
    seen_codes: set[str] = set()

    for idx, row in enumerate(raw_rows, start=2):
        official_code = _pick(row, CODE_HEADERS)
        name = _pick(row, NAME_HEADERS)
        raw_state = _pick(row, STATE_HEADERS)

        if not official_code:
            rejected.append((idx, "missing_official_code"))
            continue
        if official_code in seen_codes:
            rejected.append((idx, f"duplicate_code_in_file:{official_code}"))
            continue
        if not name:
            rejected.append((idx, f"missing_name:{official_code}"))
            continue
        norm_name = normalize_institution_name(name)
        if not norm_name:
            rejected.append((idx, f"invalid_name:{official_code}"))
            continue
        state_code = normalize_state_code(raw_state)
        if state_code is None:
            rejected.append((idx, f"unrecognized_state:{raw_state!r}"))
            continue

        district = _pick(row, DISTRICT_HEADERS) or None
        affiliation = (
            _pick(row, AFFILIATION_HEADERS) if default_type == "COLLEGE" else ""
        ) or None
        subtype = _pick(row, SUBTYPE_HEADERS) or None

        seen_codes.add(official_code)
        parsed.append(
            ParsedInstitutionRow(
                official_code=official_code,
                name=name[:300],
                normalised_name=norm_name[:300],
                institution_type=default_type.upper(),
                state_code=state_code,
                district=district[:120] if district else None,
                university_affiliation=affiliation[:300] if affiliation else None,
                raw_payload={
                    "official_code": official_code,
                    "source_code": source_code,
                    "source_date": source_date,
                    "subtype": subtype,
                    "university_affiliation": affiliation,
                    "university_aishe_code": row.get("university aishe code") or None,
                    "management": row.get("management") or row.get("manegement") or None,
                    "location": row.get("location") or None,
                    "year_of_establishment": row.get("year of establishment") or None,
                    "website": row.get("website") or None,
                    "state_raw": raw_state,
                    "district": district,
                },
            )
        )
    return parsed, rejected


async def run_import(
    *,
    file_path: Path,
    source_code: str,
    inst_type: str,
    source_date: str,
    dry_run: bool,
    review_out: Path | None,
) -> None:
    exists = await asyncio.to_thread(file_path.exists)
    if not exists:
        raise FileNotFoundError(f"Input file not found: {file_path}")

    file_bytes = await asyncio.to_thread(file_path.read_bytes)
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    raw_rows = await asyncio.to_thread(read_rows_from_file, file_path)
    parsed, rejected = parse_institution_rows(
        raw_rows,
        default_type=inst_type,
        source_code=source_code,
        source_date=source_date,
    )

    by_state = Counter(r.state_code for r in parsed)
    by_type = Counter(r.institution_type for r in parsed)
    print(f"=== INSTITUTION IMPORT ({'DRY RUN' if dry_run else 'WRITE'}) ===")
    print(f"File:          {file_path}")
    print(f"Source:        {source_code} | Type: {inst_type} | Source Date: {source_date}")
    print(f"Rows seen:     {len(raw_rows)}")
    print(f"Valid rows:    {len(parsed)}")
    print(f"Rejected rows: {len(rejected)}")
    print(f"By type:       {dict(by_type)}")
    print(f"Top states:    {by_state.most_common(10)}")
    if rejected[:10]:
        print(f"Sample rejects: {rejected[:10]}")
    if parsed[:5]:
        print("Sample valid rows:")
        for sample in parsed[:5]:
            print(
                f"  - [{sample.official_code}] {sample.name} "
                f"({sample.institution_type}, {sample.state_code}, dist={sample.district})"
            )

    settings = get_settings()
    engine = build_async_engine(settings)
    factory = build_session_factory(engine)
    now = datetime.now(UTC)
    source_dt = datetime.fromisoformat(source_date).replace(tzinfo=UTC)

    created = 0
    updated = 0
    flagged_dupes: list[dict[str, str]] = []

    try:
        async with factory() as db:
            # Load existing official codes and (normalised_name, state_code) map
            existing_src_rows = (
                await db.execute(
                    select(
                        InstitutionSourceRecord.source_record_id,
                        InstitutionSourceRecord.institution_id,
                    ).where(InstitutionSourceRecord.source_code == source_code)
                )
            ).all()
            code_to_inst_id: dict[str, Any] = {r[0]: r[1] for r in existing_src_rows}

            existing_inst_rows = (
                await db.execute(
                    select(
                        Institution.id,
                        Institution.normalised_name,
                        Institution.state_code,
                        Institution.canonical_name,
                    )
                )
            ).all()
            name_state_to_existing: dict[tuple[str, str], tuple[Any, str]] = {
                (r[1], r[2]): (r[0], r[3]) for r in existing_inst_rows
            }

            if dry_run:
                for item in parsed:
                    if item.official_code in code_to_inst_id:
                        updated += 1
                    else:
                        match = name_state_to_existing.get((item.normalised_name, item.state_code))
                        if match is not None:
                            flagged_dupes.append(
                                {
                                    "source_code": source_code,
                                    "official_code": item.official_code,
                                    "incoming_name": item.name,
                                    "state_code": item.state_code,
                                    "existing_institution_id": str(match[0]),
                                    "existing_name": match[1],
                                }
                            )
                        created += 1
                print(
                    f"DRY-RUN PLAN -> create={created}, update_by_code={updated}, "
                    f"flagged_possible_name_matches={len(flagged_dupes)}"
                )
            else:
                batch = InstitutionImportBatch(
                    source_code=source_code,
                    file_hash=file_hash,
                    status="RUNNING",
                    records_seen=len(raw_rows),
                )
                db.add(batch)
                await db.flush()

                for item in parsed:
                    existing_id = code_to_inst_id.get(item.official_code)
                    if existing_id is not None:
                        inst = await db.scalar(
                            select(Institution).where(Institution.id == existing_id)
                        )
                        if inst is not None:
                            inst.canonical_name = item.name
                            inst.normalised_name = item.normalised_name
                            inst.institution_type = item.institution_type
                            inst.state_code = item.state_code
                            if item.district:
                                inst.district = item.district
                            inst.last_verified_at = now
                        src_row = await db.scalar(
                            select(InstitutionSourceRecord).where(
                                InstitutionSourceRecord.source_code == source_code,
                                InstitutionSourceRecord.source_record_id == item.official_code,
                            )
                        )
                        if src_row is not None:
                            src_row.raw_name = item.name
                            src_row.raw_payload = item.raw_payload
                            src_row.source_updated_at = source_dt
                            src_row.import_batch_id = batch.id
                        updated += 1
                    else:
                        match = name_state_to_existing.get((item.normalised_name, item.state_code))
                        if match is not None:
                            flagged_dupes.append(
                                {
                                    "source_code": source_code,
                                    "official_code": item.official_code,
                                    "incoming_name": item.name,
                                    "state_code": item.state_code,
                                    "existing_institution_id": str(match[0]),
                                    "existing_name": match[1],
                                }
                            )
                        new_inst = Institution(
                            canonical_name=item.name,
                            normalised_name=item.normalised_name,
                            institution_type=item.institution_type,
                            state_code=item.state_code,
                            district=item.district,
                            status="ACTIVE",
                            last_verified_at=now,
                        )
                        db.add(new_inst)
                        await db.flush()
                        db.add(
                            InstitutionSourceRecord(
                                institution_id=new_inst.id,
                                source_code=source_code,
                                source_record_id=item.official_code,
                                raw_name=item.name,
                                raw_payload=item.raw_payload,
                                source_updated_at=source_dt,
                                import_batch_id=batch.id,
                            )
                        )
                        code_to_inst_id[item.official_code] = new_inst.id
                        created += 1

                batch.records_created = created
                batch.records_updated = updated
                batch.records_rejected = len(rejected)
                batch.status = "COMPLETED"
                batch.completed_at = datetime.now(UTC)
                await db.commit()
                print(
                    f"IMPORT COMPLETED -> created={created}, updated={updated}, "
                    f"rejected={len(rejected)}, flagged_possible_name_matches={len(flagged_dupes)}"
                )
    finally:
        await engine.dispose()

    if flagged_dupes and review_out is not None:
        review_out.parent.mkdir(parents=True, exist_ok=True)
        with review_out.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(flagged_dupes[0].keys()))
            writer.writeheader()
            writer.writerows(flagged_dupes)
        print(f"Flagged possible name matches saved to: {review_out}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Idempotent AISHE/UGC/AICTE institution importer.")
    parser.add_argument("--source", required=True, choices=("AISHE", "UGC", "AICTE", "DATAGOV"))
    parser.add_argument(
        "--type",
        required=True,
        dest="inst_type",
        choices=("UNIVERSITY", "COLLEGE", "STANDALONE"),
    )
    parser.add_argument("--source-date", required=True, help="Official 'as on' date (YYYY-MM-DD)")
    parser.add_argument("--file", required=True, help="Path to CSV or XLSX file")
    parser.add_argument("--dry-run", action="store_true", help="Validate without writing to DB")
    parser.add_argument(
        "--review-out",
        default="",
        help="Optional CSV path to write flagged possible name matches",
    )
    args = parser.parse_args()
    coro = run_import(
        file_path=Path(args.file),
        source_code=args.source,
        inst_type=args.inst_type,
        source_date=args.source_date,
        dry_run=args.dry_run,
        review_out=Path(args.review_out) if args.review_out else None,
    )
    if sys.platform == "win32":
        asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(coro)


if __name__ == "__main__":
    main()
