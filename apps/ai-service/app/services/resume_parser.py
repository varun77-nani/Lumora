import io
import os
import re
import zipfile

import fitz
import httpx
from docx import Document
from fastapi import HTTPException, status

from app.models.schemas import EducationItem, ExperienceItem, ParsedResume

MAX_RESUME_BYTES = 10 * 1024 * 1024
ANALYSIS_VERSION = "0.1.0"
DEFAULT_SKILLS = {
    "aws", "c", "c++", "c#", "css", "docker", "express", "figma", "git",
    "html", "java", "javascript", "machine learning", "mongodb", "node.js",
    "postgresql", "python", "react", "redis", "sql", "typescript",
}
SKILL_ALIASES = {"js": "javascript", "ts": "typescript", "node": "node.js", "mongo": "mongodb"}


def _allowed_hosts() -> set[str]:
    configured = os.getenv(
        "LUMORA_AI_RESUME_ALLOWED_HOSTS",
        "api.cloudinary.com,res.cloudinary.com",
    )
    return {host.strip().casefold() for host in configured.split(",") if host.strip()}


async def _download(url: str) -> bytes:
    parsed = httpx.URL(url)
    if parsed.scheme != "https" or parsed.host.casefold() not in _allowed_hosts():
        raise HTTPException(status_code=422, detail="Resume URL host is not allowed")

    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            async with client.stream("GET", url) as response:
                response.raise_for_status()
                content_length = response.headers.get("content-length")
                if content_length and int(content_length) > MAX_RESUME_BYTES:
                    raise HTTPException(status_code=413, detail="Resume exceeds the 10 MB limit")
                chunks: list[bytes] = []
                total = 0
                async for chunk in response.aiter_bytes():
                    total += len(chunk)
                    if total > MAX_RESUME_BYTES:
                        raise HTTPException(status_code=413, detail="Resume exceeds the 10 MB limit")
                    chunks.append(chunk)
                return b"".join(chunks)
    except HTTPException:
        raise
    except httpx.HTTPError as error:
        raise HTTPException(status_code=422, detail="Could not retrieve resume") from error


def _extract_text(content: bytes) -> str:
    if content.startswith(b"%PDF-"):
        with fitz.open(stream=content, filetype="pdf") as document:
            return "\n".join(page.get_text() for page in document)
    if zipfile.is_zipfile(io.BytesIO(content)):
        document = Document(io.BytesIO(content))
        return "\n".join(paragraph.text for paragraph in document.paragraphs)
    raise HTTPException(status_code=422, detail="Resume must be a PDF or DOCX file")


def _extract_skills(text: str) -> tuple[list[str], float]:
    normalized = text.casefold()
    found = {skill for skill in DEFAULT_SKILLS if re.search(rf"(?<![\w+#.]){re.escape(skill)}(?![\w+#.])", normalized)}
    for alias, canonical in SKILL_ALIASES.items():
        if re.search(rf"(?<![\w+#.]){re.escape(alias)}(?![\w+#.])", normalized):
            found.add(canonical)
    confidence = min(1.0, len(found) / 8)
    return sorted(found), round(confidence, 3)


async def parse_resume(url: str) -> ParsedResume:
    content = await _download(url)
    text = _extract_text(content)
    skills, confidence = _extract_skills(text)
    degrees = re.findall(r"\b(?:B\.?Tech|B\.?E\.?|B\.?Sc\.?|M\.?Tech|MBA|MCA)\b[^\n]{0,80}", text, re.I)
    roles = re.findall(r"\b(?:Intern|Engineer|Developer|Analyst)\b[^\n]{0,80}", text, re.I)
    keywords = sorted(set(re.findall(r"\b[A-Z][A-Za-z+#.]{2,}\b", text)))[:40]

    return ParsedResume(
        skills=skills,
        education=[EducationItem(degree=value.strip()) for value in degrees[:5]],
        experience=[ExperienceItem(role=value.strip()) for value in roles[:5]],
        keywords=keywords,
        confidence=confidence,
        analysis_version=ANALYSIS_VERSION,
    )
