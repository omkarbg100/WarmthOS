from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    requestId: str = Field(min_length=1)


class RankedNgo(BaseModel):
    ngoId: str
    distanceKm: float | None = None
    reasoning: str = ""


class CandidateVolunteer(BaseModel):
    volunteerId: str
    name: str | None = None
    distanceKm: float | None = None


class Recommendation(BaseModel):
    requestId: str
    assistanceType: str
    urgency: str
    priorityScore: float
    reasoning: str
    rankedNgos: list[RankedNgo] = []
    candidateVolunteers: list[CandidateVolunteer] = []
    model: str = "mock-deterministic"


class AssistantRequest(BaseModel):
    question: str = Field(min_length=1)
    context: dict | None = None


class AssistantResponse(BaseModel):
    answer: str
    model: str = "mock-deterministic"
