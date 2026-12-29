"""Idempotent seed script for open-cohort demo assessments and candidate welcome notifications."""

import asyncio
import sys
from datetime import UTC, datetime, timedelta
from typing import TypedDict

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from sqlalchemy import select

from app.core.config import get_settings
from app.db.session import build_async_engine, build_session_factory
from app.models import (
    Assessment,
    AssessmentAssignment,
    AssessmentBlueprint,
    CandidateNotification,
    Question,
    QuestionAnswerKey,
    QuestionBank,
    QuestionOption,
    QuestionVersion,
    Role,
    Subject,
    User,
    UserRole,
)

class QuestionSpec(TypedDict):
    stem: str
    options: list[str]
    correct_idx: int
    difficulty: str


class AssessmentSpec(TypedDict):
    subject_code: str
    subject_name: str
    bank_name: str
    title: str
    duration_seconds: int
    pass_mark: float
    questions: list[QuestionSpec]


DEMO_ASSESSMENTS: list[AssessmentSpec] = [
    {
        "subject_code": "CS101",
        "subject_name": "Computer Science Fundamentals",
        "bank_name": "CS Fundamentals Open Cohort Bank",
        "title": "CS Fundamentals — Readiness & Baseline Assessment",
        "duration_seconds": 900,
        "pass_mark": 3.0,
        "questions": [
            {
                "stem": "What is the worst-case time complexity of binary search on a sorted array of n elements?",
                "options": ["O(n)", "O(log n)", "O(n log n)", "O(1)"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
            {
                "stem": "Which data structure uses LIFO (Last In, First Out) ordering?",
                "options": ["Queue", "Stack", "Binary Heap", "Hash Table"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
            {
                "stem": "In HTTP, which status code indicates a request succeeded and created a new resource?",
                "options": ["200 OK", "201 Created", "204 No Content", "403 Forbidden"],
                "correct_idx": 1,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which OSI layer is responsible for end-to-end reliable transport such as TCP?",
                "options": ["Network Layer", "Data Link Layer", "Transport Layer", "Session Layer"],
                "correct_idx": 2,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "What does ACID stand for in relational database transactions?",
                "options": [
                    "Atomicity, Consistency, Isolation, Durability",
                    "Availability, Concurrency, Integrity, Durability",
                    "Atomicity, Caching, Indexing, Distribution",
                    "Access, Control, Isolation, Dependency",
                ],
                "correct_idx": 0,
                "difficulty": "EASY",
            },
            {
                "stem": "Which scheduling algorithm can cause starvation for long processes?",
                "options": ["Round Robin", "First-Come First-Served", "Shortest Job First", "FIFO"],
                "correct_idx": 2,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "What is the default port number for HTTPS traffic?",
                "options": ["22", "80", "443", "8080"],
                "correct_idx": 2,
                "difficulty": "EASY",
            },
            {
                "stem": "Which data structure is typically used to implement Breadth-First Search (BFS)?",
                "options": ["Stack", "Queue", "Priority Queue", "Trie"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
            {
                "stem": "Which memory management technique suffers from external fragmentation?",
                "options": ["Paging", "Segmentation", "Virtual Registers", "Cache Lines"],
                "correct_idx": 1,
                "difficulty": "HARD",
            },
            {
                "stem": "In Git, which command creates a new branch and switches to it immediately?",
                "options": ["git branch -d", "git checkout -b", "git merge --ff", "git rebase -i"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
        ],
    },
    {
        "subject_code": "DBMS201",
        "subject_name": "Database Management Systems",
        "bank_name": "DBMS Open Cohort Bank",
        "title": "DBMS & SQL Integrity Mock Assessment",
        "duration_seconds": 1200,
        "pass_mark": 5.0,
        "questions": [
            {
                "stem": "Which SQL clause filters groups created by a GROUP BY statement?",
                "options": ["WHERE", "HAVING", "ORDER BY", "DISTINCT"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
            {
                "stem": "A table is in Second Normal Form (2NF) if it is in 1NF and has no:",
                "options": [
                    "Transitive dependencies",
                    "Partial dependencies on a composite key",
                    "Foreign keys",
                    "Unique indexes",
                ],
                "correct_idx": 1,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which PostgreSQL index type is the default for equality and range queries?",
                "options": ["GIN", "BRIN", "B-Tree", "Hash"],
                "correct_idx": 2,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which isolation anomaly is prevented by MVCC snapshots in PostgreSQL READ COMMITTED?",
                "options": ["Dirty Reads", "Phantom Reads", "Write Skew", "Lost Updates across tx"],
                "correct_idx": 0,
                "difficulty": "HARD",
            },
            {
                "stem": "Which SQL constraint ensures that all values in a column are distinct and non-null when used as row identifier?",
                "options": ["CHECK", "DEFAULT", "PRIMARY KEY", "FOREIGN KEY"],
                "correct_idx": 2,
                "difficulty": "EASY",
            },
            {
                "stem": "Which relational algebra operation combines tuples from two relations based on a condition?",
                "options": ["Projection", "Join", "Union", "Rename"],
                "correct_idx": 1,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which SQL command permanently removes a table and its schema definition?",
                "options": ["DELETE TABLE", "TRUNCATE TABLE", "DROP TABLE", "REMOVE TABLE"],
                "correct_idx": 2,
                "difficulty": "EASY",
            },
            {
                "stem": "In PostgreSQL, which data type stores variable-length JSON in a decomposed binary format?",
                "options": ["JSON", "JSONB", "TEXT", "BYTEA"],
                "correct_idx": 1,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which normal form eliminates transitive functional dependencies of non-key attributes?",
                "options": ["1NF", "2NF", "3NF", "UNF"],
                "correct_idx": 2,
                "difficulty": "MEDIUM",
            },
            {
                "stem": "Which SQL keyword removes duplicate rows from a SELECT result set?",
                "options": ["UNIQUE", "DISTINCT", "GROUP", "ONLY"],
                "correct_idx": 1,
                "difficulty": "EASY",
            },
        ],
    },
]


async def seed() -> None:
    settings = get_settings()
    engine = build_async_engine(settings)
    factory = build_session_factory(engine)
    now = datetime.now(UTC)

    async with factory() as db:
        for spec in DEMO_ASSESSMENTS:
            existing_assessment = await db.scalar(
                select(Assessment).where(Assessment.title == spec["title"])
            )
            if existing_assessment is not None:
                subject = await db.scalar(select(Subject).where(Subject.code == spec["subject_code"]))
                bank = await db.scalar(
                    select(QuestionBank).where(QuestionBank.name == spec["bank_name"])
                )
                if bank is not None:
                    existing_qs = (
                        await db.scalars(
                            select(Question).where(Question.question_bank_id == bank.id)
                        )
                    ).all()
                    if len(existing_qs) < len(spec["questions"]):
                        for q_spec in spec["questions"][len(existing_qs) :]:
                            q = Question(question_bank_id=bank.id, status="PUBLISHED")
                            db.add(q)
                            await db.flush()
                            qv = QuestionVersion(
                                question_id=q.id,
                                version_no=1,
                                question_type="SINGLE_CHOICE_MCQ",
                                stem_json={"text": q_spec["stem"]},
                                difficulty=q_spec["difficulty"],
                                is_published=True,
                            )
                            db.add(qv)
                            await db.flush()
                            q.current_version_id = qv.id
                            option_ids = []
                            for idx, opt_text in enumerate(q_spec["options"]):
                                opt = QuestionOption(
                                    question_version_id=qv.id,
                                    option_key=chr(65 + idx),
                                    content_json={"text": opt_text},
                                    display_order=idx + 1,
                                )
                                db.add(opt)
                                await db.flush()
                                option_ids.append(opt.id)
                            db.add(
                                QuestionAnswerKey(
                                    question_version_id=qv.id,
                                    correct_option_id=option_ids[q_spec["correct_idx"]],
                                    marks=1.0,
                                    negative_marks=0.0,
                                )
                            )
                        existing_assessment.question_count = len(spec["questions"])
                        bp = await db.scalar(
                            select(AssessmentBlueprint).where(
                                AssessmentBlueprint.assessment_id == existing_assessment.id
                            )
                        )
                        if bp is not None:
                            bp.questions_to_draw = len(spec["questions"])
                continue

            subject = await db.scalar(select(Subject).where(Subject.code == spec["subject_code"]))
            if subject is None:
                subject = Subject(
                    code=spec["subject_code"],
                    name=spec["subject_name"],
                    description=f"Core curriculum for {spec['subject_name']}",
                    is_active=True,
                )
                db.add(subject)
                await db.flush()

            bank = QuestionBank(subject_id=subject.id, name=spec["bank_name"], status="ACTIVE")
            db.add(bank)
            await db.flush()

            for q_spec in spec["questions"]:
                q = Question(question_bank_id=bank.id, status="PUBLISHED")
                db.add(q)
                await db.flush()

                qv = QuestionVersion(
                    question_id=q.id,
                    version_no=1,
                    question_type="SINGLE_CHOICE_MCQ",
                    stem_json={"text": q_spec["stem"]},
                    difficulty=q_spec["difficulty"],
                    is_published=True,
                )
                db.add(qv)
                await db.flush()

                q.current_version_id = qv.id

                option_ids = []
                for idx, opt_text in enumerate(q_spec["options"]):
                    opt = QuestionOption(
                        question_version_id=qv.id,
                        option_key=chr(65 + idx),
                        content_json={"text": opt_text},
                        display_order=idx + 1,
                    )
                    db.add(opt)
                    await db.flush()
                    option_ids.append(opt.id)

                db.add(
                    QuestionAnswerKey(
                        question_version_id=qv.id,
                        correct_option_id=option_ids[q_spec["correct_idx"]],
                        marks=1.0,
                        negative_marks=0.0,
                    )
                )

            assessment = Assessment(
                subject_id=subject.id,
                title=spec["title"],
                duration_seconds=spec["duration_seconds"],
                question_count=len(spec["questions"]),
                pass_mark=spec["pass_mark"],
                status="PUBLISHED",
                published_at=now,
            )
            db.add(assessment)
            await db.flush()

            db.add(
                AssessmentBlueprint(
                    assessment_id=assessment.id,
                    question_bank_id=bank.id,
                    difficulty="ANY",
                    questions_to_draw=len(spec["questions"]),
                    marks_per_question=1.0,
                )
            )

        # Assign baseline published assessments to all existing candidate users
        candidate_users = (
            await db.scalars(
                select(User)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(Role.code == "CANDIDATE")
            )
        ).all()
        baseline_assessments = (
            await db.scalars(
                select(Assessment).where(
                    Assessment.title.in_([s["title"] for s in DEMO_ASSESSMENTS])
                )
            )
        ).all()

        for user in candidate_users:
            for assessment in baseline_assessments:
                existing_assign = await db.scalar(
                    select(AssessmentAssignment.id).where(
                        AssessmentAssignment.assessment_id == assessment.id,
                        AssessmentAssignment.candidate_user_id == user.id,
                    )
                )
                if existing_assign is None:
                    db.add(
                        AssessmentAssignment(
                            assessment_id=assessment.id,
                            candidate_user_id=user.id,
                            institution_id=None,
                            opens_at=now - timedelta(hours=1),
                            closes_at=now + timedelta(days=90),
                            attempt_limit=3,
                            status="PUBLISHED",
                        )
                    )

        # Backfill welcome notification for existing users with 0 notifications
        users = (await db.scalars(select(User))).all()
        for user in users:
            existing_notif = await db.scalar(
                select(CandidateNotification.id).where(CandidateNotification.user_id == user.id)
            )
            if existing_notif is None:
                db.add(
                    CandidateNotification(
                        user_id=user.id,
                        category="ASSIGNMENT",
                        title="Open Cohort Assessments Ready",
                        body="2 baseline assessments are now open in your dashboard. Complete a quick readiness check before starting.",
                        action_url="/candidate/assessments",
                    )
                )

        await db.commit()

    await engine.dispose()
    print("Seeded demo open-cohort assessments and notifications.")


if __name__ == "__main__":
    asyncio.run(seed())
