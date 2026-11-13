import asyncio
import json
import re

from google import genai
from google.genai import types as gtypes

from . import config

_gemini: genai.Client | None = None


def gemini_ready() -> bool:
    return bool(config.GEMINI_API_KEY)


def openai_ready() -> bool:
    return bool(config.OPENAI_API_KEY)


def _gemini_client() -> genai.Client:
    global _gemini
    if _gemini is None:
        _gemini = genai.Client(api_key=config.GEMINI_API_KEY)
    return _gemini


def parse_json(text: str) -> dict:
    if not text:
        raise ValueError("empty model response")
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start >= 0 and end > start:
            return json.loads(text[start : end + 1])
        raise


async def gemini_json(prompt: str, images: list[tuple[str, bytes]], temperature: float = 0.2) -> dict:
    """Call Gemini with a prompt + images, expecting JSON back."""
    contents: list = [prompt]
    for mime, data in images:
        contents.append(gtypes.Part.from_bytes(data=data, mime_type=mime))
    resp = await asyncio.wait_for(
        _gemini_client().aio.models.generate_content(
            model=config.GEMINI_MODEL,
            contents=contents,
            config=gtypes.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=temperature,
                max_output_tokens=8192,
            ),
        ),
        timeout=config.LLM_TIMEOUT_S,
    )
    return parse_json(resp.text or "")


async def openai_json(system: str, user: str, temperature: float = 0.2) -> dict:
    """Consensus pass. Text-only; findings are already structured."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=config.OPENAI_API_KEY)
    try:
        resp = await asyncio.wait_for(
            client.chat.completions.create(
                model=config.OPENAI_MODEL,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                temperature=temperature,
                response_format={"type": "json_object"},
            ),
            timeout=config.LLM_TIMEOUT_S,
        )
    except Exception:
        resp = await asyncio.wait_for(
            client.chat.completions.create(
                model=config.OPENAI_MODEL,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                temperature=temperature,
            ),
            timeout=config.LLM_TIMEOUT_S,
        )
    return parse_json(resp.choices[0].message.content or "")


async def with_retry(fn, attempts: int = 2):
    last: Exception | None = None
    for i in range(attempts):
        try:
            return await fn()
        except Exception as exc:  # noqa: BLE001 - surfaced to the pipeline
            last = exc
            await asyncio.sleep(0.8 * (i + 1))
    raise last if last else RuntimeError("retry failed")
