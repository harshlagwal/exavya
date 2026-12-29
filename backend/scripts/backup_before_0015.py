"""Create a safe JSON backup snapshot of app schema row counts before migration 0015."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import build_async_engine


async def main() -> None:
    engine = build_async_engine(get_settings())
    counts: dict[str, int] = {}
    async with engine.connect() as conn:
        tables = (
            await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'app' ORDER BY tablename"
                )
            )
        ).scalars().all()
        for table in tables:
            count = (await conn.execute(text(f'SELECT COUNT(*) FROM app."{table}"'))).scalar()
            counts[table] = int(count or 0)
    await engine.dispose()

    out_path = Path("backup_before_0015_counts.json")
    out_path.write_text(
        json.dumps(
            {"created_at": datetime.now(UTC).isoformat(), "table_counts": counts},
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Saved pre-0015 snapshot to {out_path} ({len(counts)} tables)")
    for key in ("users", "exam_attempts", "interviews", "institutions", "visitor_events"):
        if key in counts:
            print(f"  {key}: {counts[key]}")


if __name__ == "__main__":
    asyncio.run(main(), loop_factory=asyncio.SelectorEventLoop)
