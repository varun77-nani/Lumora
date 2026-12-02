from fastapi import APIRouter

from app.models.schemas import (
    MatchRequest,
    MatchResult,
    ParseResumeRequest,
    ParsedResume,
    SkillGapRequest,
    SkillGapResponse,
)
from app.services.matching import match_internships, skill_gap
from app.services.resume_parser import parse_resume

router = APIRouter()


@router.post("/parse-resume", response_model=ParsedResume)
async def parse_resume_endpoint(payload: ParseResumeRequest) -> ParsedResume:
    return await parse_resume(str(payload.resume_url))


@router.post("/match", response_model=list[MatchResult])
def match_endpoint(payload: MatchRequest) -> list[MatchResult]:
    return match_internships(payload.student, payload.internships)


@router.post("/skill-gap", response_model=SkillGapResponse)
def skill_gap_endpoint(payload: SkillGapRequest) -> SkillGapResponse:
    return skill_gap(payload.student_skills, payload.required_skills)
