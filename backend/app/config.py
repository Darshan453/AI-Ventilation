import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _sanitize_no_proxy() -> None:
    """httpx (used by the Gemini/OpenAI SDKs) rejects bracketed IPv6 entries in
    NO_PROXY such as "[::1]". Normalize them so client construction cannot blow up
    on otherwise valid proxy environments."""
    for key in ("NO_PROXY", "no_proxy"):
        value = os.environ.get(key)
        if not value:
            continue
        parts = []
        for part in value.split(","):
            part = part.strip()
            if part.startswith("[") and part.endswith("]"):
                part = part[1:-1]
            if part:
                parts.append(part)
        os.environ[key] = ",".join(parts)


_sanitize_no_proxy()

DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
STORAGE_DIR = Path(os.getenv("STORAGE_DIR", BASE_DIR / "storage"))
DB_PATH = Path(os.getenv("DB_PATH", DATA_DIR / "venttwin.sqlite3"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4.1")
# Any OpenAI-compatible endpoint (Groq, vLLM, Ollama) can drive the consensus pass.
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "").strip()

# "procedural" builds the twin from the fused scene graph.
# "atlas" uses the World Labs Atlas Developer API for a metric Gaussian splat.
WORLD_MODEL_PROVIDER = os.getenv("WORLD_MODEL_PROVIDER", "procedural").strip().lower()
WORLD_LABS_API_KEY = os.getenv("WORLD_LABS_API_KEY", "").strip()

ATLAS_API_BASE = os.getenv("ATLAS_API_BASE", "https://api.atlas.worldlabs.ai/api/v2").rstrip("/")
ATLAS_TARGET_RESOLUTION = (
    int(os.getenv("ATLAS_TARGET_WIDTH", "1280")),
    int(os.getenv("ATLAS_TARGET_HEIGHT", "720")),
)
ATLAS_MAX_FRAMES = int(os.getenv("ATLAS_MAX_FRAMES", "32"))
ATLAS_REFINE_POSES = os.getenv("ATLAS_REFINE_POSES", "true").strip().lower() in {"1", "true", "yes"}
ATLAS_AUTO_SPLATS = os.getenv("ATLAS_AUTO_SPLATS", "false").strip().lower() in {"1", "true", "yes"}
ATLAS_SPLAT_REFINE = os.getenv("ATLAS_SPLAT_REFINE", "false").strip().lower() in {"1", "true", "yes"}
ATLAS_SPLAT_TIMEOUT_S = float(os.getenv("ATLAS_SPLAT_TIMEOUT_S", "3600"))
ATLAS_POSE_TIMEOUT_S = float(os.getenv("ATLAS_POSE_TIMEOUT_S", "900"))
# Video walkthroughs are cut into doorway zones. Each zone is reconstructed on
# its own, so one clip can span several rooms. A draft splat costs ~500 credits
# per zone; the budget defaults to 0 so zone splats never submit silently.
VIDEO_MAX_SECONDS_PER_ZONE = float(os.getenv("VIDEO_MAX_SECONDS_PER_ZONE", "45"))
VIDEO_FRAMES_PER_ZONE = int(os.getenv("VIDEO_FRAMES_PER_ZONE", "18"))
MAX_VIDEO_BYTES = int(os.getenv("MAX_VIDEO_BYTES", str(1024 * 1024 * 1024)))
ATLAS_ZONE_SPLAT_BUDGET = int(os.getenv("ATLAS_ZONE_SPLAT_BUDGET", "0"))

# Cloudflare R2 (used by the Marble provider; procedural mode stores locally)
R2_ACCOUNT_ID = os.getenv("R2_ACCOUNT_ID", "")
R2_BUCKET = os.getenv("R2_BUCKET", "")
R2_ACCESS_KEY_ID = os.getenv("R2_ACCESS_KEY_ID", "")
R2_SECRET_ACCESS_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "")

LLM_TIMEOUT_S = float(os.getenv("LLM_TIMEOUT_S", "180"))
MAX_PHOTO_BYTES = int(os.getenv("MAX_PHOTO_BYTES", str(20 * 1024 * 1024)))
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]

WORLDS_DIR = STORAGE_DIR / "worlds"

for d in (DATA_DIR, STORAGE_DIR, STORAGE_DIR / "projects", WORLDS_DIR):
    d.mkdir(parents=True, exist_ok=True)
