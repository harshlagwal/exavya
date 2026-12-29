"""Versioned, debounced proctoring warning policy with CV incident escalation."""

from dataclasses import dataclass
from datetime import datetime, timedelta


@dataclass(frozen=True, slots=True)
class WarningPolicyConfig:
    """Server-side configurable warning policy."""

    version: str = "v2"
    max_warnings: int = 3
    debounce_seconds: int = 10
    cv_grace_seconds: int = 15
    cv_absence_rearm_seconds: int = 5
    qualifying_warning_events: frozenset[str] = frozenset(
        {"VISIBILITY_HIDDEN", "FULLSCREEN_EXIT", "SEB_LOCKDOWN_EXIT_ATTEMPT"}
    )
    cv_escalation_events: frozenset[str] = frozenset({"PHONE_LIKE_OBJECT"})
    review_trigger_cv_events: frozenset[str] = frozenset(
        {"PHONE_LIKE_OBJECT", "MULTIPLE_FACES", "AUDIO_ANOMALY"}
    )
    cv_review_confidence_threshold: float = 0.70


DEFAULT_WARNING_POLICY = WarningPolicyConfig()


@dataclass(frozen=True, slots=True)
class PolicyEvaluationResult:
    """Pure policy evaluation outcome."""

    issue_warning: bool
    trigger_auto_submit: bool
    route_to_human_review: bool
    review_priority: str


def evaluate_event_policy(
    *,
    event_type: str,
    source: str,
    confidence: float | None,
    current_warning_count: int,
    last_same_warning_at: datetime | None,
    now: datetime,
    rearmed_after_absence: bool = False,
    policy: WarningPolicyConfig = DEFAULT_WARNING_POLICY,
) -> PolicyEvaluationResult:
    """Evaluate whether an event issues a warning, terminates for review, or logs evidence."""
    if source == "CV_MODEL":
        above_threshold = (
            confidence is None or confidence >= policy.cv_review_confidence_threshold
        )
        if event_type in policy.cv_escalation_events and above_threshold:
            if last_same_warning_at is None:
                eligible = True
            else:
                elapsed = now - last_same_warning_at
                if rearmed_after_absence:
                    eligible = elapsed >= timedelta(seconds=policy.cv_absence_rearm_seconds)
                else:
                    eligible = elapsed >= timedelta(seconds=policy.cv_grace_seconds)

            if not eligible:
                return PolicyEvaluationResult(
                    issue_warning=False,
                    trigger_auto_submit=False,
                    route_to_human_review=True,
                    review_priority="MEDIUM",
                )

            next_count = current_warning_count + 1
            auto_submit = next_count >= policy.max_warnings
            return PolicyEvaluationResult(
                issue_warning=True,
                trigger_auto_submit=auto_submit,
                route_to_human_review=True,
                review_priority="HIGH" if auto_submit else "MEDIUM",
            )

        needs_review = event_type in policy.review_trigger_cv_events and above_threshold
        return PolicyEvaluationResult(
            issue_warning=False,
            trigger_auto_submit=False,
            route_to_human_review=needs_review,
            review_priority="MEDIUM" if needs_review else "LOW",
        )

    if event_type not in policy.qualifying_warning_events:
        return PolicyEvaluationResult(
            issue_warning=False,
            trigger_auto_submit=False,
            route_to_human_review=False,
            review_priority="LOW",
        )

    # Debounce repeated events of the same type within the configured window
    if last_same_warning_at is not None and (
        now - last_same_warning_at < timedelta(seconds=policy.debounce_seconds)
    ):
        return PolicyEvaluationResult(
            issue_warning=False,
            trigger_auto_submit=False,
            route_to_human_review=False,
            review_priority="LOW",
        )

    next_count = current_warning_count + 1
    auto_submit = next_count >= policy.max_warnings
    return PolicyEvaluationResult(
        issue_warning=True,
        trigger_auto_submit=auto_submit,
        route_to_human_review=auto_submit,
        review_priority="HIGH" if auto_submit else "LOW",
    )
