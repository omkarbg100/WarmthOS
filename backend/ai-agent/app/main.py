from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import agents
from .config import settings
from .schemas import AnalyzeRequest, AssistantRequest, AssistantResponse, Recommendation

if settings.enable_xray:
    try:  # pragma: no cover - tracing is best-effort
        from aws_xray_sdk.core import patch_all, xray_recorder

        xray_recorder.configure(service="ai-agent")
        patch_all()
    except Exception:  # noqa: BLE001
        pass

app = FastAPI(title="WarmthOS AI Agent", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def verify_internal(x_internal_secret: str = Header(default="")) -> None:
    if not settings.internal_service_secret or x_internal_secret != settings.internal_service_secret:
        raise HTTPException(status_code=403, detail="Invalid internal secret")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "ai-agent",
        "appEnv": settings.app_env,
        "aiMode": settings.ai_mode,
    }


@app.post(
    "/api/ai/analyze-request",
    response_model=Recommendation,
    dependencies=[Depends(verify_internal)],
)
async def analyze_request(payload: AnalyzeRequest) -> Recommendation:
    try:
        return await agents.analyze(payload.requestId)
    except agents.RequestNotFound:
        raise HTTPException(status_code=404, detail="Relief request not found")


@app.post(
    "/api/ai/assistant",
    response_model=AssistantResponse,
    dependencies=[Depends(verify_internal)],
)
async def assistant(payload: AssistantRequest) -> AssistantResponse:
    return await agents.assistant(payload.question, payload.context)
