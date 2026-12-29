# EXAVYA Speech Pipeline Architecture

EXAVYA maintains two independent voice architectures:

1. **Controlled Production AI Interview (`/candidate/interview`)**
   - **Standard Mode:** Local CPU `Faster-Whisper` (`LocalBinarySTTProvider`) via `/api/v1/interviews/{id}/ws` + `Edge TTS` (`en-IN-NeerjaNeural` / `hi-IN-SwaraNeural`) + `NVIDIA NIM` LLM.
   - **Live Voice Mode (BYOK):** Low-latency WebRTC voice interview with ephemeral tokens.
   - **Persistence & Scoring:** Encrypted verbatim `InterviewAnswer.transcript_encrypted`; post-interview 6-category evaluation; human staff review and publication.

2. **Isolated Gemini Live Lab (`/dev/gemini-live-lab`, `SUPER_ADMIN` only)**
   - Uses `google-genai` / `@google/genai` ephemeral tokens against `https://generativelanguage.googleapis.com` (`v1beta`).
