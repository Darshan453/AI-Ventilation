"""Layer 0: resource store.

Mirrors the shape of the IRIS resource fabric used by the reference system:
typed resources (FacilityProject / MediaAsset / DigitalTwin / AuditEvent) in a
single durable store with an append-only audit log. Swapping this module for an
InterSystems IRIS driver keeps every caller unchanged.
"""

import json
import sqlite3
import threading
import time
import uuid

from . import config

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def _connect() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(config.DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _init(_conn)
    return _conn


def _init(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS resources (
            resource_type TEXT NOT NULL,
            id TEXT PRIMARY KEY,
            project_id TEXT,
            data TEXT NOT NULL,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_resources_type
            ON resources(resource_type, project_id);

        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id TEXT,
            run_id TEXT,
            type TEXT NOT NULL,
            payload TEXT NOT NULL,
            created_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_events_project
            ON events(project_id, id);

        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            status TEXT NOT NULL,
            source TEXT,
            error TEXT,
            created_at REAL NOT NULL,
            finished_at REAL
        );

        CREATE TABLE IF NOT EXISTS audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor TEXT,
            action TEXT,
            detail TEXT,
            created_at REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            geometry TEXT NOT NULL,
            source TEXT NOT NULL,
            license TEXT NOT NULL,
            created_at REAL NOT NULL
        );
        """
    )
    seed_assets(conn)
    conn.commit()


def seed_assets(conn: sqlite3.Connection) -> None:
    from . import assets as library

    now = time.time()
    for row in library.LIBRARY:
        conn.execute(
            "INSERT OR IGNORE INTO assets (id, name, geometry, source, license, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (row["id"], row["name"], row["geometry"], library.SOURCE, library.LICENSE, now),
        )
    conn.execute(
        "UPDATE assets SET source = ?, license = ?",
        (library.SOURCE, library.LICENSE),
    )


def list_assets() -> list[dict]:
    with _lock:
        rows = _connect().execute(
            "SELECT id, name, geometry, source, license FROM assets ORDER BY name"
        ).fetchall()
    return [dict(r) for r in rows]


def init() -> None:
    with _lock:
        _connect()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def put_resource(resource_type: str, rid: str, data: dict, project_id: str | None = None) -> dict:
    now = time.time()
    payload = json.dumps(data)
    with _lock:
        conn = _connect()
        conn.execute(
            """
            INSERT INTO resources (resource_type, id, project_id, data, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
            """,
            (resource_type, rid, project_id, payload, now, now),
        )
        conn.commit()
    return data


def get_resource(rid: str) -> dict | None:
    with _lock:
        row = _connect().execute("SELECT data FROM resources WHERE id = ?", (rid,)).fetchone()
    return json.loads(row["data"]) if row else None


def delete_resource(rid: str) -> None:
    with _lock:
        conn = _connect()
        conn.execute("DELETE FROM resources WHERE id = ?", (rid,))
        conn.commit()


def list_resources(resource_type: str, project_id: str | None = None) -> list[dict]:
    with _lock:
        conn = _connect()
        if project_id:
            rows = conn.execute(
                "SELECT data FROM resources WHERE resource_type = ? AND project_id = ? ORDER BY created_at",
                (resource_type, project_id),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT data FROM resources WHERE resource_type = ? ORDER BY created_at DESC",
                (resource_type,),
            ).fetchall()
    return [json.loads(r["data"]) for r in rows]


def record_event(project_id: str, run_id: str | None, etype: str, payload: dict) -> dict:
    now = time.time()
    with _lock:
        conn = _connect()
        cur = conn.execute(
            "INSERT INTO events (project_id, run_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)",
            (project_id, run_id, etype, json.dumps(payload), now),
        )
        conn.commit()
        return {"id": cur.lastrowid, "project_id": project_id, "run_id": run_id,
                "type": etype, "data": payload, "ts": now}


def list_events(project_id: str, after_id: int = 0) -> list[dict]:
    with _lock:
        rows = _connect().execute(
            "SELECT * FROM events WHERE project_id = ? AND id > ? ORDER BY id LIMIT 500",
            (project_id, after_id),
        ).fetchall()
    return [
        {"id": r["id"], "project_id": r["project_id"], "run_id": r["run_id"],
         "type": r["type"], "data": json.loads(r["payload"]), "ts": r["created_at"]}
        for r in rows
    ]


def create_run(project_id: str) -> dict:
    run = {"id": new_id("run"), "project_id": project_id, "status": "running",
           "source": None, "error": None, "created_at": time.time(), "finished_at": None}
    with _lock:
        conn = _connect()
        conn.execute(
            "INSERT INTO runs (id, project_id, status, created_at) VALUES (?, ?, ?, ?)",
            (run["id"], project_id, "running", run["created_at"]),
        )
        conn.commit()
    return run


def finish_run(run_id: str, status: str, source: str | None = None, error: str | None = None) -> None:
    with _lock:
        conn = _connect()
        conn.execute(
            "UPDATE runs SET status = ?, source = ?, error = ?, finished_at = ? WHERE id = ?",
            (status, source, error, time.time(), run_id),
        )
        conn.commit()


def latest_run(project_id: str) -> dict | None:
    with _lock:
        row = _connect().execute(
            "SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
            (project_id,),
        ).fetchone()
    return dict(row) if row else None


def audit(actor: str, action: str, detail: str) -> None:
    with _lock:
        conn = _connect()
        conn.execute(
            "INSERT INTO audit (actor, action, detail, created_at) VALUES (?, ?, ?, ?)",
            (actor, action, detail, time.time()),
        )
        conn.commit()


def delete_project(project_id: str) -> None:
    with _lock:
        conn = _connect()
        conn.execute("DELETE FROM resources WHERE project_id = ? OR id = ?", (project_id, project_id))
        conn.execute("DELETE FROM events WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM runs WHERE project_id = ?", (project_id,))
        conn.commit()


def reset_stale_runs() -> None:
    """A server restart leaves in-flight runs orphaned; mark them failed on boot."""
    with _lock:
        conn = _connect()
        conn.execute(
            "UPDATE runs SET status = 'failed', error = 'Interrupted by server restart', finished_at = ? "
            "WHERE status = 'running'",
            (time.time(),),
        )
        conn.commit()
    for project in list_resources("FacilityProject"):
        if project.get("status") == "running":
            project["status"] = "draft"
            put_resource("FacilityProject", project["id"], project, project["id"])
