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
    kwargs: dict = dict(
        response_mime_type="application/json",
        temperature=temperature,
        max_output_tokens=32768,
    )
    # Flash models spend the output budget on hidden thinking; a survey JSON is
    # long enough to get truncated mid-object when thinking is left on. Some
    # model variants reject the thinking config, so retry without it.
    kwargs["thinking_config"] = gtypes.ThinkingConfig(thinking_budget=0)

    async def _call(cfg: dict):
        return await asyncio.wait_for(
            _gemini_client().aio.models.generate_content(
                model=config.GEMINI_MODEL,
                contents=contents,
                config=gtypes.GenerateContentConfig(**cfg),
            ),
            timeout=config.LLM_TIMEOUT_S,
        )

    try:
        resp = await _call(kwargs)
    except Exception as exc:
        if "INVALID_ARGUMENT" not in str(exc):
            raise
        kwargs.pop("thinking_config")
        resp = await _call(kwargs)
    reason = resp.candidates[0].finish_reason if resp.candidates else None
    if reason and str(reason).endswith("MAX_TOKENS"):
        raise ValueError(f"gemini output truncated at max_output_tokens ({reason})")
    return parse_json(resp.text or "")


async def openai_json(system: str, user: str, temperature: float = 0.2) -> dict:
    """Consensus pass. Text-only; findings are already structured."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(
        api_key=config.OPENAI_API_KEY,
        base_url=config.OPENAI_BASE_URL or None,
    )
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]
    # Reasoning-style models (gpt-oss on Groq) spend the completion budget on
    # hidden reasoning and return empty content unless effort is capped.
    extra = {"reasoning_effort": "low"}
    try:
        resp = await asyncio.wait_for(
            client.chat.completions.create(
                model=config.OPENAI_MODEL,
                messages=messages,
                temperature=temperature,
                max_tokens=4096,
                response_format={"type": "json_object"},
                extra_body=extra,
            ),
            timeout=config.LLM_TIMEOUT_S,
        )
    except Exception:
        resp = await asyncio.wait_for(
            client.chat.completions.create(
                model=config.OPENAI_MODEL,
                messages=messages,
                temperature=temperature,
                max_tokens=4096,
                extra_body=extra,
            ),
            timeout=config.LLM_TIMEOUT_S,
        )
    text = resp.choices[0].message.content or ""
    if not text:
        raise ValueError(f"empty model response (finish_reason={resp.choices[0].finish_reason})")
    return parse_json(text)


async def with_retry(fn, attempts: int = 2):
    last: Exception | None = None
    for i in range(attempts):
        try:
            return await fn()
        except Exception as exc:  # noqa: BLE001 - surfaced to the pipeline
            last = exc
            msg = str(exc)
            if "413" in msg:  # request larger than the provider's per-minute budget
                raise
            # Rate/quota rejections clear on a slower retry, not a 1 s one.
            delay = 20.0 if ("429" in msg or "RESOURCE_EXHAUSTED" in msg or "TPM" in msg) else 0.8 * (i + 1)
            await asyncio.sleep(delay)
    raise last if last else RuntimeError("retry failed")
