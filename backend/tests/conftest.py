"""Pytest configuration ensuring SelectorEventLoop on Windows for Psycopg 3 async."""

import asyncio
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
