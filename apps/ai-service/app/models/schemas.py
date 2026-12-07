from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


class ParseResumeRequest(BaseModel):
    resume_url: HttpUrl
    student_id: str = Field(min_length=1, max_length=128)


class EducationItem(BaseModel):
    institution: str | None = None
    degree: str | None = None
    branch: str | None = None
    year: int | None = None
    grade: str | None = None
    description: str | None = None


class ExperienceItem(BaseModel):
    company: str | None = None
    role: str | None = None
    duration: str | None = None
    summary: str | None = None


class ProjectItem(BaseModel):
    name: str | None = None
    description: str | None = None
    technologies: list[str] = Field(default_factory=list)


class CertificationItem(BaseModel):
    name: str
    issuer: str | None = None
    date: str | None = None


class ParsedResume(BaseModel):
    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    professional_summary: str | None = None
    skills: list[str] = Field(default_factory=list)
    interests: list[str] = Field(default_factory=list, max_length=50)
    achievements: list[str] = Field(default_factory=list, max_length=30)
    education: list[EducationItem] = Field(default_factory=list)
    experience: list[ExperienceItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    certifications: list[CertificationItem] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0, le=1)
    analysis_version: str
    analysis_method: Literal["rules", "spacy"] = "rules"
    analysis_warnings: list[str] = Field(default_factory=list, max_length=10)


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
