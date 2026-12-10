"""Small SQLite persistence layer (users + scan history).

SQLite keeps the demo self-contained: no Postgres service is required, and the
schema is intentionally simple. Replace this module with a real database layer
before running multiple API replicas.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from config import settings
from schemas import ScanHistoryItem, UserProfile


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def connection() -> Iterator[sqlite3.Connection]:
    path = Path(settings.db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                default_age_group TEXT NOT NULL DEFAULT 'Adult',
                dietary_preference TEXT NOT NULL DEFAULT 'None',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                image_url TEXT,
                food_name TEXT NOT NULL,
                target_age_group TEXT NOT NULL,
                quality_result TEXT NOT NULL,
                quality_score REAL NOT NULL,
                calories REAL NOT NULL DEFAULT 0,
                portion_multiplier REAL NOT NULL DEFAULT 1.0,
                timestamp TEXT NOT NULL,
                details_json TEXT,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_scans_user_time
            ON scans(user_id, timestamp DESC);
            """
        )


def _user_from_row(row: sqlite3.Row) -> UserProfile:
    return UserProfile(
        id=int(row["id"]),
        email=str(row["email"]),
        default_age_group=str(row["default_age_group"]),  # type: ignore[arg-type]
        dietary_preference=str(row["dietary_preference"]),
        created_at=str(row["created_at"]),
    )


def create_user(
    email: str,
    password_hash: str,
    default_age_group: str = "Adult",
    dietary_preference: str = "None",
) -> UserProfile:
    with connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO users(email, password_hash, default_age_group,
                              dietary_preference, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (email.lower().strip(), password_hash, default_age_group, dietary_preference, _now()),
        )
        user_id = int(cursor.lastrowid)
    user = get_user_by_id(user_id)
    if user is None:
        raise RuntimeError("User insert succeeded but read-back failed")
    return user


def get_user_by_email(email: str) -> tuple[UserProfile, str] | None:
    with connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.lower().strip(),)
        ).fetchone()
    if row is None:
        return None
    return _user_from_row(row), str(row["password_hash"])


def get_user_by_id(user_id: int) -> UserProfile | None:
    with connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _user_from_row(row) if row else None


def update_user(
    user_id: int,
    default_age_group: str | None,
    dietary_preference: str | None,
) -> UserProfile | None:
    updates: list[str] = []
    values: list[Any] = []
    if default_age_group is not None:
        updates.append("default_age_group = ?")
        values.append(default_age_group)
    if dietary_preference is not None:
        updates.append("dietary_preference = ?")
        values.append(dietary_preference)
    if not updates:
        return get_user_by_id(user_id)
    values.append(user_id)
    with connection() as conn:
        conn.execute(
            f"UPDATE users SET {', '.join(updates)} WHERE id = ?",  # noqa: S608 - fixed column list
            values,
        )
    return get_user_by_id(user_id)


def save_scan(
    user_id: int | None,
    image_url: str | None,
    food_name: str,
    target_age_group: str,
    quality_result: str,
    quality_score: float,
    calories: float,
    details: dict[str, Any],
    portion_multiplier: float = 1.0,
) -> int:
    with connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO scans(user_id, image_url, food_name, target_age_group,
                              quality_result, quality_score, calories,
                              portion_multiplier, timestamp, details_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                image_url,
                food_name,
                target_age_group,
                quality_result,
                quality_score,
                calories,
                portion_multiplier,
                _now(),
                json.dumps(details, ensure_ascii=False),
            ),
        )
        return int(cursor.lastrowid)


def _scan_from_row(row: sqlite3.Row) -> ScanHistoryItem:
    return ScanHistoryItem(
        id=int(row["id"]),
        user_id=int(row["user_id"]) if row["user_id"] is not None else None,
        image_url=row["image_url"],
        food_name=str(row["food_name"]),
        target_age_group=str(row["target_age_group"]),
        quality_result=str(row["quality_result"]),
        quality_score=float(row["quality_score"]),
        calories=float(row["calories"]),
        portion_multiplier=float(row["portion_multiplier"]),
        timestamp=str(row["timestamp"]),
        details_json=row["details_json"],
    )


def list_scans(user_id: int, limit: int = 20) -> list[ScanHistoryItem]:
    with connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM scans
            WHERE user_id = ?
            ORDER BY datetime(timestamp) DESC
            LIMIT ?
            """,
            (user_id, max(1, min(limit, 100))),
        ).fetchall()
    return [_scan_from_row(row) for row in rows]


def delete_scan(scan_id: int, user_id: int) -> bool:
    with connection() as conn:
        cursor = conn.execute(
            "DELETE FROM scans WHERE id = ? AND user_id = ?", (scan_id, user_id)
        )
        return cursor.rowcount > 0
