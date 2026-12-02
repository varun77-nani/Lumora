from pydantic import BaseModel, Field, HttpUrl


class ParseResumeRequest(BaseModel):
    resume_url: HttpUrl
    student_id: str = Field(min_length=1, max_length=128)


class EducationItem(BaseModel):
    institution: str | None = None
    degree: str | None = None
    year: int | None = None


class ExperienceItem(BaseModel):
    company: str | None = None
    role: str | None = None
    summary: str | None = None


class ParsedResume(BaseModel):
    skills: list[str] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    experience: list[ExperienceItem] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0, le=1)
    analysis_version: str


class MatchRequest(BaseModel):
    student: dict
    internships: list[dict]


class MatchResult(BaseModel):
    internship_id: str
    score: float = Field(ge=0, le=100)
    matched_skills: list[str]
    missing_skills: list[str]
    rationale: str


class SkillGapRequest(BaseModel):
    student_skills: list[str]
    required_skills: list[str]


class SkillGapItem(BaseModel):
    name: str
    severity: str


class SkillGapResponse(BaseModel):
    gaps: list[SkillGapItem]
    coverage_pct: float = Field(ge=0, le=100)
