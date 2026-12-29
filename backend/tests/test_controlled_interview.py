"""Unit tests for controlled question-only AI interviewer behavior and safe personalization."""

from __future__ import annotations

import pytest
from app.modules.interviews.adapters import InterviewBrain
from app.modules.interviews.service import _build_live_interview_instruction


@pytest.mark.asyncio
async def test_hint_and_answer_requests_return_fixed_refusal() -> None:
    brain = InterviewBrain()
    question = "What is FastAPI, and why did you use it in your project?"

    for phrase in (
        "What is the correct answer?",
        "Give me a hint",
        "Can you explain FastAPI?",
        "Tell me the answer please",
        "sahi jawab kya hai",
        "answer batao",
    ):
        intent = await brain.classify_response_intent(transcript=phrase, current_question=question)
        assert intent == "HINT_OR_ANSWER_REQUEST", f"Unexpected intent for {phrase!r}: {intent}"
        reply = await brain.build_non_answer_reply(
            intent=intent,
            current_question=question,
            language="en-IN",
            transcript=phrase,
        )
        assert "cannot provide hints or answers" in reply.lower() or "hints ya answers nahi" in reply.lower() or "संकेत या उत्तर नहीं" in reply


@pytest.mark.asyncio
async def test_pass_and_i_dont_know_and_repeat_behavior() -> None:
    brain = InterviewBrain()
    question = "How does async work in Python?"

    assert (
        await brain.classify_response_intent(transcript="pass", current_question=question)
        == "PASS_QUESTION"
    )
    assert (
        await brain.classify_response_intent(transcript="skip this question", current_question=question)
        == "PASS_QUESTION"
    )
    # "I don't know" MUST be recorded verbatim as INTERVIEW_ANSWER (not refused or leaked)
    assert (
        await brain.classify_response_intent(transcript="I don't know the answer", current_question=question)
        == "INTERVIEW_ANSWER"
    )
    # Repeat returns exact current question
    repeat_intent = await brain.classify_response_intent(
        transcript="Could you repeat the question?", current_question=question
    )
    assert repeat_intent == "REPEAT_QUESTION"
    repeat_reply = await brain.build_non_answer_reply(
        intent=repeat_intent,
        current_question=question,
        language="en-IN",
        transcript="Could you repeat the question?",
    )
    assert question in repeat_reply


def test_live_instruction_uses_safe_name_and_anti_answer_leak_rules() -> None:
    sys_named, _ = _build_live_interview_instruction(
        candidate_name="Aarav Sharma",
        discipline="IT / Computer Science",
        role_title="Backend Intern",
        language="en-IN",
        resume_summary="Skills: FastAPI, PostgreSQL",
    )
    assert "Aarav Sharma" in sys_named
    assert "STRICT ANTI-ANSWER-LEAK RULE" in sys_named
    assert "NEVER provide answers, hints, explanations" in sys_named

    sys_generic, _ = _build_live_interview_instruction(
        candidate_name="",
        discipline="Engineering",
        role_title=None,
        language="en-IN",
        resume_summary="",
    )
    assert "generic (do not invent a name)" in sys_generic
    assert "Harsh" not in sys_generic
