"""Small persistent local store for patient, analysis, and reviewed corrections."""
from __future__ import annotations

import json
import hashlib
import hmac
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(os.getenv("CEPHAVISION_DB_PATH", str(Path(__file__).resolve().parents[1] / "data" / "cephavision.sqlite3")))
PASSWORD_ITERATIONS = 310_000


class _PostgresConnection:
    """Small adapter that lets the existing store use PostgreSQL and SQLite."""
    def __init__(self, url: str):
        import psycopg
        from psycopg.rows import dict_row
        self.conn = psycopg.connect(url, row_factory=dict_row, connect_timeout=10, prepare_threshold=None)

    def __enter__(self):
        self.conn.__enter__()
        return self

    def __exit__(self, *args):
        return self.conn.__exit__(*args)

    def execute(self, sql: str, params=()):
        return self.conn.execute(sql.replace("?", "%s"), params)

    def executemany(self, sql: str, params):
        return self.conn.cursor().executemany(sql.replace("?", "%s"), params)

    def executescript(self, sql: str):
        for statement in sql.split(";"):
            if statement.strip():
                self.conn.execute(statement)


def _connect():
    database_url = os.getenv("CEPHAVISION_DATABASE_URL", "").strip()
    if database_url:
        return _PostgresConnection(database_url)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_store() -> None:
    with _connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS patients (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, age INTEGER, gender TEXT,
          created_at TEXT NOT NULL, owner_id TEXT
        );
        CREATE TABLE IF NOT EXISTS analyses (
          id TEXT PRIMARY KEY, patient_id TEXT REFERENCES patients(id) ON DELETE SET NULL,
          image_json TEXT NOT NULL, landmarks_json TEXT NOT NULL, model_json TEXT NOT NULL,
          initial_landmarks_json TEXT NOT NULL DEFAULT '[]',
          measurements_json TEXT NOT NULL, validation_json TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, owner_id TEXT,
          expires_at TEXT
        );
        CREATE TABLE IF NOT EXISTS corrections (
          id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
          landmark_id INTEGER NOT NULL, before_json TEXT NOT NULL, after_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, reviewed_at TEXT
        );
        CREATE TABLE IF NOT EXISTS chat_conversations (
          id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, owner_id TEXT
        );
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK(role IN ('user', 'assistant')), content TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_analyses_patient ON analyses(patient_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_corrections_status ON corrections(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chat_conversations_workspace ON chat_conversations(workspace_id, updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation ON chat_messages(conversation_id, created_at);
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
          password_salt TEXT, password_hash TEXT, google_sub TEXT UNIQUE,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_sessions (
          token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL
        );
        """)
        db.execute("INSERT INTO schema_migrations(version,applied_at) VALUES(1,?) ON CONFLICT(version) DO NOTHING", (_now(),))
        columns = _columns(db, "analyses")
        if "initial_landmarks_json" not in columns:
            db.execute("ALTER TABLE analyses ADD COLUMN initial_landmarks_json TEXT NOT NULL DEFAULT '[]'")
        for table in ("patients", "analyses", "chat_conversations"):
            columns = _columns(db, table)
            if "owner_id" not in columns:
                db.execute(f"ALTER TABLE {table} ADD COLUMN owner_id TEXT")
        if "expires_at" not in _columns(db, "analyses"):
            db.execute("ALTER TABLE analyses ADD COLUMN expires_at TEXT")
        db.execute("CREATE INDEX IF NOT EXISTS idx_analyses_expiry ON analyses(expires_at)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_patients_owner ON patients(owner_id, created_at DESC)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_analyses_owner ON analyses(owner_id, created_at DESC)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_chat_owner ON chat_conversations(owner_id, updated_at DESC)")


def _columns(db, table: str) -> set[str]:
    if isinstance(db, _PostgresConnection):
        return {row["column_name"] for row in db.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?", (table,)
        ).fetchall()}
    return {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _password_hash(password: str, salt: bytes | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS)
    return salt.hex(), digest.hex()


def _user_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {"id": row["id"], "email": row["email"], "name": row["name"], "created_at": row["created_at"]}


def get_user_by_email(email: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    return _user_dict(row)


def get_user_by_google_sub(subject: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute("SELECT * FROM users WHERE google_sub=?", (subject,)).fetchone()
    return _user_dict(row)


def create_user(email: str, name: str, password: str | None = None, google_sub: str | None = None) -> dict[str, Any]:
    user_id = str(uuid.uuid4())
    salt, password_hash = _password_hash(password) if password else (None, None)
    now = _now()
    with _connect() as db:
        db.execute("INSERT INTO users(id,email,name,password_salt,password_hash,google_sub,created_at) VALUES(?,?,?,?,?,?,?)",
                   (user_id, email.strip().lower(), name.strip(), salt, password_hash, google_sub, now))
        row = db.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return _user_dict(row) or {}


def verify_password(email: str, password: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    if not row or not row["password_salt"] or not row["password_hash"]:
        return None
    _, digest = _password_hash(password, bytes.fromhex(row["password_salt"]))
    return _user_dict(row) if hmac.compare_digest(digest, row["password_hash"]) else None


def create_session(user_id: str, lifetime_days: int = 7) -> str:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=lifetime_days)
    with _connect() as db:
        db.execute("DELETE FROM auth_sessions WHERE expires_at<=?", (now.isoformat(timespec="seconds"),))
        db.execute("INSERT INTO auth_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)",
                   (hashlib.sha256(token.encode()).hexdigest(), user_id, expires.isoformat(timespec="seconds"), now.isoformat(timespec="seconds")))
    return token


def get_session_user(token: str) -> dict[str, Any] | None:
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with _connect() as db:
        row = db.execute("SELECT u.* FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
                         (token_hash, now)).fetchone()
    return _user_dict(row)


def delete_session(token: str) -> None:
    with _connect() as db:
        db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (hashlib.sha256(token.encode()).hexdigest(),))


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _decode_analysis(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"], "patient_id": row["patient_id"],
        "image": json.loads(row["image_json"]), "landmarks": json.loads(row["landmarks_json"]),
        "original_landmarks": json.loads(row["initial_landmarks_json"]),
        "model": json.loads(row["model_json"]), "measurements": json.loads(row["measurements_json"]),
        "validation": json.loads(row["validation_json"]), "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def list_patients(owner_id: str) -> list[dict[str, Any]]:
    with _connect() as db:
        rows = db.execute("""SELECT p.*, COUNT(a.id) analysis_count,
          MAX(a.created_at) last_analysis FROM patients p LEFT JOIN analyses a ON a.patient_id=p.id
          WHERE p.owner_id=? GROUP BY p.id ORDER BY p.created_at DESC""", (owner_id,)).fetchall()
    return [dict(row) for row in rows]


def create_patient(payload: dict[str, Any]) -> dict[str, Any]:
    patient_id = f"P-{uuid.uuid4().hex[:8].upper()}"
    now = _now()
    with _connect() as db:
        db.execute("INSERT INTO patients(id,name,age,gender,created_at,owner_id) VALUES(?,?,?,?,?,?)",
                   (patient_id, payload["name"].strip(), payload.get("age"), payload.get("gender"), now, payload["owner_id"]))
    return {"id": patient_id, "name": payload["name"].strip(), "age": payload.get("age"),
            "gender": payload.get("gender"), "created_at": now, "analysis_count": 0,
            "last_analysis": None}


def update_patient(patient_id: str, payload: dict[str, Any], owner_id: str) -> dict[str, Any] | None:
    with _connect() as db:
        changed = db.execute("UPDATE patients SET name=?, age=?, gender=? WHERE id=? AND owner_id=?",
                             (payload["name"].strip(), payload.get("age"), payload.get("gender"), patient_id, owner_id)).rowcount
        if not changed:
            return None
    return next((patient for patient in list_patients(owner_id) if patient["id"] == patient_id), None)


def save_analysis(payload: dict[str, Any]) -> dict[str, Any]:
    analysis_id = f"A-{uuid.uuid4().hex[:10].upper()}"
    now = _now()
    original = {int(point["id"]): point for point in payload.get("original_landmarks", [])}
    current = payload["landmarks"]
    with _connect() as db:
        db.execute("""INSERT INTO analyses
            (id,patient_id,image_json,landmarks_json,model_json,initial_landmarks_json,measurements_json,validation_json,created_at,updated_at,owner_id,expires_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""", (
            analysis_id, payload.get("patient_id"), _json(payload["image"]), _json(current),
            _json(payload["model"]), _json(payload.get("original_landmarks") or current), _json(payload["measurements"]), _json(payload["validation"]), now, now, payload["owner_id"], (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(timespec="seconds"),
        ))
        for point in current:
            before = original.get(int(point["id"]))
            if before and (round(float(before["x"])) != round(float(point["x"])) or round(float(before["y"])) != round(float(point["y"]))):
                db.execute("""INSERT INTO corrections(id,analysis_id,landmark_id,before_json,after_json,status,created_at)
                  VALUES(?,?,?,?,?,'pending',?)""", (
                    f"C-{uuid.uuid4().hex[:10].upper()}", analysis_id, int(point["id"]),
                    _json({"x": before["x"], "y": before["y"]}),
                    _json({"x": point["x"], "y": point["y"]}), now,
                ))
        row = db.execute("SELECT * FROM analyses WHERE id=?", (analysis_id,)).fetchone()
    return _decode_analysis(row)


def update_analysis(analysis_id: str, payload: dict[str, Any], owner_id: str) -> dict[str, Any] | None:
    now = _now()
    with _connect() as db:
        existing = db.execute("SELECT * FROM analyses WHERE id=? AND owner_id=?", (analysis_id, owner_id)).fetchone()
        if not existing:
            return None
        previous = {int(point["id"]): point for point in json.loads(existing["landmarks_json"])}
        initial = {int(point["id"]): point for point in json.loads(existing["initial_landmarks_json"])}
        for point in payload["landmarks"]:
            point_id = int(point["id"])
            before = previous.get(point_id)
            if before and (round(float(before["x"])) != round(float(point["x"])) or round(float(before["y"])) != round(float(point["y"]))):
                baseline = initial.get(point_id, before)
                status = "pending"
                db.execute("""INSERT INTO corrections(id,analysis_id,landmark_id,before_json,after_json,status,created_at)
                  VALUES(?,?,?,?,?,?,?)""", (f"C-{uuid.uuid4().hex[:10].upper()}", analysis_id, point_id,
                  _json({"x": baseline["x"], "y": baseline["y"]}), _json({"x": point["x"], "y": point["y"]}), status, now))
        db.execute("""UPDATE analyses SET patient_id=?, landmarks_json=?, measurements_json=?, validation_json=?, updated_at=? WHERE id=?""",
                   (payload.get("patient_id", existing["patient_id"]), _json(payload["landmarks"]),
                    _json(payload["measurements"]), _json(payload["validation"]), now, analysis_id))
        row = db.execute("SELECT * FROM analyses WHERE id=?", (analysis_id,)).fetchone()
    return _decode_analysis(row)


def list_analyses(owner_id: str, patient_id: str | None = None) -> list[dict[str, Any]]:
    with _connect() as db:
        if patient_id:
            rows = db.execute("SELECT * FROM analyses WHERE owner_id=? AND patient_id=? ORDER BY created_at DESC", (owner_id, patient_id)).fetchall()
        else:
            rows = db.execute("SELECT * FROM analyses WHERE owner_id=? ORDER BY created_at DESC", (owner_id,)).fetchall()
    return [_decode_analysis(row) for row in rows]


def get_analysis(analysis_id: str, owner_id: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute("SELECT * FROM analyses WHERE id=? AND owner_id=?", (analysis_id, owner_id)).fetchone()
    return _decode_analysis(row) if row else None


def create_chat_conversation(workspace_id: str, owner_id: str) -> dict[str, str]:
    conversation_id = str(uuid.uuid4())
    now = _now()
    row = {"id": conversation_id, "workspace_id": workspace_id, "title": "New conversation", "owner_id": owner_id,
           "created_at": now, "updated_at": now}
    with _connect() as db:
        db.execute("INSERT INTO chat_conversations(id,workspace_id,title,created_at,updated_at,owner_id) VALUES(?,?,?,?,?,?)",
                   (row["id"], row["workspace_id"], row["title"], now, now, owner_id))
    return row


def list_chat_conversations(workspace_id: str, owner_id: str) -> list[dict[str, str]]:
    with _connect() as db:
        rows = db.execute("""SELECT id,title,created_at,updated_at FROM chat_conversations
          WHERE workspace_id=? AND owner_id=? ORDER BY updated_at DESC, id DESC""", (workspace_id, owner_id)).fetchall()
    return [dict(row) for row in rows]


def get_chat_conversation(conversation_id: str, workspace_id: str, owner_id: str) -> dict[str, str] | None:
    with _connect() as db:
        row = db.execute("""SELECT id,workspace_id,title,created_at,updated_at FROM chat_conversations
          WHERE id=? AND workspace_id=? AND owner_id=?""", (conversation_id, workspace_id, owner_id)).fetchone()
    return dict(row) if row else None


def list_chat_messages(conversation_id: str) -> list[dict[str, str]]:
    with _connect() as db:
        rows = db.execute("""SELECT id,role,content,created_at FROM chat_messages
          WHERE conversation_id=? ORDER BY created_at, id""", (conversation_id,)).fetchall()
    return [dict(row) for row in rows]


def save_chat_turn(conversation_id: str, user_text: str, assistant_text: str) -> dict[str, Any]:
    now = _now()
    user_message = {"id": str(uuid.uuid4()), "role": "user", "content": user_text, "created_at": now}
    assistant_message = {"id": str(uuid.uuid4()), "role": "assistant", "content": assistant_text,
                         "created_at": _now()}
    with _connect() as db:
        row = db.execute("SELECT title FROM chat_conversations WHERE id=?", (conversation_id,)).fetchone()
        if not row:
            raise ValueError("Conversation was not found.")
        db.executemany("INSERT INTO chat_messages(id,conversation_id,role,content,created_at) VALUES(?,?,?,?,?)", [
            (user_message["id"], conversation_id, "user", user_text, user_message["created_at"]),
            (assistant_message["id"], conversation_id, "assistant", assistant_text, assistant_message["created_at"]),
        ])
        title = row["title"]
        if title == "New conversation":
            title = " ".join(user_text.split())[:72] or title
        db.execute("UPDATE chat_conversations SET title=?,updated_at=? WHERE id=?",
                   (title, assistant_message["created_at"], conversation_id))
    return {"user_message": user_message, "assistant_message": assistant_message, "title": title}


def delete_chat_conversation(conversation_id: str, workspace_id: str, owner_id: str) -> bool:
    with _connect() as db:
        changed = db.execute("DELETE FROM chat_conversations WHERE id=? AND workspace_id=? AND owner_id=?",
                             (conversation_id, workspace_id, owner_id)).rowcount
    return bool(changed)


def review_correction(correction_id: str, decision: str, owner_id: str) -> dict[str, Any] | None:
    if decision not in {"approved", "rejected"}:
        raise ValueError("Decision must be approved or rejected.")
    with _connect() as db:
        changed = db.execute("UPDATE corrections SET status=?, reviewed_at=? WHERE id=? AND analysis_id IN (SELECT id FROM analyses WHERE owner_id=?)",
                             (decision, _now(), correction_id, owner_id)).rowcount
        if not changed:
            return None
        row = db.execute("SELECT * FROM corrections WHERE id=?", (correction_id,)).fetchone()
    return {**dict(row), "before": json.loads(row["before_json"]), "after": json.loads(row["after_json"])}


def list_corrections(owner_id: str, status: str | None = None) -> list[dict[str, Any]]:
    with _connect() as db:
        if status is None:
            rows = db.execute("""SELECT c.*, a.patient_id, a.image_json, a.model_json
              FROM corrections c JOIN analyses a ON a.id=c.analysis_id
              WHERE a.owner_id=? ORDER BY c.created_at DESC""", (owner_id,)).fetchall()
        else:
            rows = db.execute("""SELECT c.*, a.patient_id, a.image_json, a.model_json
              FROM corrections c JOIN analyses a ON a.id=c.analysis_id
              WHERE a.owner_id=? AND c.status=? ORDER BY c.created_at DESC""", (owner_id, status)).fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["before"] = json.loads(item.pop("before_json"))
        item["after"] = json.loads(item.pop("after_json"))
        item["image"] = json.loads(item.pop("image_json"))
        item["model"] = json.loads(item.pop("model_json"))
        result.append(item)
    return result


def correction_export(owner_id: str) -> list[dict[str, Any]]:
    return [item for item in list_corrections(owner_id, "approved")]


def cleanup_expired() -> int:
    """Remove analyses at 30 days and patients left without any study."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    patient_cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat(timespec="seconds")
    with _connect() as db:
        changed = db.execute("DELETE FROM analyses WHERE expires_at IS NOT NULL AND expires_at<=?", (now,)).rowcount
        db.execute("DELETE FROM patients WHERE created_at<=? AND NOT EXISTS (SELECT 1 FROM analyses WHERE analyses.patient_id=patients.id)", (patient_cutoff,))
        db.execute("DELETE FROM chat_conversations WHERE updated_at<=?", ((datetime.now(timezone.utc) - timedelta(days=30)).isoformat(timespec="seconds"),))
    return changed
