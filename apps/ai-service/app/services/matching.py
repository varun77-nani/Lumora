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
            normalized = name.strip().casefold()
            names.add(SKILL_ALIASES.get(normalized, normalized))
    return names


def _tokens(value: str) -> set[str]:
    stopwords = {"and", "the", "with", "for", "using", "from", "your", "our", "will", "work", "experience"}
    return {
        token.casefold()
        for token in re.findall(r"[a-zA-Z0-9+#.]+", value)
        if len(token) > 2 and token.casefold() not in stopwords
    }


def _degree_key(value: str) -> str:
    key = re.sub(r"[^a-z0-9]", "", value.casefold())
    return {
        "bacheloroftechnology": "btech", "btech": "btech",
        "bachelorofengineering": "be", "be": "be",
        "bachelorofscience": "bsc", "bsc": "bsc",
        "masteroftechnology": "mtech", "mtech": "mtech",
        "masterofscience": "msc", "msc": "msc",
        "masterofbusinessadministration": "mba",
        "masterofcomputerapplications": "mca",
    }.get(key, key)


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
    experience = (
        student.get("experience", []) + student.get("certifications", [])
        + parsed.get("experience", []) + parsed.get("projects", []) + parsed.get("certifications", [])
    )
    experience_tokens = _tokens(" ".join(
        str(item.get(field) or "")
        for item in experience if isinstance(item, dict)
        for field in ("role", "summary", "name", "description")
    ))
    modes = _skill_names(student.get("preferredModes", []))
    locations = _skill_names(student.get("preferredLocations", []))
    results: list[MatchResult] = []

    for internship in internships:
        required = _skill_names(internship.get("requiredSkills", []))
        preferred = _skill_names(internship.get("preferredSkills", []))
        matched = sorted(student_skills & required)
        missing = sorted(required - student_skills)
        eligibility = internship.get("eligibility") or {}
        cgpa = student.get("cgpa", student.get("CGPA"))
        if eligibility.get("minCGPA") is not None and isinstance(cgpa, (int, float)) and cgpa < eligibility["minCGPA"]:
            continue
        branches = eligibility.get("branches") or []
        if branches and student.get("branch") and student["branch"].strip().casefold() not in {str(branch).strip().casefold() for branch in branches}:
            continue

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
        if degrees:
            eligible_degrees = {_degree_key(value) for value in degrees}
            degree = student.get("degree")
            if isinstance(degree, str) and degree.strip():
                degree_matches = _degree_key(degree) in eligible_degrees
                components.append((15, float(degree_matches)))
                reasons.append("profile degree " + ("matches" if degree_matches else "does not match listed degrees; verify equivalence"))
            else:
                extracted = [
                    item.get("degree") for item in parsed.get("education", [])
                    if isinstance(item, dict) and isinstance(item.get("degree"), str) and item.get("degree").strip()
                ]
                if extracted and any(_degree_key(value) in eligible_degrees for value in extracted):
                    reasons.append("resume suggests a matching degree; verify in your profile")
                elif extracted:
                    reasons.append("resume degree needs verification against listed degrees")
                else:
                    reasons.append("degree information is missing")
        if branches:
            reasons.append("profile branch matches" if student.get("branch") else "branch information is missing")
        if eligibility.get("minCGPA") is not None:
            reasons.append("profile CGPA meets minimum" if isinstance(cgpa, (int, float)) else "CGPA information is missing")
        if required:
            components.append((55, len(matched) / len(required)))
            reasons.append(f"{len(matched)} of {len(required)} required skills match")
        if preferred:
            preferred_matches = student_skills & preferred
            components.append((15, len(preferred_matches) / len(preferred)))
            reasons.append(f"{len(preferred_matches)} of {len(preferred)} preferred skills match")
        interest_tokens = _tokens(" ".join(interests))
        if interest_tokens:
            overlap = interest_tokens & description_tokens
            components.append((15, len(overlap) / len(interest_tokens)))
            reasons.append("interest terms: " + (", ".join(sorted(overlap)) if overlap else "none matched"))
        if experience_tokens:
            overlap = experience_tokens & description_tokens
            components.append((10, min(len(overlap) / 5, 1)))
            reasons.append("experience/project/certification terms: " + (", ".join(sorted(overlap)[:5]) if overlap else "none matched"))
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
