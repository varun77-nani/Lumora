import re
from typing import Any

from app.models.schemas import MatchResult, SkillGapItem, SkillGapResponse
from app.services.resume_parser import SKILL_ALIASES

HIGH_IMPACT_SKILLS = {
    "python",
    "javascript",
    "typescript",
    "react",
    "node.js",
    "mongodb",
    "sql",
    "docker",
    "aws",
}


def _skill_names(values: list[Any]) -> set[str]:
    names: set[str] = set()
    for value in values:
        name = value.get("name", "") if isinstance(value, dict) else value
        if isinstance(name, str) and name.strip():
            normalized = re.sub(r"\s+", " ", name.strip().casefold()).rstrip(".")
            for pattern, canonical in (
                (r"react[.\s-]*js", "react"), (r"node[.\s-]*js", "node.js"),
                (r"express[.\s-]*js", "express"), (r"mongo[.\s-]*db", "mongodb"),
            ):
                if re.fullmatch(pattern, normalized):
                    normalized = canonical
                    break
            names.add(SKILL_ALIASES.get(normalized, normalized))
    return names


def _tokens(value: str) -> set[str]:
    stopwords = {"and", "the", "with", "for", "using", "from", "your", "our", "will", "work", "experience"}
    return {
        SKILL_ALIASES.get(token.casefold().rstrip("."), token.casefold().rstrip("."))
        for token in re.findall(r"[a-zA-Z0-9+#.]+", value)
        if len(token) > 2 and token.casefold() not in stopwords
    }


def _degree_key(value: str) -> str:
    key = re.sub(r"[^a-z0-9]", "", value.casefold())
    return {
        "bacheloroftechnology": "beng", "btech": "beng",
        "bachelorofengineering": "beng", "be": "beng",
        "bachelorofscience": "bsc", "bsc": "bsc",
        "masteroftechnology": "mtech", "mtech": "mtech",
        "masterofscience": "msc", "msc": "msc",
        "masterofbusinessadministration": "mba",
        "masterofcomputerapplications": "mca",
    }.get(key, key)


def _branch_key(value: str) -> str:
    key = re.sub(r"[^a-z0-9]", "", value.casefold())
    return {
        "cse": "computerscience", "cs": "computerscience",
        "computerscienceengineering": "computerscience",
        "computerscienceandengineering": "computerscience",
        "it": "informationtechnology",
    }.get(key, key)


def _resume_values(parsed: dict, field: str) -> list:
    return [item[field] for item in parsed.get("education", [])
            if isinstance(item, dict) and item.get(field) is not None]


def _evidence_tokens(items: list, blocked: set[str]) -> set[str]:
    text = " ".join(
        str(item.get(field) or "")
        for item in items if isinstance(item, dict)
        for field in ("role", "summary", "name", "description", "technologies")
    )
    return _tokens(text) - blocked


def skill_gap(student_skills: list[str], required_skills: list[str]) -> SkillGapResponse:
    student = _skill_names(student_skills)
    required = _skill_names(required_skills)
    missing = sorted(required - student)
    coverage = len(required & student) / len(required) * 100 if required else 100.0
    gaps = [
        SkillGapItem(
            name=skill,
            severity="high" if skill in HIGH_IMPACT_SKILLS else "medium",
        )
        for skill in missing
    ]
    return SkillGapResponse(gaps=gaps, coverage_pct=round(coverage, 2))


def match_internships(student: dict, internships: list[dict]) -> list[MatchResult]:
    student_skills = _skill_names(student.get("skills", []))
    interests = _skill_names(student.get("interests", []))
    parsed = student.get("resumeParsed") or {}
    ignored = _skill_names(student.get("ignoredResumeSkills", [])) - _skill_names(student.get("manualSkills", []))
    blocked = _tokens(" ".join(ignored))
    experience_tokens = _evidence_tokens(
        student.get("experience", []) + parsed.get("experience", []) + parsed.get("projects", []), blocked
    ) | (_tokens(" ".join(parsed.get("achievements", []))) - blocked)
    certification_tokens = _evidence_tokens(
        student.get("certifications", []) + parsed.get("certifications", []), blocked
    )
    modes = _skill_names(student.get("preferredModes", []))
    locations = _skill_names(student.get("preferredLocations", []))
    results: list[MatchResult] = []

    for internship in internships:
        required = _skill_names(internship.get("requiredSkills", []))
        preferred = _skill_names(internship.get("preferredSkills", []))
        matched = sorted(student_skills & required)
        missing = sorted(required - student_skills)
        eligibility = internship.get("eligibility") or {}
        description_tokens = _tokens(
            " ".join(
                [
                    str(internship.get("title", "")),
                    str(internship.get("domain", "")),
                    str(internship.get("description", "")),
                    " ".join(required | preferred),
                ]
            )
        )
        components: list[tuple[float, float]] = []
        reasons = []
        degrees = [value for value in (eligibility.get("degrees") or []) if isinstance(value, str) and value.strip()]
        branches = [value for value in (eligibility.get("branches") or []) if isinstance(value, str) and value.strip()]
        education_scores: list[float] = []
        excluded = False
        for field, options, key_fn in (("degree", degrees, _degree_key), ("branch", branches, _branch_key)):
            if not options:
                continue
            allowed = {key_fn(value) for value in options}
            extracted = {key_fn(value) for value in _resume_values(parsed, field) if isinstance(value, str) and value.strip()}
            manual = student.get(field)
            manual_key = key_fn(manual) if isinstance(manual, str) and manual.strip() else None
            if extracted & allowed:
                education_scores.append(1)
                reasons.append(f"resume {field} matches listed requirements; verify extracted details")
            elif extracted:
                reasons.append(f"resume {field} needs verification against listed requirements")
            elif manual_key:
                if manual_key in allowed:
                    education_scores.append(1)
                    reasons.append(f"profile {field} matches")
                elif field == "degree" and manual_key in {"beng", "bsc", "mtech", "msc", "mba", "mca"} and allowed <= {"beng", "bsc", "mtech", "msc", "mba", "mca"}:
                    excluded = True
                elif field == "branch":
                    excluded = True
                else:
                    reasons.append(f"profile {field} needs verification against listed requirements")
            else:
                reasons.append(f"{field} information is missing")
        if excluded:
            continue
        cgpa = student.get("cgpa", student.get("CGPA"))
        grades = []
        raw_grades = _resume_values(parsed, "grade")
        for grade in raw_grades:
            if isinstance(grade, str):
                found = re.fullmatch(r"\s*(?:CGPA|GPA)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*/\s*10\s*", grade, re.I)
                if found and float(found.group(1)) <= 10:
                    grades.append(float(found.group(1)))
        min_cgpa = eligibility.get("minCGPA")
        if min_cgpa is not None:
            if grades:
                if max(grades) >= min_cgpa:
                    education_scores.append(1)
                    reasons.append("resume CGPA meets minimum; verify extracted details")
                else:
                    reasons.append("resume CGPA needs verification against minimum")
            elif raw_grades:
                reasons.append("resume grade scale needs verification against minimum CGPA")
            elif isinstance(cgpa, (int, float)) and not isinstance(cgpa, bool):
                if cgpa < min_cgpa:
                    continue
                education_scores.append(1)
                reasons.append("profile CGPA meets minimum")
            else:
                reasons.append("CGPA information is missing or uses an unknown scale")
        years = eligibility.get("graduationYears") or []
        if years:
            extracted_years = {year for year in _resume_values(parsed, "year") if isinstance(year, int)}
            manual_year = student.get("graduationYear")
            if extracted_years:
                if extracted_years.intersection(years):
                    education_scores.append(1)
                    reasons.append("resume graduation year matches; verify extracted details")
                else:
                    reasons.append("resume graduation year needs verification")
            elif isinstance(manual_year, int) and not isinstance(manual_year, bool):
                if manual_year not in years:
                    continue
                education_scores.append(1)
                reasons.append("profile graduation year matches")
            else:
                reasons.append("graduation year is missing")
        if education_scores:
            components.append((20, sum(education_scores) / len(education_scores)))
        if required and student_skills:
            components.append((30 if preferred else 40, len(matched) / len(required)))
            reasons.append(f"{len(matched)} of {len(required)} required skills match")
        elif required:
            reasons.append("no candidate skills available to compare")
        if preferred and student_skills:
            preferred_matches = student_skills & preferred
            components.append((10 if required else 40, len(preferred_matches) / len(preferred)))
            reasons.append(f"{len(preferred_matches)} of {len(preferred)} preferred skills match")
        interest_tokens = _tokens(" ".join(interests)) - blocked
        if interest_tokens:
            overlap = interest_tokens & description_tokens
            components.append((10, len(overlap) / len(interest_tokens)))
            reasons.append("interest terms: " + (", ".join(sorted(overlap)) if overlap else "none matched"))
        if experience_tokens:
            overlap = experience_tokens & description_tokens
            components.append((15, min(len(overlap) / 5, 1)))
            reasons.append("experience/project/achievement terms: " + (", ".join(sorted(overlap)[:5]) if overlap else "none matched"))
        if certification_tokens:
            overlap = certification_tokens & description_tokens
            components.append((5, min(len(overlap) / 3, 1)))
            reasons.append("certification terms: " + (", ".join(sorted(overlap)[:3]) if overlap else "none matched"))
        if modes and internship.get("mode"):
            matches_mode = str(internship["mode"]).casefold() in modes
            components.append((5, float(matches_mode)))
            reasons.append("work arrangement " + ("matches" if matches_mode else "differs"))
        if locations and internship.get("location"):
            matches_location = str(internship["location"]).strip().casefold() in locations
            components.append((5, float(matches_location)))
            reasons.append("location " + ("matches" if matches_location else "differs"))
        total_weight = sum(weight for weight, _ in components)
        score = sum(weight * value for weight, value in components) / total_weight if total_weight else 0

        results.append(
            MatchResult(
                internship_id=str(internship.get("_id", internship.get("id", ""))),
                score=round(score * 100, 2),
                matched_skills=matched,
                missing_skills=missing,
                rationale="; ".join(reasons) + "." if reasons else "Not enough comparable profile or internship information.",
            )
        )

    return sorted(results, key=lambda result: result.score, reverse=True)
