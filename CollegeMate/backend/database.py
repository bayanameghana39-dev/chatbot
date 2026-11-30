"""
SQLite database module for CollegeMate Assistant.
Initializes schema, seeds data from JSON knowledge base files,
and exposes parameterized query helpers.
"""

import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEFAULT_DB_PATH = Path(__file__).resolve().parent / "collegemate.db"


def get_db_path() -> Path:
    env_path = os.getenv("DATABASE_PATH")
    if env_path:
        return Path(env_path)
    return DEFAULT_DB_PATH


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = db_path or get_db_path()
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Optional[Path] = None) -> None:
    conn = get_connection(db_path)
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS colleges (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                short_name TEXT NOT NULL,
                location TEXT NOT NULL,
                type TEXT NOT NULL,
                accreditation TEXT NOT NULL,
                established INTEGER,
                official_website TEXT NOT NULL,
                overview TEXT NOT NULL,
                admission_mode TEXT NOT NULL,
                campus_area TEXT
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS college_domains (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                college_id TEXT NOT NULL,
                domain TEXT NOT NULL,
                academic_year TEXT,
                payload_json TEXT NOT NULL,
                FOREIGN KEY (college_id) REFERENCES colleges (id),
                UNIQUE (college_id, domain)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS college_faqs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                college_id TEXT NOT NULL,
                domain TEXT NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                FOREIGN KEY (college_id) REFERENCES colleges (id)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                college_id TEXT NOT NULL,
                role TEXT NOT NULL,
                message TEXT NOT NULL,
                domain TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


def seed_database(db_path: Optional[Path] = None, force: bool = False) -> Dict[str, int]:
    """Seed SQLite tables from data/colleges.json, college_information.json, and college_faqs.json."""
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        cursor = conn.cursor()
        existing = cursor.execute("SELECT COUNT(*) FROM colleges").fetchone()[0]
        if existing > 0 and not force:
            domain_count = cursor.execute("SELECT COUNT(*) FROM college_domains").fetchone()[0]
            faq_count = cursor.execute("SELECT COUNT(*) FROM college_faqs").fetchone()[0]
            return {"colleges": existing, "domains": domain_count, "faqs": faq_count}

        colleges_file = DATA_DIR / "colleges.json"
        info_file = DATA_DIR / "college_information.json"
        faqs_file = DATA_DIR / "college_faqs.json"

        colleges = json.loads(colleges_file.read_text(encoding="utf-8"))
        info_map = json.loads(info_file.read_text(encoding="utf-8"))
        faqs_map = json.loads(faqs_file.read_text(encoding="utf-8"))

        if force:
            cursor.execute("DELETE FROM college_faqs")
            cursor.execute("DELETE FROM college_domains")
            cursor.execute("DELETE FROM colleges")

        for c in colleges:
            cursor.execute(
                """
                INSERT OR REPLACE INTO colleges (
                    id, name, short_name, location, type, accreditation,
                    established, official_website, overview, admission_mode, campus_area
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    c["id"],
                    c["name"],
                    c["short_name"],
                    c["location"],
                    c["type"],
                    c["accreditation"],
                    c.get("established"),
                    c["official_website"],
                    c["overview"],
                    c["admission_mode"],
                    c.get("campus_area", ""),
                ),
            )

        domain_rows = 0
        for college_id, domains in info_map.items():
            for domain_key, payload in domains.items():
                cursor.execute(
                    """
                    INSERT OR REPLACE INTO college_domains (
                        college_id, domain, academic_year, payload_json
                    ) VALUES (?, ?, ?, ?)
                    """,
                    (
                        college_id,
                        domain_key,
                        payload.get("academic_year", ""),
                        json.dumps(payload, ensure_ascii=False),
                    ),
                )
                domain_rows += 1

        faq_rows = 0
        for college_id, items in faqs_map.items():
            for item in items:
                cursor.execute(
                    """
                    INSERT INTO college_faqs (college_id, domain, question, answer)
                    VALUES (?, ?, ?, ?)
                    """,
                    (college_id, item["domain"], item["question"], item["answer"]),
                )
                faq_rows += 1

        conn.commit()
        return {"colleges": len(colleges), "domains": domain_rows, "faqs": faq_rows}
    finally:
        conn.close()


def fetch_colleges(db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT id, name, short_name, location, type, accreditation,
                   established, official_website, overview, admission_mode, campus_area
            FROM colleges
            ORDER BY rowid ASC
            """
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def fetch_college_by_id(college_id: str, db_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            """
            SELECT id, name, short_name, location, type, accreditation,
                   established, official_website, overview, admission_mode, campus_area
            FROM colleges
            WHERE id = ?
            """,
            (college_id,),
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def fetch_college_domains(college_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT domain, payload_json
            FROM college_domains
            WHERE college_id = ?
            """,
            (college_id,),
        ).fetchall()
        result: Dict[str, Any] = {}
        for row in rows:
            result[row["domain"]] = json.loads(row["payload_json"])
        return result
    finally:
        conn.close()


def fetch_college_faqs(college_id: str, domain: Optional[str] = None, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        if domain:
            rows = conn.execute(
                """
                SELECT college_id, domain, question, answer
                FROM college_faqs
                WHERE college_id = ? AND domain = ?
                ORDER BY id ASC
                """,
                (college_id, domain),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT college_id, domain, question, answer
                FROM college_faqs
                WHERE college_id = ?
                ORDER BY id ASC
                """,
                (college_id,),
            ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def log_chat_message(
    session_id: str,
    college_id: str,
    role: str,
    message: str,
    domain: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> None:
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO chat_history (session_id, college_id, role, message, domain)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, college_id, role, message, domain),
        )
        conn.commit()
    finally:
        conn.close()


if __name__ == "__main__":
    stats = seed_database(force=True)
    print(f"Seeded CollegeMate SQLite database: {stats}")
