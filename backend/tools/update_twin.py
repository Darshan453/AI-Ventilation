"""Replace the twin of an existing project with a rebuilt scene graph.

    python backend/tools/update_twin.py <project_id> <twin.json>
"""

from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app import config  # noqa: E402


def main(pid: str, twin_path: str) -> None:
    scene = json.loads(Path(twin_path).read_text(encoding="utf-8"))
    scene.setdefault("meta", {})["updated_at"] = int(time.time())
    now = time.time()
    conn = sqlite3.connect(config.DB_PATH)
    with conn:
        cur = conn.execute(
            "UPDATE resources SET data=?, updated_at=? WHERE resource_type='DigitalTwin' AND id=?",
            (json.dumps(scene), now, f"twin-{pid}"),
        )
        if cur.rowcount == 0:
            raise SystemExit(f"no twin for {pid}")
        conn.execute(
            "UPDATE resources SET data=json_set(data, '$.ceiling_m', ?), updated_at=? "
            "WHERE resource_type='FacilityProject' AND id=?",
            (scene.get("ceiling_height", 5.5), now, pid),
        )
        conn.execute(
            "INSERT INTO audit(actor,action,detail,created_at) VALUES(?,?,?,?)",
            ("import", "twin.update", f"{pid} from {Path(twin_path).name}", now),
        )
    conn.close()
    print(f"updated {pid}  zones {scene['stats']['zones']}  doors {scene['stats']['openings']}  "
          f"walls {scene['stats']['walls']}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
