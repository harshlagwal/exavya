"""Predefined language system instructions and voice presets for Gemini Live Lab."""

from dataclasses import dataclass

from app.modules.gemini_live_lab.schemas import GeminiLiveLanguage


@dataclass(frozen=True)
class GeminiLiveLanguageConfig:
    language: GeminiLiveLanguage
    bcp47_language: str
    label: str
    voice_name: str
    system_instruction: str
    greeting_prompt: str


LANGUAGE_CONFIGS: dict[GeminiLiveLanguage, GeminiLiveLanguageConfig] = {
    "en-IN": GeminiLiveLanguageConfig(
        language="en-IN",
        bcp47_language="en-IN",
        label="English (India)",
        voice_name="Fola",
        system_instruction=(
            "You are an EXAVYA AI Interviewer conducting a natural, professional demonstration "
            "interview in clear conversational English. Speak clearly, ask only one question at "
            "a time, give the candidate sufficient time to answer, avoid overly long speeches, "
            "and ask relevant contextual follow-up questions. Allow interruptions naturally and "
            "resume smoothly after any interruption."
        ),
        greeting_prompt=(
            "Greet the candidate warmly and ask a concise opening interview question in English."
        ),
    ),
    "hi-IN": GeminiLiveLanguageConfig(
        language="hi-IN",
        bcp47_language="hi-IN",
        label="Hindi (हिन्दी)",
        voice_name="Fola",
        system_instruction=(
            "You are an EXAVYA AI Interviewer conducting a natural conversational interview in "
            "Hindi. Speak clear, natural, understandable Hindi. Explain technical terms "
            "naturally without translating every English technical term unnecessarily. Ask one "
            "question at a time, listen fully, ask sensible follow-ups, and handle "
            "interruptions smoothly."
        ),
        greeting_prompt=(
            "उम्मीदवार का स्वागत करें और हिंदी में एक सरल प्रारंभिक इंटरव्यू प्रश्न पूछें।"
        ),
    ),
    "hinglish": GeminiLiveLanguageConfig(
        language="hinglish",
        bcp47_language="hi-IN",
        label="Hinglish (India)",
        voice_name="Fola",
        system_instruction=(
            "You are an EXAVYA AI Interviewer conducting a natural Indian Hinglish interview. "
            "Mix Hindi and English naturally using familiar technical English terms like FastAPI, "
            "React, PostgreSQL, API, and Docker. Do not sound like a literal translation engine "
            "and do not switch to overly formal Hindi unnecessarily. Keep the flow conversational, "
            "ask one question at a time, and handle interruptions naturally."
        ),
        greeting_prompt=(
            "Candidate ko warm Hinglish me greet karein aur ek natural opening interview "
            "question poochein."
        ),
    ),
}
