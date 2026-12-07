import logging
import os
import re
from functools import lru_cache

import fitz
import httpx
from fastapi import HTTPException, status

from app.models.schemas import CertificationItem, EducationItem, ExperienceItem, ParsedResume, ProjectItem

logging.getLogger("httpx").setLevel(logging.WARNING)

MAX_RESUME_BYTES = 10 * 1024 * 1024
ANALYSIS_VERSION = "0.3.0"
MAX_RESUME_PAGES = 20
DEFAULT_SKILLS = {
    "aws", "c", "c++", "c#", "css", "docker", "express", "figma", "git",
    "html", "java", "javascript", "machine learning", "mongodb", "node.js",
    "postgresql", "python", "react", "redis", "sql", "typescript",
}
SKILL_ALIASES = {
    "js": "javascript", "ts": "typescript", "node": "node.js", "nodejs": "node.js",
    "react.js": "react", "reactjs": "react", "express.js": "express",
    "mongo": "mongodb", "postgres": "postgresql",
}

SECTION_NAMES = {
    "summary": "summary", "profile": "summary", "professional summary": "summary",
    "education": "education", "academic background": "education",
    "experience": "experience", "work experience": "experience",
    "professional experience": "experience", "internships": "experience",
    "projects": "projects", "personal projects": "projects",
    "certifications": "certifications", "certificates": "certifications",
    "skills": "skills", "technical skills": "skills", "soft skills": "skills", "technologies": "skills",
    "interests": "interests", "areas of interest": "interests",
    "achievements": "achievements", "awards": "achievements", "honors and awards": "achievements",
}


def _allowed_hosts() -> set[str]:
    configured = os.getenv(
        "LUMORA_AI_RESUME_ALLOWED_HOSTS",
        "api.cloudinary.com,res.cloudinary.com",
    )
    return {host.strip().casefold() for host in configured.split(",") if host.strip()}


async def _download(url: str) -> bytes:
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            target = httpx.URL(url)
            for redirects in range(4):
                if target.scheme != "https" or not target.host or target.host.casefold() not in _allowed_hosts() or target.port not in (None, 443) or target.username or target.password:
                    raise HTTPException(status_code=422, detail="Resume URL host is not allowed")
                async with client.stream("GET", target) as response:
                    if response.status_code in (301, 302, 303, 307, 308):
                        location = response.headers.get("location")
                        if not location or redirects == 3:
                            raise HTTPException(status_code=422, detail="Could not retrieve resume")
                        target = target.join(location)
                        continue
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
    except httpx.HTTPStatusError as error:
        if error.response.status_code in (401, 403):
            raise HTTPException(status_code=422, detail="Private resume access was rejected by storage") from error
        if error.response.status_code == 404:
            raise HTTPException(status_code=422, detail="Private resume was not found in storage") from error
        raise HTTPException(status_code=422, detail="Could not retrieve resume") from error
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=422, detail="Private resume retrieval timed out") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=422, detail="Could not retrieve resume") from error


def _extract_text(content: bytes) -> str:
    if content.startswith(b"%PDF-"):
        try:
            with fitz.open(stream=content, filetype="pdf") as document:
                if document.is_encrypted:
                    raise HTTPException(status_code=422, detail="Password-protected resumes cannot be analyzed")
                if len(document) > MAX_RESUME_PAGES:
                    raise HTTPException(status_code=422, detail="Resume exceeds the 20 page limit")
                pages = []
                for page in document:
                    text = page.get_text()
                    if not text.strip() and page.get_images():
                        if page.rect.width > 2000 or page.rect.height > 2000:
                            raise HTTPException(status_code=422, detail="Scanned resume page is too large to analyze")
                        try:
                            text = page.get_text(textpage=page.get_textpage_ocr(language="eng", dpi=150, full=True))
                        except RuntimeError as error:
                            raise HTTPException(status_code=422, detail="Scanned resume could not be read; OCR is unavailable or failed") from error
                    pages.append(text)
                text = "\n".join(pages)
        except HTTPException:
            raise
        except (RuntimeError, ValueError) as error:
            raise HTTPException(status_code=422, detail="Resume PDF is malformed or unreadable") from error
        if not text.strip():
            raise HTTPException(status_code=422, detail="No readable text was found in the resume")
        return text[:100_000]
    raise HTTPException(status_code=422, detail="Resume must be a PDF file")


def _extract_skills(text: str) -> tuple[list[str], float]:
    normalized = text.casefold()
    found = {skill for skill in DEFAULT_SKILLS if re.search(rf"(?<![\w+#.]){re.escape(skill)}(?![\w+#.])", normalized)}
    for alias, canonical in SKILL_ALIASES.items():
        if re.search(rf"(?<![\w+#.]){re.escape(alias)}(?![\w+#.])", normalized):
            found.add(canonical)
    confidence = min(1.0, len(found) / 8)
    return sorted(found), round(confidence, 3)


def _sections(text: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current = ""
    for raw in text.splitlines():
        line = raw.strip().strip("•").strip()
        if not line:
            continue
        heading = line.rstrip(":").strip().casefold()
        if heading in SECTION_NAMES:
            current = SECTION_NAMES[heading]
        elif current:
            sections.setdefault(current, []).append(line[:1000])
    return sections


def _labeled_value(line: str, labels: str) -> str | None:
    match = re.match(rf"^(?:{labels})\s*:\s*(.+)$", line, re.I)
    return match.group(1).strip() if match else None


def _parse_text(text: str) -> ParsedResume:
    skills, confidence = _extract_skills(text)
    sections = _sections(text)
    for line in sections.get("skills", []):
        value = re.sub(r"^[A-Za-z &/-]{1,40}:\s*", "", line)
        for item in re.split(r"[,;|•]", value):
            name = item.strip().casefold()
            if 1 <= len(name) <= 100:
                skills.append(SKILL_ALIASES.get(name, name))
    skills = sorted(set(skills))[:200]
    interests = []
    for line in sections.get("interests", []):
        interests.extend(item.strip() for item in re.split(r"[,;|•]", line) if 0 < len(item.strip()) <= 100)
    email = re.search(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", text, re.I)
    phone = next((match for match in re.finditer(
        r"(?<!\w)(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{2,4}(?!\w)", text
    ) if 10 <= len(re.sub(r"\D", "", match.group(0))) <= 15), None)
    name = re.search(r"(?im)^\s*(?:full\s+name|name)\s*:\s*([^\n]{2,120})", text)
    education = []
    for line in sections.get("education", [])[:20]:
        degree = re.search(r"\b(?:B\.?Tech|B\.?E\.?|B\.?Sc\.?|M\.?Tech|M\.?Sc\.?|MBA|MCA|Bachelor of (?:Technology|Engineering|Science)|Master of (?:Technology|Engineering|Science))\b", line, re.I)
        branch = re.search(r"\b(?:in|speciali[sz]ation)\s+([A-Za-z][A-Za-z &/-]{1,100})(?=\s*[,|;]|\s*$)", line[degree.end():], re.I) if degree else None
        year = re.search(r"\b(?:graduation|graduated|graduating)\s*(?:year)?\s*[:\-]?\s*((?:19|20)\d{2})\b", line, re.I)
        grade = re.search(r"\b(?:CGPA|GPA|percentage)\s*[:\-]?\s*[\d.]+(?:\s*/\s*10|%)?", line, re.I)
        education.append(EducationItem(
            institution=_labeled_value(line, "institution|college|university"),
            degree=_labeled_value(line, "degree") or (degree.group(0) if degree else None),
            branch=_labeled_value(line, "branch|specialization|specialisation") or (branch.group(1).strip() if branch else None),
            year=int(year.group(1)) if year else None,
            grade=grade.group(0) if grade else None,
            description=line,
        ))
    keywords = sorted({word for word in re.findall(r"\b[A-Z][A-Za-z+#.]{2,}\b", text) if len(word) <= 100})[:40]
    return ParsedResume(
        full_name=name.group(1).strip() if name else None,
        email=email.group(0) if email else None,
        phone=phone.group(0).strip() if phone else None,
        professional_summary="\n".join(sections.get("summary", []))[:4000] or None,
        skills=skills,
        interests=list(dict.fromkeys(interests))[:50],
        achievements=sections.get("achievements", [])[:30],
        education=education,
        experience=[ExperienceItem(
            company=_labeled_value(line, "company|organization|organisation|employer"),
            role=_labeled_value(line, "role|position|job title"),
            duration=_labeled_value(line, "duration"),
            summary=line,
        ) for line in sections.get("experience", [])[:30]],
        projects=[ProjectItem(
            name=_labeled_value(line, "project|project name"),
            description=line,
            technologies=_extract_skills(line)[0],
        ) for line in sections.get("projects", [])[:30]],
        certifications=[CertificationItem(name=line) for line in sections.get("certifications", [])[:30]],
        keywords=keywords,
        confidence=confidence,
        analysis_version=ANALYSIS_VERSION,
    )


@lru_cache(maxsize=1)
def _load_nlp():
    import spacy
    return spacy.load(os.getenv("LUMORA_NLP_MODEL", "en_core_web_sm"), disable=["parser", "lemmatizer"])


def _enrich_with_nlp(text: str, result: ParsedResume) -> None:
    sections = _sections(text)
    header = []
    for raw in text.splitlines():
        line = raw.strip()
        if line.rstrip(":").casefold() in SECTION_NAMES:
            break
        if line:
            header.append(line[:1000])
        if len(header) == 5:
            break
    lines = (
        header + sections.get("education", [])[:20] + sections.get("experience", [])[:30]
        + sections.get("skills", [])[:30]
    )
    documents = list(_load_nlp().pipe(lines, batch_size=32))
    cursor = 0
    header_docs = documents[cursor:cursor + len(header)]
    cursor += len(header)
    if not result.full_name:
        result.full_name = next((
            entity.text for doc in header_docs for entity in doc.ents
            if entity.label_ == "PERSON" and entity.text.strip() == doc.text.strip()
        ), None)
    for item in result.education:
        doc = documents[cursor]
        cursor += 1
        if not item.institution:
            item.institution = next((
                entity.text for entity in doc.ents
                if entity.label_ == "ORG" and entity.text.strip() == doc.text.strip()
            ), None)
    for item in result.experience:
        doc = documents[cursor]
        cursor += 1
        if not item.company:
            item.company = next((
                entity.text for entity in doc.ents
                if entity.label_ == "ORG" and re.search(r"\b(?:at|employed by)\s+$", doc.text[:entity.start_char], re.I)
            ), None)
    skills = set(result.skills)
    for doc in documents[cursor:]:
        for entity in doc.ents:
            if entity.label_ in {"PRODUCT", "LANGUAGE"} and len(entity.text) <= 100:
                name = entity.text.strip().casefold()
                if name:
                    skills.add(SKILL_ALIASES.get(name, name))
    result.skills = sorted(skills)[:200]


def analyze_text(text: str) -> ParsedResume:
    result = _parse_text(text)
    provider = os.getenv("LUMORA_NLP_PROVIDER", "spacy").strip().casefold()
    if provider == "rules":
        return result
    if provider != "spacy":
        raise HTTPException(status_code=503, detail="Invalid NLP provider configuration")
    try:
        _enrich_with_nlp(text, result)
    except (ImportError, OSError, RuntimeError) as error:
        logging.getLogger(__name__).warning("Local NLP model unavailable; using rule-based extraction (%s)", type(error).__name__)
        result = _parse_text(text)
        result.analysis_warnings.append("Local NLP model unavailable; rule-based extraction was used.")
        return result
    result.analysis_method = "spacy"
    return result


async def parse_resume(url: str) -> ParsedResume:
    return analyze_text(_extract_text(await _download(url)))
