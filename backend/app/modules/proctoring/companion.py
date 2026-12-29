"""Phone companion pairing endpoints for camera & microphone streaming via QR code."""

import contextlib
import secrets
import socket
import time
from typing import Any

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from pydantic import BaseModel, Field, field_validator

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.rate_limit import rate_limit

companion_router = APIRouter(prefix="/proctoring/companion", tags=["proctoring-companion"])

# Ephemeral pairing store keyed by pairing_code (TTL 60 minutes, bounded max size)
_PAIRINGS: dict[str, dict[str, Any]] = {}
_TTL_SECONDS = 3600
_MAX_PAIRINGS = 5000
_ALLOWED_IMAGE_PREFIXES = (
    "data:image/jpeg;base64,",
    "data:image/png;base64,",
    "data:image/webp;base64,",
)


def _prune_expired() -> None:
    now = time.time()
    expired = [k for k, v in _PAIRINGS.items() if now - v["created_at"] > _TTL_SECONDS]
    for k in expired:
        _PAIRINGS.pop(k, None)


class CompanionCreateResponse(BaseModel):
    pairing_code: str
    expires_in_seconds: int


class CompanionHeartbeatRequest(BaseModel):
    camera_ready: bool = False
    mic_ready: bool = False
    snapshot_data_url: str | None = Field(default=None, max_length=350_000)

    @field_validator("snapshot_data_url")
    @classmethod
    def validate_snapshot_image(cls, value: str | None) -> str | None:
        """Allow only raster image base64 data URLs; reject HTML, SVG, or script payloads."""
        if value is None:
            return None
        if not value.startswith(_ALLOWED_IMAGE_PREFIXES):
            raise ValueError("Snapshot must be a JPEG, PNG, or WebP base64 data URL.")
        return value


class CompanionStatusResponse(BaseModel):
    connected: bool
    camera_ready: bool
    mic_ready: bool
    snapshot_data_url: str | None = None
    updated_at: float | None = None


class CompanionNetworkInfoResponse(BaseModel):
    lan_ip: str


def _detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return str(s.getsockname()[0])
    except OSError:
        try:
            return socket.gethostbyname(socket.gethostname())
        except OSError:
            return "127.0.0.1"


@companion_router.get("/network-info", response_model=CompanionNetworkInfoResponse)
async def get_companion_network_info(
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> CompanionNetworkInfoResponse:
    """Return the host machine's active LAN IPv4 address for Wi-Fi QR pairing."""
    return CompanionNetworkInfoResponse(lan_ip=_detect_lan_ip())


@companion_router.post(
    "/create",
    response_model=CompanionCreateResponse,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="companion_create", max_requests=10, window_seconds=60)),
    ],
)
async def create_companion_pairing(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> CompanionCreateResponse:
    """Generate a short-lived QR pairing code for phone camera/mic companion."""
    _prune_expired()
    if len(_PAIRINGS) >= _MAX_PAIRINGS:
        oldest_key = next(iter(_PAIRINGS))
        _PAIRINGS.pop(oldest_key, None)
    code = secrets.token_urlsafe(16)
    _PAIRINGS[code] = {
        "user_id": str(principal.user_id),
        "created_at": time.time(),
        "updated_at": None,
        "connected": False,
        "camera_ready": False,
        "mic_ready": False,
        "snapshot_data_url": None,
        "ended": False,
    }
    return CompanionCreateResponse(pairing_code=code, expires_in_seconds=_TTL_SECONDS)


@companion_router.post(
    "/{pairing_code}/heartbeat",
    dependencies=[
        Depends(rate_limit(scope="companion_heartbeat", max_requests=30, window_seconds=60))
    ],
)
async def companion_heartbeat(
    pairing_code: str,
    payload: CompanionHeartbeatRequest,
) -> dict[str, bool]:
    """Receive live camera/mic readiness & snapshot from the paired phone browser."""
    _prune_expired()
    entry = _PAIRINGS.get(pairing_code)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Companion pairing code is invalid or expired.",
        )
    entry["connected"] = True
    entry["camera_ready"] = payload.camera_ready
    entry["mic_ready"] = payload.mic_ready
    if payload.snapshot_data_url:
        entry["snapshot_data_url"] = payload.snapshot_data_url
    entry["updated_at"] = time.time()
    return {"ok": True, "ended": bool(entry.get("ended", False))}


@companion_router.post("/disconnect-active", dependencies=[Depends(verify_csrf)])
async def disconnect_active_companions(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, int]:
    """Mark any active phone companion pairings for the user as ended upon exam submission."""
    uid = str(principal.user_id)
    count = 0
    for entry in _PAIRINGS.values():
        if entry["user_id"] == uid and not entry.get("ended", False):
            entry["ended"] = True
            entry["connected"] = False
            entry["camera_ready"] = False
            entry["mic_ready"] = False
            entry["snapshot_data_url"] = None
            count += 1
    return {"disconnected": count}


@companion_router.get("/{pairing_code}/status", response_model=CompanionStatusResponse)
async def get_companion_status(
    pairing_code: str,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> CompanionStatusResponse:
    """Poll companion connection and hardware readiness from the candidate's exam laptop."""
    _prune_expired()
    entry = _PAIRINGS.get(pairing_code)
    if entry is None or entry["user_id"] != str(principal.user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Companion pairing code not found.",
        )
    is_recent = entry["updated_at"] is not None and (time.time() - entry["updated_at"] < 20)
    return CompanionStatusResponse(
        connected=bool(entry["connected"] and is_recent),
        camera_ready=bool(entry["camera_ready"] and is_recent),
        mic_ready=bool(entry["mic_ready"] and is_recent),
        snapshot_data_url=entry["snapshot_data_url"] if is_recent else None,
        updated_at=entry["updated_at"],
    )


@companion_router.websocket("/ws/{pairing_code}")
async def companion_webrtc_signalling(
    websocket: WebSocket,
    pairing_code: str,
    role: str = Query(default="laptop"),
) -> None:
    """Lightweight WebRTC signalling relay between laptop and paired phone companion."""
    if role not in ("laptop", "phone"):
        await websocket.close(code=1008)
        return

    _prune_expired()
    entry = _PAIRINGS.get(pairing_code)
    if entry is None or entry.get("ended"):
        await websocket.close(code=1008)
        return

    await websocket.accept()
    ws_key = f"ws_{role}"
    peer_key = "ws_phone" if role == "laptop" else "ws_laptop"
    entry[ws_key] = websocket
    if role == "phone":
        entry["connected"] = True
        entry["camera_ready"] = True
        entry["updated_at"] = time.time()

    try:
        peer: WebSocket | None = entry.get(peer_key)
        if peer is not None:
            with contextlib.suppress(Exception):
                await peer.send_json({"type": "peer_joined", "role": role})

        while True:
            data = await websocket.receive_json()
            entry["updated_at"] = time.time()
            target: WebSocket | None = entry.get(peer_key)
            if target is not None:
                with contextlib.suppress(Exception):
                    await target.send_json(data)
    except WebSocketDisconnect:
        pass
    finally:
        if entry.get(ws_key) is websocket:
            entry[ws_key] = None
