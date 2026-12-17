import os
from pathlib import Path

from dotenv import load_dotenv

ROOT_ENV = Path(__file__).resolve().parents[4] / ".env" if len(Path(__file__).resolve().parents) > 4 else None
if ROOT_ENV and ROOT_ENV.exists():
    load_dotenv(ROOT_ENV)
load_dotenv()


class Settings:
    def __init__(self) -> None:
        self.app_env = os.getenv("APP_ENV", "local").lower()
        self.is_local = self.app_env != "aws"
        self.ai_mode = os.getenv("AI_MODE", "mock" if self.is_local else "bedrock").lower()
        self.port = int(os.getenv("PORT", os.getenv("AI_PORT", "3003")))
        self.aws_region = os.getenv("AWS_REGION", "us-east-1")
        self.aws_endpoint = os.getenv("AWS_ENDPOINT_URL", "") if self.is_local else ""
        self.bedrock_model_id = os.getenv(
            "BEDROCK_MODEL_ID", "anthropic.claude-3-5-sonnet-20240620-v1:0"
        )
        self.internal_service_secret = os.getenv(
            "INTERNAL_SERVICE_SECRET", "<local-internal-secret>"
        )
        self.relief_service_url = os.getenv("RELIEF_SERVICE_URL", "http://localhost:3002")
        self.auth_service_url = os.getenv("AUTH_SERVICE_URL", "http://localhost:3001")
        self.enable_xray = os.getenv("ENABLE_XRAY", "false").lower() == "true"
        self.log_level = os.getenv("LOG_LEVEL", "info")
        # Guardrails, timeouts, retries, and prompt/tool size limits (P1 hardening).
        self.bedrock_guardrail_id = os.getenv("BEDROCK_GUARDRAIL_ID", "")
        self.bedrock_guardrail_version = os.getenv("BEDROCK_GUARDRAIL_VERSION", "")
        self.request_timeout_seconds = float(os.getenv("AI_REQUEST_TIMEOUT_SECONDS", "20"))
        self.connect_timeout_seconds = float(os.getenv("AI_CONNECT_TIMEOUT_SECONDS", "5"))
        self.max_retries = int(os.getenv("AI_MAX_RETRIES", "2"))
        self.max_prompt_chars = int(os.getenv("AI_MAX_PROMPT_CHARS", "1500"))
        self.max_tool_output_chars = int(os.getenv("AI_MAX_TOOL_OUTPUT_CHARS", "4000"))


settings = Settings()
