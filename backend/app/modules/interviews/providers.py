"""Live AI providers (NVIDIA NIM LLM, Faster-Whisper STT + FFmpeg VAD) & WS tickets."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import shutil
import subprocess
import time
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Protocol
from uuid import UUID

import httpx
import numpy as np

from app.core.config import get_settings

logger = logging.getLogger(__name__)

DEFAULT_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1"
DEFAULT_NIM_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b"


class STTProvider(Protocol):
    """Speech-to-Text provider interface for binary audio chunks."""

    async def transcribe_chunk(self, audio_bytes: bytes, language: str) -> str | None:
        """Transcribe an audio chunk; return None if chunk is silence or unsupported."""
        ...


class TTSProvider(Protocol):
    """Text-to-Speech provider interface."""

    async def synthesize(self, text: str, language: str = "en-IN") -> tuple[str | None, bytes]:
        """Synthesize text into audio bytes and return (audio_key, bytes)."""
        ...


class LLMProvider(Protocol):
    """Language Model provider interface for interview questioning & scoring."""

    async def complete(self, system_prompt: str, user_prompt: str) -> str | None:
        """Generate completion text; return None if provider is unavailable."""
        ...


def _find_ffmpeg() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    win_local = Path.home() / ".local" / "bin" / "ffmpeg.EXE"
    if win_local.exists():
        return str(win_local)
    return None


def decode_audio_to_pcm16(audio_bytes: bytes) -> bytes:
    """Decode WebM/Opus/WAV/MP3 bytes to 16 kHz mono 16-bit signed PCM using FFmpeg."""
    if not audio_bytes or len(audio_bytes) < 64:
        return b""
    ffmpeg_bin = _find_ffmpeg()
    if not ffmpeg_bin:
        return b""
    proc = subprocess.run(  # noqa: S603
        [
            ffmpeg_bin,
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            "pipe:0",
            "-f",
            "s16le",
            "-acodec",
            "pcm_s16le",
            "-ac",
            "1",
            "-ar",
            "16000",
            "pipe:1",
        ],
        input=audio_bytes,
        capture_output=True,
        timeout=10,
        check=False,
    )
    if proc.returncode != 0:
        return b""
    return proc.stdout


def compute_rms_energy(pcm16_bytes: bytes) -> float:
    """Compute normalized RMS energy [0.0, 1.0] for Voice Activity Detection (VAD)."""
    if len(pcm16_bytes) < 2:
        return 0.0
    samples = np.frombuffer(pcm16_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    if samples.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(samples * samples)))


class FasterWhisperSTTProvider:
    """CPU Faster-Whisper (int8) STT with FFmpeg decoding and RMS energy VAD."""

    def __init__(self, model_size: str | None = None) -> None:
        self._model_size = model_size or os.getenv("FASTER_WHISPER_MODEL", "base")
        self._model: Any = None

    def _get_model(self) -> Any:
        if self._model is None:
            from faster_whisper import WhisperModel  # type: ignore[import-untyped]

            self._model = WhisperModel(self._model_size, device="cpu", compute_type="int8")
        return self._model

    def _transcribe_sync(self, pcm16_bytes: bytes, language: str) -> str | None:
        if len(pcm16_bytes) < 3200:  # < 100ms at 16kHz
            return None
        audio_f32 = np.frombuffer(pcm16_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        # Force "hi" or "en" (never None) so Whisper does not misclassify Hinglish as Urdu
        lang_hint = "hi" if language.startswith("hi") else "en"
        init_prompt = (
            "यह एक हिंदी देवनागरी तकनीकी साक्षात्कार है। केवल देवनागरी लिपि में लिखें।"
            if language.startswith("hi")
            else (
                "Technical interview in Indian English and Romanized Hinglish: "
                "maine FastAPI, PostgreSQL, React, Python, NumPy aur Docker use kiya hai."
            )
        )
        model = self._get_model()
        segments, _info = model.transcribe(
            audio_f32,
            language=lang_hint,
            initial_prompt=init_prompt,
            beam_size=1,
            vad_filter=True,
        )
        text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
        return text or None

    async def transcribe_pcm16(
        self,
        pcm16_bytes: bytes,
        language: str = "en-IN",
    ) -> tuple[str | None, float]:
        """Transcribe validated 16 kHz mono PCM16 bytes and return (text, latency_ms)."""
        t0 = time.perf_counter()
        if compute_rms_energy(pcm16_bytes) < 0.006:
            return None, 0.0
        text = await asyncio.to_thread(self._transcribe_sync, pcm16_bytes, language)
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        return text, latency_ms

    async def transcribe_chunk(self, audio_bytes: bytes, language: str) -> str | None:
        """Decode WebM/Opus/WAV chunk via FFmpeg, run VAD, and transcribe."""
        pcm16 = await asyncio.to_thread(decode_audio_to_pcm16, audio_bytes)
        if not pcm16:
            return None
        text, _ = await self.transcribe_pcm16(pcm16, language)
        return text


class LocalBinarySTTProvider(FasterWhisperSTTProvider):
    """Backward-compatible alias for server-side binary audio STT."""


class WSSTTBuffer:
    """Per-connection rolling WebSocket audio buffer with energy VAD."""

    def __init__(self, max_bytes: int = 2 * 1024 * 1024) -> None:
        self._buf = bytearray()
        self._max_bytes = max_bytes

    def append(self, chunk: bytes) -> None:
        if len(self._buf) + len(chunk) > self._max_bytes:
            self._buf.clear()
        self._buf.extend(chunk)

    def clear(self) -> None:
        self._buf.clear()

    @property
    def size(self) -> int:
        return len(self._buf)

    async def transcribe_buffer(
        self,
        stt: FasterWhisperSTTProvider,
        language: str,
    ) -> tuple[str | None, float]:
        if not self._buf:
            return None, 0.0
        snapshot = bytes(self._buf)
        pcm16 = await asyncio.to_thread(decode_audio_to_pcm16, snapshot)
        if not pcm16:
            return None, 0.0
        return await stt.transcribe_pcm16(pcm16, language)


def _load_env_var(name: str, default: str = "") -> str:
    val = os.getenv(name, "").strip()
    if val:
        return val
    env_p = Path(".env")
    if env_p.exists():
        for line in env_p.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if s.startswith(f"{name}="):
                return s.split("=", 1)[1].strip().strip('"').strip("'")
    return default


def _parse_retry_after(raw: str | None, default_sec: float = 1.0) -> float:
    if not raw:
        return default_sec
    try:
        return max(0.2, min(5.0, float(raw.strip())))
    except ValueError:
        return default_sec


class NvidiaNIMLLMProvider:
    """NVIDIA NIM Chat Completions provider with concurrency control, Retry-After & metrics."""

    def __init__(self, max_concurrency: int | None = None) -> None:
        self._base_url = _load_env_var("NVIDIA_NIM_BASE_URL", DEFAULT_NIM_BASE_URL).rstrip("/")
        self._model = _load_env_var("NVIDIA_NIM_MODEL", DEFAULT_NIM_MODEL)
        limit = max_concurrency or int(_load_env_var("NVIDIA_MAX_CONCURRENCY", "4") or "4")
        self._sem = asyncio.Semaphore(max(1, limit))
        self._metrics: dict[str, float] = {
            "requests": 0,
            "success": 0,
            "retries": 0,
            "http_429": 0,
            "http_5xx": 0,
            "timeouts": 0,
            "total_queue_wait_ms": 0.0,
            "prompt_tokens": 0,
            "completion_tokens": 0,
        }

    def _api_key(self) -> str:
        return _load_env_var("NVIDIA_API_KEY", "")

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key())

    def get_metrics(self) -> dict[str, Any]:
        reqs = int(self._metrics["requests"])
        return {
            "requests": reqs,
            "success": int(self._metrics["success"]),
            "retries": int(self._metrics["retries"]),
            "http_429": int(self._metrics["http_429"]),
            "http_5xx": int(self._metrics["http_5xx"]),
            "timeouts": int(self._metrics["timeouts"]),
            "avg_queue_wait_ms": round(self._metrics["total_queue_wait_ms"] / reqs, 1)
            if reqs
            else 0.0,
            "prompt_tokens": int(self._metrics["prompt_tokens"]),
            "completion_tokens": int(self._metrics["completion_tokens"]),
        }

    async def complete(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        max_tokens: int = 350,
        temperature: float = 0.25,
        timeout_sec: float = 20.0,
        max_attempts: int = 2,
    ) -> str | None:
        """Non-streaming completion with semaphore, Retry-After backoff, and token metrics."""
        key = self._api_key()
        if not key:
            return None
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }
        payload: dict[str, Any] = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
            "chat_template_kwargs": {"enable_thinking": False},
        }
        self._metrics["requests"] += 1
        t_q0 = time.perf_counter()
        async with self._sem:
            self._metrics["total_queue_wait_ms"] += (time.perf_counter() - t_q0) * 1000
            for attempt in range(1, max_attempts + 1):
                try:
                    async with httpx.AsyncClient(timeout=timeout_sec) as client:
                        resp = await client.post(
                            f"{self._base_url}/chat/completions",
                            headers=headers,
                            json=payload,
                        )
                    if resp.status_code == 200:
                        data = resp.json()
                        usage = data.get("usage") or {}
                        self._metrics["prompt_tokens"] += float(usage.get("prompt_tokens", 0))
                        self._metrics["completion_tokens"] += float(
                            usage.get("completion_tokens", 0)
                        )
                        self._metrics["success"] += 1
                        msg = data.get("choices", [{}])[0].get("message", {})
                        content = msg.get("content")
                        return str(content).strip() if content else None
                    if resp.status_code == 429:
                        self._metrics["http_429"] += 1
                        if attempt < max_attempts:
                            self._metrics["retries"] += 1
                            await asyncio.sleep(
                                _parse_retry_after(resp.headers.get("Retry-After"), 1.0)
                            )
                            continue
                    elif resp.status_code >= 500:
                        self._metrics["http_5xx"] += 1
                        if attempt < max_attempts:
                            self._metrics["retries"] += 1
                            await asyncio.sleep(0.5)
                            continue
                    logger.warning("NVIDIA NIM returned HTTP %s", resp.status_code)
                    return None
                except httpx.TimeoutException:
                    self._metrics["timeouts"] += 1
                    if attempt < max_attempts:
                        self._metrics["retries"] += 1
                        continue
                    logger.warning("NVIDIA NIM request timed out")
                    return None
                except (httpx.HTTPError, ValueError) as exc:
                    logger.warning("NVIDIA NIM request error: %s", type(exc).__name__)
                    return None
        return None

    async def stream_complete(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        max_tokens: int = 220,
        temperature: float = 0.3,
        timeout_sec: float = 25.0,
    ) -> AsyncIterator[str]:
        """Stream content tokens from NVIDIA NIM SSE (never yields reasoning_content)."""
        key = self._api_key()
        if not key:
            return
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }
        payload: dict[str, Any] = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
            "stream": True,
            "chat_template_kwargs": {"enable_thinking": False},
        }
        try:
            async with httpx.AsyncClient(timeout=timeout_sec) as client, client.stream(
                "POST",
                f"{self._base_url}/chat/completions",
                headers=headers,
                json=payload,
            ) as resp:
                if resp.status_code != 200:
                    logger.warning("NVIDIA NIM stream HTTP %s", resp.status_code)
                    return
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:].strip()
                    if data_str == "[DONE]":
                        break
                    ev = json.loads(data_str)
                    delta = ev.get("choices", [{}])[0].get("delta", {})
                    token = delta.get("content")
                    if token:
                        yield str(token)
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("NVIDIA NIM stream interrupted: %s", type(exc).__name__)
            return


class WSTicketManager:
    """Issues and consumes short-lived (60s) one-time HMAC WebSocket tickets."""

    def __init__(self, ttl_seconds: int = 60) -> None:
        self._ttl = ttl_seconds
        self._used: dict[str, float] = {}

    def _secret(self) -> bytes:
        raw = get_settings().mfa_encryption_key.get_secret_value().encode("utf-8")
        return hashlib.sha256(b"exavya-ws-ticket-v1:" + raw).digest()

    def issue(self, user_id: UUID, interview_id: UUID) -> str:
        """Create a signed, short-lived ticket bound to user_id and interview_id."""
        exp = int(time.time()) + self._ttl
        nonce = secrets.token_hex(8)
        payload = f"{user_id}:{interview_id}:{exp}:{nonce}"
        sig = hmac.new(self._secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
        return f"{payload}:{sig}"

    def consume(self, ticket: str, interview_id: UUID) -> UUID | None:
        """Verify signature, expiry, interview binding, and one-time use."""
        parts = ticket.split(":")
        if len(parts) != 5:
            return None
        uid_str, iv_str, exp_str, nonce, sig = parts
        try:
            uid = UUID(uid_str)
            iv = UUID(iv_str)
            exp = int(exp_str)
        except ValueError:
            return None

        if iv != interview_id or exp < int(time.time()):
            return None

        payload = f"{uid_str}:{iv_str}:{exp_str}:{nonce}"
        expected = hmac.new(
            self._secret(), payload.encode("utf-8"), hashlib.sha256
        ).hexdigest()[:24]
        if not hmac.compare_digest(sig, expected):
            return None

        now = time.time()
        for k in [k for k, v in self._used.items() if v < now]:
            self._used.pop(k, None)
        if nonce in self._used:
            return None
        self._used[nonce] = float(exp)
        return uid


class CompanionPairingManager:
    """Single-use 5-min HMAC pairing tokens with atomic Redis GETDEL & fail-closed prod."""

    def __init__(self, ttl_seconds: int = 300) -> None:
        self._ttl = ttl_seconds
        self._local_used: dict[str, float] = {}

    def _secret(self) -> bytes:
        raw = get_settings().mfa_encryption_key.get_secret_value().encode("utf-8")
        return hashlib.sha256(b"exavya-companion-pair-v1:" + raw).digest()

    def _is_strict_env(self) -> bool:
        return get_settings().app_env in {"staging", "production"}

    async def issue(
        self,
        user_id: UUID,
        interview_id: UUID,
        redis_client: Any = None,
    ) -> str | None:
        exp = int(time.time()) + self._ttl
        nonce = secrets.token_hex(12)
        payload = f"{user_id}:{interview_id}:{exp}:{nonce}"
        sig = hmac.new(self._secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
        if redis_client is not None:
            try:
                await redis_client.setex(f"companion:pair:{nonce}", self._ttl, "1")
                return f"{payload}:{sig}"
            except Exception as exc:
                logger.warning("Redis companion token store failed: %s", type(exc).__name__)
                if self._is_strict_env():
                    return None
        elif self._is_strict_env():
            logger.error("Redis unavailable in %s; failing closed.", get_settings().app_env)
            return None
        return f"{payload}:{sig}"

    async def claim(
        self,
        token: str,
        redis_client: Any = None,
    ) -> tuple[UUID, UUID] | None:
        """Atomically consume a single-use pairing token via Redis GETDEL."""
        parts = token.split(":")
        if len(parts) != 5:
            return None
        uid_str, iv_str, exp_str, nonce, sig = parts
        try:
            uid = UUID(uid_str)
            iv = UUID(iv_str)
            exp = int(exp_str)
        except ValueError:
            return None
        if exp < int(time.time()):
            return None

        payload = f"{uid_str}:{iv_str}:{exp_str}:{nonce}"
        expected = hmac.new(
            self._secret(), payload.encode("utf-8"), hashlib.sha256
        ).hexdigest()[:24]
        if not hmac.compare_digest(sig, expected):
            return None

        if redis_client is not None:
            try:
                val = await redis_client.getdel(f"companion:pair:{nonce}")
                if val is None:
                    return None
                return uid, iv
            except Exception as exc:
                logger.warning("Redis GETDEL failed: %s", type(exc).__name__)
                if self._is_strict_env():
                    return None
        elif self._is_strict_env():
            return None

        now = time.time()
        for k in [k for k, v in self._local_used.items() if v < now]:
            self._local_used.pop(k, None)
        if nonce in self._local_used:
            return None
        self._local_used[nonce] = float(exp)
        return uid, iv


def get_ice_servers(user_id: UUID | None = None) -> list[dict[str, Any]]:
    """Return STUN + short-lived HMAC TURN relay ICE servers (static TURN disabled in prod)."""
    servers: list[dict[str, Any]] = [{"urls": ["stun:stun.l.google.com:19302"]}]
    turn_url = _load_env_var("TURN_URL", "")
    if turn_url:
        entry: dict[str, Any] = {"urls": [turn_url]}
        turn_secret = _load_env_var("TURN_SECRET", "")
        if turn_secret:
            ttl = int(_load_env_var("TURN_TTL_SECONDS", "600") or "600")
            expiry = int(time.time()) + max(60, ttl)
            username = f"{expiry}:{user_id or 'anon'}"
            digest = hmac.new(
                turn_secret.encode("utf-8"),
                username.encode("utf-8"),
                hashlib.sha1,
            ).digest()
            entry["username"] = username
            entry["credential"] = base64.b64encode(digest).decode("ascii")
            servers.append(entry)
        elif get_settings().app_env not in {"staging", "production"}:
            turn_user = _load_env_var("TURN_USERNAME", "")
            turn_cred = _load_env_var("TURN_CREDENTIAL", "")
            if turn_user and turn_cred:
                entry["username"] = turn_user
                entry["credential"] = turn_cred
                servers.append(entry)
        else:
            logger.warning("TURN_SECRET is required in staging/production; static TURN disabled.")
    return servers
