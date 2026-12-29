"""API, RBAC, State Machine, Security, and WebSocket tests for the AI Interview Module."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.db.session import get_db_session
from app.main import app
from app.modules.interviews import service
from fastapi.testclient import TestClient


def test_interview_routes_require_authentication() -> None:
    class DummySession:
        pass

    async def _fake_db() -> AsyncIterator[DummySession]:
        yield DummySession()

    app.dependency_overrides[get_db_session] = _fake_db
    try:
        client = TestClient(app)
        resp = client.get("/api/v1/interviews")
        assert resp.status_code == 401

        admin_resp = client.get("/api/v1/admin/interviews")
        assert admin_resp.status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_candidate_rbac_duplicate_active_and_resume_security() -> None:
    candidate_id = uuid4()
    candidate = AuthenticatedPrincipal(
        user_id=candidate_id,
        session_id=uuid4(),
        email="student@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    active_id = uuid4()
    created_iv = SimpleNamespace(
        id=active_id,
        user_id=candidate_id,
        discipline="IT / Computer Science",
        role_title="Backend Intern",
        language="en-IN",
        resume_filename=None,
        consent_accepted=False,
        status="CREATED",
        error_message=None,
        evaluation_version=1,
        created_at=datetime.now(UTC),
    )

    class FakeResult:
        def __init__(self, scalar_val: Any = None) -> None:
            self._scalar = scalar_val

        def scalar_one_or_none(self) -> Any:
            return self._scalar

    class FakeDB:
        def __init__(self, mode: str = "duplicate") -> None:
            self.mode = mode

        async def execute(self, _stmt: Any) -> FakeResult:
            if self.mode == "duplicate":
                return FakeResult(active_id)
            return FakeResult(created_iv)

    async def _fake_dup_db() -> AsyncIterator[FakeDB]:
        yield FakeDB("duplicate")

    app.dependency_overrides[get_current_principal] = lambda: candidate
    app.dependency_overrides[get_db_session] = _fake_dup_db
    try:
        client = TestClient(app)
        resp = client.get("/api/v1/admin/interviews")
        assert resp.status_code == 403

        client.cookies.set("__Host-assessment_csrf", "csrf-test-token")
        dup_create = client.post(
            "/api/v1/interviews",
            json={"discipline": "IT / Computer Science", "consent_accepted": False},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert dup_create.status_code == 409

        async def _fake_iv_db() -> AsyncIterator[FakeDB]:
            yield FakeDB("existing")

        app.dependency_overrides[get_db_session] = _fake_iv_db

        # Cannot start without consent
        no_consent_start = client.post(
            f"/api/v1/interviews/{active_id}/start",
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert no_consent_start.status_code == 400

        # Reject disallowed resume extension (.exe)
        bad_resume = client.post(
            f"/api/v1/interviews/{active_id}/resume",
            files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert bad_resume.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_staff_can_list_paginated_admin_interviews_and_guard_duplicate_publish() -> None:
    staff = AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="proctor@example.edu",
        roles=frozenset({"ADMIN"}),
        permissions=frozenset(),
    )

    iv_id = uuid4()
    row_iv = SimpleNamespace(
        id=iv_id,
        user_id=uuid4(),
        discipline="IT / Computer Science",
        role_title="Backend Intern",
        language="en-IN",
        status="PUBLISHED",
        ai_score=8.4,
        final_score=8.5,
        staff_decision="ACCEPTED",
        created_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
        published_at=datetime.now(UTC),
    )
    row_user = SimpleNamespace(email_normalized="aarav@college.edu")

    class FakeResult:
        def __init__(
            self,
            *,
            count: int | None = None,
            rows: list[Any] | None = None,
            scalar: Any = None,
        ) -> None:
            self._count = count
            self._rows = rows or []
            self._scalar = scalar

        def scalar_one(self) -> int | None:
            return self._count

        def scalar_one_or_none(self) -> Any:
            return self._scalar

        def all(self) -> list[Any]:
            return self._rows

    class FakeDB:
        def __init__(self) -> None:
            self.calls = 0

        async def execute(self, _stmt: Any) -> FakeResult:
            self.calls += 1
            if self.calls == 1:
                return FakeResult(count=1)
            return FakeResult(rows=[(row_iv, row_user, "Aarav Sharma")])

    async def _fake_db() -> AsyncIterator[FakeDB]:
        yield FakeDB()

    app.dependency_overrides[get_current_principal] = lambda: staff
    app.dependency_overrides[get_db_session] = _fake_db
    try:
        client = TestClient(app)
        resp = client.get("/api/v1/admin/interviews?limit=10&offset=0")
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 1
        assert len(body["items"]) == 1
        assert body["items"][0]["candidate_name"] == "Aarav Sharma"
        assert body["items"][0]["ai_score"] == 8.4

        # Duplicate publish returns 409
        class FakePubDB:
            async def execute(self, _stmt: Any) -> FakeResult:
                return FakeResult(scalar=row_iv)

        async def _fake_pub_db() -> AsyncIterator[FakePubDB]:
            yield FakePubDB()

        app.dependency_overrides[get_db_session] = _fake_pub_db
        client.cookies.set("__Host-assessment_csrf", "csrf-test-token")
        pub_resp = client.post(
            f"/api/v1/admin/interviews/{iv_id}/publish",
            json={"decision": "ACCEPTED", "final_score": 8.5},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert pub_resp.status_code == 409
    finally:
        app.dependency_overrides.clear()


def test_websocket_ticket_auth_and_binary_streaming() -> None:
    iv_id = uuid4()
    uid = uuid4()
    ticket = service.ws_ticket_manager.issue(uid, iv_id)

    client = TestClient(app)
    with client.websocket_connect(f"/api/v1/interviews/{iv_id}/ws?ticket={ticket}") as ws:
        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"

        ws.send_bytes(b"\x01\x02\x03\x04")
        ack = ws.receive_json()
        assert ack["type"] == "audio_ack"
        assert ack["bytes"] == 4


async def test_companion_pairing_expiry_replay_and_webrtc_ws_relay() -> None:
    from app.modules.interviews.providers import CompanionPairingManager, get_ice_servers

    mgr = CompanionPairingManager(ttl_seconds=60)
    uid = uuid4()
    iv_id = uuid4()
    token = await mgr.issue(uid, iv_id)

    # First claim succeeds
    claimed = await mgr.claim(token)
    assert claimed == (uid, iv_id)
    # Replay claim fails
    assert await mgr.claim(token) is None

    # Expired token fails
    exp_mgr = CompanionPairingManager(ttl_seconds=-1)
    exp_tok = await exp_mgr.issue(uid, iv_id)
    assert await exp_mgr.claim(exp_tok) is None

    assert len(get_ice_servers()) >= 1

    # WebRTC signalling WS relay between laptop and phone
    t_laptop = service.ws_ticket_manager.issue(uid, iv_id)
    t_phone = service.ws_ticket_manager.issue(uid, iv_id)
    client = TestClient(app)
    with (
        client.websocket_connect(
            f"/api/v1/interviews/{iv_id}/companion/ws?ticket={t_laptop}&role=laptop"
        ) as ws_l,
        client.websocket_connect(
            f"/api/v1/interviews/{iv_id}/companion/ws?ticket={t_phone}&role=phone"
        ) as ws_p,
    ):
        ready = ws_l.receive_json()
        assert ready["type"] == "peer_ready"
        ws_p.send_json({"type": "offer", "sdp": {"type": "offer", "sdp": "v=0"}})
        relayed = ws_l.receive_json()
        assert relayed["type"] == "offer"


async def test_companion_redis_atomic_getdel_fail_closed_and_turn_hmac(
    monkeypatch: Any,
) -> None:
    import asyncio

    from app.modules.interviews.providers import CompanionPairingManager, get_ice_servers

    class FakeAtomicRedis:
        def __init__(self) -> None:
            self.store: dict[str, str] = {}

        async def setex(self, key: str, _ttl: int, val: str) -> None:
            self.store[key] = val

        async def getdel(self, key: str) -> str | None:
            return self.store.pop(key, None)

    redis = FakeAtomicRedis()
    mgr = CompanionPairingManager(ttl_seconds=300)
    uid = uuid4()
    iv_id = uuid4()
    token = await mgr.issue(uid, iv_id, redis_client=redis)
    assert token is not None

    # 10 concurrent claims: strictly 1 succeeds, 9 return None
    results = await asyncio.gather(*[mgr.claim(token, redis_client=redis) for _ in range(10)])
    assert sum(1 for r in results if r == (uid, iv_id)) == 1
    assert sum(1 for r in results if r is None) == 9

    # Strict staging/production fails closed when Redis is None
    monkeypatch.setattr(mgr, "_is_strict_env", lambda: True)
    assert await mgr.issue(uid, iv_id, redis_client=None) is None
    assert await mgr.claim(token, redis_client=None) is None

    # Short-lived HMAC TURN credential generation
    monkeypatch.setenv("TURN_URL", "turn:turn.exavya.example.com:3478")
    monkeypatch.setenv("TURN_SECRET", "super-secret-turn-hmac-key")
    monkeypatch.setenv("TURN_TTL_SECONDS", "600")
    servers = get_ice_servers(uid)
    assert len(servers) == 2
    assert str(uid) in servers[1]["username"]
    assert len(servers[1]["credential"]) > 10

    # Static TURN credentials disabled in production when TURN_SECRET is unset
    monkeypatch.delenv("TURN_SECRET", raising=False)
    monkeypatch.setenv("TURN_USERNAME", "static-user")
    monkeypatch.setenv("TURN_CREDENTIAL", "static-pass")
    from app.modules.interviews import providers as iv_providers

    monkeypatch.setattr(
        iv_providers,
        "get_settings",
        lambda: type("S", (), {"app_env": "production"})(),
    )
    prod_servers = get_ice_servers(uid)
    assert len(prod_servers) == 1


def test_resume_docx_extraction_and_corrupted_pdf_failure() -> None:
    import io
    import zipfile

    candidate = AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="student@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    app.dependency_overrides[get_current_principal] = lambda: candidate
    try:
        client = TestClient(app)
        client.cookies.set("__Host-assessment_csrf", "csrf-test-token")

        # Valid DOCX ZIP with word/document.xml
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr(
                "word/document.xml",
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                "<w:body><w:p><w:r><w:t>B.Tech Computer Science. "
                "Skills: Python, NumPy, Pandas, Matplotlib, FastAPI, PostgreSQL. "
                "Project: AI Interview Assessment System.</w:t></w:r></w:p></w:body>"
                "</w:document>",
            )
        docx_resp = client.post(
            "/api/v1/interviews/analyze-resume",
            files={
                "file": (
                    "resume.docx",
                    buf.getvalue(),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert docx_resp.status_code == 200
        body = docx_resp.json()
        assert body["resume_status"] == "ANALYSED"
        assert "FastAPI" in body["resume_profile"]["skills"]
        assert "PostgreSQL" in body["resume_profile"]["skills"]
        projects = body["resume_profile"]["projects"]
        assert any("AI Interview Assessment System" in p for p in projects)

        # Corrupted PDF fails cleanly with HTTP 422 instead of returning binary garbage as Analysed
        bad_pdf_resp = client.post(
            "/api/v1/interviews/analyze-resume",
            files={"file": ("broken.pdf", b"%PDF-1.4\x00\xffcorrupt", "application/pdf")},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert bad_pdf_resp.status_code == 422
    finally:
        app.dependency_overrides.clear()


async def test_submit_answer_intent_classification_and_idempotency(
    monkeypatch: Any,
) -> None:
    from app.models.audit import AuditEvent
    from app.models.interview import InterviewAnswer, InterviewQuestion
    from app.modules.interviews.schemas import SubmitAnswerRequest

    candidate_id = uuid4()
    iv_id = uuid4()
    q1_id = uuid4()
    q2_id = uuid4()
    principal = AuthenticatedPrincipal(
        user_id=candidate_id,
        session_id=uuid4(),
        email="student@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    interview = SimpleNamespace(
        id=iv_id,
        user_id=candidate_id,
        discipline="IT and Computer Science",
        language="en-IN",
        resume_summary_encrypted=None,
        status="IN_PROGRESS",
    )
    q1 = SimpleNamespace(
        id=q1_id,
        interview_id=iv_id,
        sequence_number=1,
        difficulty_level="basic",
        question_text="Tell me about your AI Interview Assessment System project.",
        audio_key="q1-audio",
        created_at=datetime.now(UTC),
    )
    q2 = SimpleNamespace(
        id=q2_id,
        interview_id=iv_id,
        sequence_number=2,
        difficulty_level="basic",
        question_text="How did you structure FastAPI routes?",
        audio_key="q2-audio",
        created_at=datetime.now(UTC),
    )

    class FakeTTS:
        async def synthesize(self, _text: str, language: str = "en-IN") -> tuple[str, bytes]:
            return f"tts-{language}", b"audio"

    monkeypatch.setattr(service, "tts_adapter", FakeTTS())

    class FakeScalarResult:
        def __init__(self, scalar: Any = None, all_rows: list[Any] | None = None) -> None:
            self._scalar = scalar
            self._all = all_rows or []

        def scalar_one_or_none(self) -> Any:
            return self._scalar

        def scalars(self) -> FakeScalarResult:
            return self

        def all(self) -> list[Any]:
            return self._all

    class FakeDB:
        def __init__(self) -> None:
            self.added: list[Any] = []
            self.has_answer = False
            self.has_q2 = False
            self.exec_calls = 0

        def add(self, obj: Any) -> None:
            self.added.append(obj)
            if isinstance(obj, InterviewAnswer):
                self.has_answer = True
            if isinstance(obj, InterviewQuestion):
                obj.id = q2_id
                obj.created_at = datetime.now(UTC)
                self.has_q2 = True

        async def flush(self) -> None:
            return None

        async def commit(self) -> None:
            return None

        async def refresh(self, _obj: Any) -> None:
            return None

        async def execute(self, stmt: Any) -> FakeScalarResult:
            self.exec_calls += 1
            sql = str(stmt)
            if "FROM app.interviews" in sql:
                return FakeScalarResult(interview)
            if "FROM app.interview_questions" in sql and "sequence_number =" in sql:
                return FakeScalarResult(q2 if self.has_q2 else None)
            if "FROM app.interview_questions" in sql and "ORDER BY" in sql:
                return FakeScalarResult(all_rows=[q1])
            if "FROM app.interview_questions" in sql:
                return FakeScalarResult(q1)
            if "FROM app.interview_answers" in sql and "IN (" in sql:
                ans = SimpleNamespace(
                    question_id=q1_id,
                    transcript_encrypted=service.encrypt_text("I built the FastAPI backend."),
                    duration_sec=5.0,
                )
                return FakeScalarResult(all_rows=[ans] if self.has_answer else [])
            if "FROM app.interview_answers" in sql:
                existing = SimpleNamespace(question_id=q1_id) if self.has_answer else None
                return FakeScalarResult(existing)
            return FakeScalarResult(None)

    db = FakeDB()

    # 1. "Can you hear me?" -> AUDIO_CHECK, question not consumed, no answer stored
    res_audio = await service.submit_answer(
        db,  # type: ignore[arg-type]
        principal,
        iv_id,
        SubmitAnswerRequest(question_id=q1_id, transcript="Can you hear me?", duration_sec=2.0),
    )
    assert res_audio.response_intent == "AUDIO_CHECK"
    assert res_audio.consumed_question is False
    assert res_audio.next_question is None
    assert "hear you clearly" in (res_audio.assistant_message or "").lower()
    assert not any(isinstance(x, InterviewAnswer) for x in db.added)
    assert any(isinstance(x, AuditEvent) for x in db.added)

    # 2. "Repeat the question." -> REPEAT_QUESTION, question not consumed
    res_repeat = await service.submit_answer(
        db,  # type: ignore[arg-type]
        principal,
        iv_id,
        SubmitAnswerRequest(question_id=q1_id, transcript="Repeat the question.", duration_sec=2.0),
    )
    assert res_repeat.response_intent == "REPEAT_QUESTION"
    assert res_repeat.consumed_question is False
    assert q1.question_text in (res_repeat.assistant_message or "")

    # 3. Normal answer -> INTERVIEW_ANSWER, stored once, advances to Q2
    res_ok = await service.submit_answer(
        db,  # type: ignore[arg-type]
        principal,
        iv_id,
        SubmitAnswerRequest(
            question_id=q1_id,
            transcript="I built the FastAPI backend and PostgreSQL schema.",
            duration_sec=8.0,
        ),
    )
    assert res_ok.response_intent == "INTERVIEW_ANSWER"
    assert res_ok.consumed_question is True
    assert res_ok.next_question is not None
    assert res_ok.next_question.sequence_number == 2
    assert sum(1 for x in db.added if isinstance(x, InterviewAnswer)) == 1
    assert sum(1 for x in db.added if isinstance(x, InterviewQuestion)) == 1

    # 4. Duplicate retry -> idempotent, no duplicate answer or question created
    res_dup = await service.submit_answer(
        db,  # type: ignore[arg-type]
        principal,
        iv_id,
        SubmitAnswerRequest(
            question_id=q1_id,
            transcript="I built the FastAPI backend and PostgreSQL schema.",
            duration_sec=8.0,
        ),
    )
    assert res_dup.consumed_question is True
    assert res_dup.next_question is not None
    assert res_dup.next_question.id == q2_id
    assert sum(1 for x in db.added if isinstance(x, InterviewAnswer)) == 1
    assert sum(1 for x in db.added if isinstance(x, InterviewQuestion)) == 1


def _build_text_pdf(text: str) -> bytes:
    """Build a valid single-page text-based PDF in memory without external PDF writers."""
    import io

    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = writer._add_object(font)
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
    )
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1"))
    page[NameObject("/Contents")] = writer._add_object(stream)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def test_real_text_pdf_and_scanned_image_only_pdf() -> None:
    import io

    from pypdf import PdfWriter

    candidate = AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="student@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    app.dependency_overrides[get_current_principal] = lambda: candidate
    try:
        client = TestClient(app)
        client.cookies.set("__Host-assessment_csrf", "csrf-test-token")

        # 1. Real text-based PDF
        pdf_bytes = _build_text_pdf(
            "B.Tech Computer Science. Skills: Python, NumPy, Pandas, Matplotlib, "
            "FastAPI, PostgreSQL. Project: AI Interview Assessment System."
        )
        ok_resp = client.post(
            "/api/v1/interviews/analyze-resume",
            files={"file": ("resume.pdf", pdf_bytes, "application/pdf")},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert ok_resp.status_code == 200
        data = ok_resp.json()
        assert data["resume_status"] == "ANALYSED"
        assert "Python" in data["resume_profile"]["skills"]
        assert "FastAPI" in data["resume_profile"]["skills"]

        # 2. Scanned/image-only PDF (valid PDF structure, 0 extractable text)
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        scanned_buf = io.BytesIO()
        writer.write(scanned_buf)
        scanned_resp = client.post(
            "/api/v1/interviews/analyze-resume",
            files={"file": ("scanned.pdf", scanned_buf.getvalue(), "application/pdf")},
            headers={"X-CSRF-Token": "csrf-test-token"},
        )
        assert scanned_resp.status_code == 422
        assert "ocr" in scanned_resp.text.lower() or "scanned" in scanned_resp.text.lower()
    finally:
        app.dependency_overrides.clear()
