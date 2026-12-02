import re
from typing import Any

from app.models.schemas import MatchResult, SkillGapItem, SkillGapResponse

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
            names.add(name.strip().casefold())
    return names


def _tokens(value: str) -> set[str]:
    return {
        token.casefold()
        for token in re.findall(r"[a-zA-Z0-9+#.]+", value)
        if len(token) > 1
    }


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
    student_tokens = _tokens(" ".join(student_skills | interests))
    results: list[MatchResult] = []

    for internship in internships:
        required = _skill_names(internship.get("requiredSkills", []))
        preferred = _skill_names(internship.get("preferredSkills", []))
        matched = sorted(student_skills & required)
        missing = sorted(required - student_skills)
        skill_score = len(matched) / len(required) if required else 1.0

        eligibility = internship.get("eligibility") or {}
        eligibility_score = 1.0
        cgpa = student.get("cgpa", student.get("CGPA"))
        if eligibility.get("minCGPA") is not None and (
            not isinstance(cgpa, (int, float)) or cgpa < eligibility["minCGPA"]
        ):
            eligibility_score = 0.0
        branches = eligibility.get("branches") or []
        if branches and student.get("branch") not in branches:
            eligibility_score = 0.0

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
        preference_score = (
            len(student_tokens & description_tokens) / len(student_tokens)
            if student_tokens
            else 0.5
        )
        score = 0.65 * skill_score + 0.2 * eligibility_score + 0.15 * preference_score

        results.append(
            MatchResult(
                internship_id=str(internship.get("_id", internship.get("id", ""))),
                score=round(score * 100, 2),
                matched_skills=matched,
                missing_skills=missing,
                rationale=(
                    f"{len(matched)} of {len(required)} required skills match; "
                    f"eligibility {eligibility_score:.0%}; "
                    f"interest relevance {preference_score:.0%}."
                ),
            )
        )

    return sorted(results, key=lambda result: result.score, reverse=True)
