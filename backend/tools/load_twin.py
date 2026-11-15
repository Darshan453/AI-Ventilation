"""Load a built twin JSON into the VentTwin store as a new project.

Creates the FacilityProject, uploads the rendered plan image as the floorplan
asset, and writes the DigitalTwin resource directly (the pipeline endpoint only
produces twins through the AI survey).

    python backend/tools/load_twin.py <twin.json> <plan.png> "<project name>"
"""

from __future__ import annotations

import json
import sqlite3
import sys
import time
import uuid
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app import config  # noqa: E402


def main(twin_path: str, plan_png: str, name: str) -> None:
    scene = json.loads(Path(twin_path).read_text(encoding="utf-8"))
    pid = "prj_" + uuid.uuid4().hex[:10]
    now = time.time()

    storage = config.STORAGE_DIR / "projects" / pid
    storage.mkdir(parents=True, exist_ok=True)
    asset_name = f"floorplan_{uuid.uuid4().hex[:10]}.png"
    asset_dest = storage / asset_name
    asset_dest.write_bytes(Path(plan_png).read_bytes())
    asset_id = "ast_" + uuid.uuid4().hex[:12]

    project = {
        "resourceType": "FacilityProject", "id": pid, "name": name,
        "facility_type": "factory", "width_m": 125.5, "ceiling_m": 5.5,
        "status": "ready", "created_at": now,
    }
    asset = {
        "resourceType": "MediaAsset", "id": asset_id, "project_id": pid,
        "kind": "floorplan", "filename": "factory-layout.png",
        "path": f"projects/{pid}/{asset_name}",
        "mime": "image/png", "size": asset_dest.stat().st_size,
        "area_label": "Whole plant", "created_at": now,
    }

    conn = sqlite3.connect(config.DB_PATH)
    with conn:
        update = ("UPDATE resources SET data=?, updated_at=? WHERE resource_type=? AND id=?")
        insert = ("INSERT OR REPLACE INTO resources(resource_type,id,project_id,data,created_at,updated_at) "
                  "VALUES(?,?,?,?,?,?)")
        for rtype, rid, data in (("FacilityProject", pid, project),
                                 ("MediaAsset", asset_id, asset),
                                 ("DigitalTwin", f"twin-{pid}", scene)):
            payload = json.dumps(data)
            cur = conn.execute(update, (payload, now, rtype, rid))
            if cur.rowcount == 0:
                conn.execute(insert, (rtype, rid, pid, payload, now, now))
        conn.execute("INSERT INTO audit(actor,action,detail,created_at) VALUES(?,?,?,?)",
                     ("import", "twin.load", f"{pid} from {Path(twin_path).name}", now))
    conn.close()
    print(f"project {pid}  zones {scene['stats']['zones']}  walls {scene['stats']['walls']}  "
          f"objects {scene['stats']['objects']}")
    print(f"open http://127.0.0.1:3001/projects/{pid}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "BEC Chemicals factory")
