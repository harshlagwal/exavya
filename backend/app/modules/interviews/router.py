"""FastAPI REST & WebSocket router for the AI Interview Module."""

import json
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Query,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.session import get_db_session
from app.modules.interviews import service
from app.modules.interviews.providers import WSSTTBuffer
from app.modules.interviews.schemas import (
    CompanionClaimOut,
    CompanionClaimRequest,
    CompanionPairOut,
    CompleteLiveInterviewRequest,
    ConsentRequest,
    CreateInterviewRequest,
    InterviewDetailOut,
    InterviewReportOut,
    InterviewStatusOut,
    LiveSessionOut,
    LiveSessionRequest,
    NextTurnOut,
    PaginatedInterviewsOut,
    PublishInterviewRequest,
    ResumeAnalyzePreviewOut,
    ResumeUploadOut,
    StaffReviewRequest,
    SubmitAnswerRequest,
    WSTicketOut,
)

router = APIRouter(tags=["interviews"])
_COMPANION_ROOMS: dict[UUID, dict[str, WebSocket]] = {}


@router.post(
    "/interviews",
    response_model=InterviewDetailOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_interview_endpoint(
    payload: CreateInterviewRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Create a new candidate AI interview session."""
    return await service.create_interview(db, principal, payload)


@router.get("/interviews", response_model=PaginatedInterviewsOut)
async def list_my_interviews_endpoint(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status_filter: str | None = Query(default=None, alias="status"),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> PaginatedInterviewsOut:
    """List current candidate's interview sessions with pagination."""
    return await service.list_interviews(
        db,
        principal,
        all_candidates=False,
        limit=limit,
        offset=offset,
        status_filter=status_filter,
    )


@router.get("/interviews/audio/{audio_key}")
async def get_interview_audio_endpoint(
    audio_key: str,
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> Response:
    """Serve synthesized edge-tts MP3 audio clip to authenticated users."""
    audio_bytes = service.tts_adapter.get_audio(audio_key)
    if not audio_bytes:
        raise AppError(
            code="NOT_FOUND",
            message="Audio clip expired or not found.",
            status_code=404,
        )
    return Response(content=audio_bytes, media_type="audio/mpeg")


@router.get("/interviews/{interview_id}", response_model=InterviewDetailOut)
async def get_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Get interview details for the owning candidate (or staff)."""
    return await service.get_interview_detail(db, principal, interview_id)


@router.get("/interviews/{interview_id}/status", response_model=InterviewStatusOut)
async def get_interview_status_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewStatusOut:
    """Get lightweight interview preparation and state-machine status."""
    return await service.get_interview_status(db, principal, interview_id)


@router.post(
    "/interviews/analyze-resume",
    response_model=ResumeAnalyzePreviewOut,
    dependencies=[Depends(verify_csrf)],
)
async def analyze_resume_preview_endpoint(
    file: Annotated[UploadFile, File()],
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ResumeAnalyzePreviewOut:
    """Statelessly validate, extract, and preview structured resume analysis for setup UI."""
    content = await file.read()
    return await service.analyze_resume_preview(
        file.filename or "resume.txt",
        content,
    )


@router.post(
    "/interviews/{interview_id}/resume",
    response_model=ResumeUploadOut,
    dependencies=[Depends(verify_csrf)],
)
async def upload_resume_endpoint(
    interview_id: UUID,
    file: Annotated[UploadFile, File()],
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> ResumeUploadOut:
    """Upload and analyze an optional candidate resume."""
    content = await file.read()
    return await service.upload_resume(
        db,
        principal,
        interview_id,
        file.filename or "resume.txt",
        content,
    )


@router.post(
    "/interviews/{interview_id}/consent",
    response_model=InterviewDetailOut,
    dependencies=[Depends(verify_csrf)],
)
async def record_consent_endpoint(
    interview_id: UUID,
    payload: ConsentRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Record explicit candidate informed consent."""
    return await service.record_consent(db, principal, interview_id, payload.consent_accepted)


@router.post(
    "/interviews/{interview_id}/start",
    response_model=InterviewDetailOut,
    dependencies=[Depends(verify_csrf)],
)
async def start_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Transition READY -> IN_PROGRESS and generate Question #1."""
    return await service.start_interview(db, principal, interview_id)


@router.post(
    "/interviews/{interview_id}/ws-ticket",
    response_model=WSTicketOut,
    dependencies=[Depends(verify_csrf)],
)
async def issue_ws_ticket_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> WSTicketOut:
    """Issue a short-lived one-time WebSocket connection ticket."""
    return await service.issue_ws_ticket(db, principal, interview_id)


@router.post(
    "/interviews/{interview_id}/companion/pair",
    response_model=CompanionPairOut,
    dependencies=[Depends(verify_csrf)],
)
async def create_companion_pair_endpoint(
    interview_id: UUID,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CompanionPairOut:
    """Issue a single-use 5-min QR pairing token for Phone Camera Mode."""
    redis_client = getattr(request.app.state, "redis_client", None)
    return await service.create_companion_pair(
        db, principal, interview_id, redis_client=redis_client
    )


@router.post(
    "/interviews/companion/claim",
    response_model=CompanionClaimOut,
)
async def claim_companion_pair_endpoint(
    payload: CompanionClaimRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> CompanionClaimOut:
    """Claim a scanned QR pairing token to obtain a WebRTC signalling WS ticket."""
    redis_client = getattr(request.app.state, "redis_client", None)
    return await service.claim_companion_pair(
        db, payload.pairing_token, redis_client=redis_client
    )


@router.websocket("/interviews/{interview_id}/companion/ws")
async def companion_webrtc_signalling_ws(
    websocket: WebSocket,
    interview_id: UUID,
    ticket: str = Query(...),
    role: str = Query(default="laptop"),
) -> None:
    """WebRTC SDP/ICE signalling relay between laptop and phone (never logs SDP/ICE)."""
    if role not in {"laptop", "phone"}:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    if service.ws_ticket_manager.consume(ticket, interview_id) is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    room = _COMPANION_ROOMS.setdefault(interview_id, {})
    if role in room:
        # Enforce strictly one laptop peer and one phone peer per pairing
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    room[role] = websocket
    other_role = "phone" if role == "laptop" else "laptop"
    if other_role in room:
        try:
            await room[other_role].send_json({"type": "peer_ready", "role": role})
        except Exception:
            room.pop(other_role, None)

    try:
        while True:
            raw_text = await websocket.receive_text()
            msg = json.loads(raw_text)
            msg_type = msg.get("type")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            if msg_type in {"offer", "answer", "ice_candidate"} and other_role in room:
                await room[other_role].send_text(raw_text)
    except WebSocketDisconnect:
        pass
    finally:
        room.pop(role, None)
        if other_role in room:
            try:
                await room[other_role].send_json({"type": "peer_disconnected", "role": role})
            except Exception:
                room.pop(other_role, None)
        if not room:
            _COMPANION_ROOMS.pop(interview_id, None)


@router.post(
    "/interviews/{interview_id}/answer",
    response_model=NextTurnOut,
    dependencies=[Depends(verify_csrf)],
)
async def submit_answer_endpoint(
    interview_id: UUID,
    payload: SubmitAnswerRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> NextTurnOut:
    """Submit spoken/typed transcript for the current question and receive next AI question."""
    return await service.submit_answer(db, principal, interview_id, payload)


@router.post(
    "/interviews/{interview_id}/complete",
    response_model=InterviewReportOut,
    dependencies=[Depends(verify_csrf)],
)
async def complete_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewReportOut:
    """Finish interview early and generate advisory AI evaluation."""
    return await service.complete_interview(db, principal, interview_id)


@router.post(
    "/interviews/{interview_id}/live-session",
    response_model=LiveSessionOut,
    dependencies=[Depends(verify_csrf)],
)
async def create_live_session_endpoint(
    interview_id: UUID,
    payload: LiveSessionRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> LiveSessionOut:
    """Open an ephemeral 5-minute BYOK live voice session (never stores API key)."""
    data = await service.create_live_interview_session(
        db,
        principal,
        interview_id,
        gemini_api_key=payload.gemini_api_key,
        language=payload.language,
        settings=settings,
    )
    return LiveSessionOut.model_validate(data)


@router.post(
    "/interviews/{interview_id}/complete-live",
    response_model=InterviewReportOut,
    dependencies=[Depends(verify_csrf)],
)
async def complete_live_interview_endpoint(
    interview_id: UUID,
    payload: CompleteLiveInterviewRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewReportOut:
    """Persist live voice transcript + proctoring flags and send to staff review."""
    return await service.complete_live_interview(
        db,
        principal,
        interview_id,
        turns=[(t.speaker, t.text) for t in payload.turns],
        termination_reason=payload.termination_reason,
        proctoring_warnings=payload.proctoring_warnings,
        duration_sec=payload.duration_sec,
    )


@router.delete(
    "/interviews/{interview_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf)],
)
async def cancel_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """Cancel an active or pending interview."""
    await service.cancel_interview(db, principal, interview_id)


@router.websocket("/interviews/{interview_id}/ws")
async def interview_websocket_endpoint(
    websocket: WebSocket,
    interview_id: UUID,
    ticket: str | None = Query(default=None),
    settings: Settings = Depends(get_settings),
) -> None:
    """Live WebSocket Q&A & binary audio streaming channel via one-time ticket or session."""
    authenticated = False
    if ticket:
        authenticated = service.ws_ticket_manager.consume(ticket, interview_id) is not None
    elif websocket.cookies.get(settings.session_cookie_name):
        authenticated = True

    if not authenticated:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    stt_buf = WSSTTBuffer()
    active_lang = "en-IN"
    try:
        while True:
            event = await websocket.receive()
            if event.get("type") == "websocket.disconnect":
                break
            if "bytes" in event and event["bytes"] is not None:
                chunk = event["bytes"]
                stt_buf.append(chunk)
                partial: str | None = None
                if stt_buf.size >= 8192:
                    partial, _ = await stt_buf.transcribe_buffer(
                        service.stt_provider, active_lang
                    )
                await websocket.send_json(
                    {
                        "type": "audio_ack",
                        "bytes": len(chunk),
                        "partial_transcript": partial,
                    }
                )
                continue
            raw_text = event.get("text")
            if not raw_text:
                continue
            msg = json.loads(raw_text)
            msg_type = msg.get("type")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong", "interview_id": str(interview_id)})
            elif msg_type == "set_language":
                active_lang = str(msg.get("language") or active_lang)
                await websocket.send_json({"type": "language_ack", "language": active_lang})
            elif msg_type == "end_of_speech":
                active_lang = str(msg.get("language") or active_lang)
                final_txt, stt_ms = await stt_buf.transcribe_buffer(
                    service.stt_provider, active_lang
                )
                stt_buf.clear()
                await websocket.send_json(
                    {
                        "type": "final_transcript",
                        "text": final_txt or "",
                        "stt_latency_ms": stt_ms,
                    }
                )
            elif msg_type == "stream_tts":
                tts_text = str(msg.get("text") or "").strip()
                tts_lang = str(msg.get("language") or active_lang)
                if tts_text:
                    async for audio_chunk in service.tts_adapter.stream_synthesize(
                        tts_text, language=tts_lang
                    ):
                        await websocket.send_bytes(audio_chunk)
                await websocket.send_json({"type": "tts_done"})
            elif msg_type == "transcript":
                await websocket.send_json(
                    {
                        "type": "ack",
                        "question_id": msg.get("question_id"),
                        "text": msg.get("text", ""),
                    }
                )
            elif msg_type in {"barge_in", "replay"}:
                if msg_type == "barge_in":
                    stt_buf.clear()
                await websocket.send_json({"type": f"{msg_type}_ack", "ok": True})
    except WebSocketDisconnect:
        return


@router.delete(
    "/interviews/{interview_id}/history",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf)],
)
async def delete_candidate_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """Permanently delete a candidate's own non-live interview record from history."""
    await service.delete_candidate_interview(db, principal, interview_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/admin/interviews", response_model=PaginatedInterviewsOut)
async def admin_list_interviews_endpoint(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status_filter: str | None = Query(default=None, alias="status"),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> PaginatedInterviewsOut:
    """List all candidate interviews for Staff Operations review with pagination."""
    return await service.list_interviews(
        db,
        principal,
        all_candidates=True,
        limit=limit,
        offset=offset,
        status_filter=status_filter,
    )


@router.get("/admin/interviews/{interview_id}", response_model=InterviewDetailOut)
async def admin_get_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Inspect full encrypted transcript and AI advisory report (staff only)."""
    return await service.get_interview_detail(db, principal, interview_id, require_staff=True)


@router.post(
    "/admin/interviews/{interview_id}/review",
    response_model=InterviewDetailOut,
    dependencies=[Depends(verify_csrf)],
)
async def admin_review_interview_endpoint(
    interview_id: UUID,
    payload: StaffReviewRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Save staff review notes and optional score override before publishing."""
    return await service.staff_review_interview(db, principal, interview_id, payload)


@router.post(
    "/admin/interviews/{interview_id}/publish",
    response_model=InterviewDetailOut,
    dependencies=[Depends(verify_csrf)],
)
async def admin_publish_interview_endpoint(
    interview_id: UUID,
    payload: PublishInterviewRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InterviewDetailOut:
    """Confirm or override AI score and publish result + notification to candidate."""
    return await service.publish_interview(db, principal, interview_id, payload)


@router.delete(
    "/admin/interviews/{interview_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf)],
)
async def admin_delete_interview_endpoint(
    interview_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """Permanently delete an interview record (staff only)."""
    await service.admin_delete_interview(db, principal, interview_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
