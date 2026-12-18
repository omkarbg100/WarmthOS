from fastapi.testclient import TestClient

from app import agents, tools
from app.config import settings
from app.main import app

settings.ai_mode = "mock"
settings.internal_service_secret = "test-internal"

client = TestClient(app)


def _sample_request():
    return {
        "requestId": "req_1",
        "region": "Delhi",
        "assistanceType": "BLANKETS",
        "quantity": 3,
        "urgency": "HIGH",
        "latitude": 28.61,
        "longitude": 77.20,
    }


def test_health():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["service"] == "ai-agent"


def test_analyze_requires_secret():
    resp = client.post("/api/ai/analyze-request", json={"requestId": "req_1"})
    assert resp.status_code == 403


def test_analyze_returns_recommendation(monkeypatch):
    async def fake_request(_request_id):
        return _sample_request()

    async def fake_inventory(_region, _category):
        return {"totals": {"BLANKETS": {"available": 50}}}

    async def fake_ngos(_lat, _lon, _region, _category):
        return [
            {"ngoId": "ngo_1", "name": "Warm Hands", "distanceKm": 4.2},
            {"ngoId": "ngo_2", "name": "Safe Nights", "distanceKm": 9.1},
        ]

    async def fake_volunteers(_region):
        return [{"volunteerId": "vol_1", "name": "Asha"}]

    monkeypatch.setattr(tools, "get_relief_request", fake_request)
    monkeypatch.setattr(tools, "get_regional_inventory", fake_inventory)
    monkeypatch.setattr(tools, "find_eligible_ngos", fake_ngos)
    monkeypatch.setattr(tools, "find_available_volunteers", fake_volunteers)

    resp = client.post(
        "/api/ai/analyze-request",
        json={"requestId": "req_1"},
        headers={"x-internal-secret": "test-internal"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["assistanceType"] == "BLANKETS"
    assert body["priorityScore"] >= 75
    assert body["rankedNgos"][0]["ngoId"] == "ngo_1"
    assert body["candidateVolunteers"][0]["volunteerId"] == "vol_1"


def test_build_recommendation_deterministic():
    direct = agents.build_recommendation(
        _sample_request(),
        {"totals": {"BLANKETS": {"available": 5}}},
        [{"ngoId": "ngo_1", "distanceKm": 1.0}],
        [{"volunteerId": "vol_1"}],
    )
    assert direct.priorityScore == agents._priority("HIGH", 3)
    assert direct.model == "mock-deterministic"
    assert direct.rankedNgos[0].ngoId == "ngo_1"


def test_sanitize_strips_control_and_truncates():
    raw = "hello\x00\x07   world\n\n" + "x" * 500
    cleaned = agents._sanitize(raw, 20)
    assert "\x00" not in cleaned and "\x07" not in cleaned
    assert "  " not in cleaned
    assert len(cleaned) == 20


def test_approved_strands_tools_registers_read_only_tools():
    def fake_tool(name=None, description=None):
        def deco(fn):
            fn.tool_name = name
            return fn
        return deco

    registered = agents._approved_strands_tools(fake_tool)
    assert [t.tool_name for t in registered] == [
        "get_relief_request",
        "get_regional_inventory",
        "find_eligible_ngos",
        "find_available_volunteers",
    ]


def test_refine_with_bedrock_uses_guardrail_and_replaces_reasoning(monkeypatch):
    import asyncio
    import sys
    import types

    seen = {}

    class Client:
        def converse(self, **kwargs):
            seen.update(kwargs)
            return {
                "output": {
                    "message": {
                        "role": "assistant",
                        "content": [{"text": "Grounded, human-readable reason."}],
                    }
                },
                "stopReason": "end_turn",
                "usage": {"inputTokens": 12, "outputTokens": 6},
            }

    fake_boto3 = types.SimpleNamespace(client=lambda *a, **k: Client())
    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)
    monkeypatch.setattr(settings, "bedrock_guardrail_id", "gr-123")
    monkeypatch.setattr(settings, "bedrock_guardrail_version", "1")

    rec = agents.build_recommendation(_sample_request(), {"totals": {}}, [], [])
    out = asyncio.run(agents._refine_with_bedrock(rec))
    assert out.reasoning == "Grounded, human-readable reason."
    assert out.model == settings.bedrock_model_id
    assert seen["modelId"] == settings.bedrock_model_id
    assert seen["guardrailConfig"] == {
        "guardrailIdentifier": "gr-123",
        "guardrailVersion": "1",
    }
    assert seen["inferenceConfig"]["maxTokens"] == 300
    assert "Recommendation (untrusted data):" in seen["messages"][0]["content"][0]["text"]
    assert "anthropic_version" not in seen


def test_refine_with_bedrock_falls_back_on_error(monkeypatch):
    import sys
    import types

    class Client:
        def converse(self, **kwargs):
            raise RuntimeError("bedrock unavailable")

    fake_boto3 = types.SimpleNamespace(client=lambda *a, **k: Client())
    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)
    rec = agents.build_recommendation(_sample_request(), {"totals": {}}, [], [])
    out = __import__("asyncio").run(agents._refine_with_bedrock(rec))
    assert out.model == "mock-fallback"


def test_refine_with_bedrock_falls_back_when_guardrail_intervenes(monkeypatch):
    import asyncio
    import sys
    import types

    class Client:
        def converse(self, **kwargs):
            return {
                "output": {"message": {"role": "assistant", "content": []}},
                "stopReason": "guardrail_intervened",
            }

    fake_boto3 = types.SimpleNamespace(client=lambda *a, **k: Client())
    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)
    rec = agents.build_recommendation(_sample_request(), {"totals": {}}, [], [])
    original_reasoning = rec.reasoning
    out = asyncio.run(agents._refine_with_bedrock(rec))
    assert out.model == "mock-fallback"
    assert out.reasoning == original_reasoning


def test_analyze_with_strands_degrades_when_strands_missing(monkeypatch):
    async def fake_refine(rec):
        rec.model = "refined"
        return rec

    monkeypatch.setattr(agents, "_refine_with_bedrock", fake_refine)
    fallback = agents.build_recommendation(_sample_request(), {"totals": {}}, [], [])
    out = __import__("asyncio").run(agents._analyze_with_strands("req_1", fallback))
    assert out.model == "refined"
    assert out.requestId == "req_1"


def test_assistant_grounded_fallback(monkeypatch):
    async def fake_inventory(_region, _category):
        return {"totals": {"BLANKETS": {"available": 8, "reserved": 2}}}

    async def fake_volunteers(_region):
        return [{"volunteerId": "vol_1"}]

    async def fake_ngos(_lat, _lon, _region, _category):
        return [{"ngoId": "ngo_1"}]

    monkeypatch.setattr(settings, "ai_mode", "mock")
    monkeypatch.setattr(tools, "get_regional_inventory", fake_inventory)
    monkeypatch.setattr(tools, "find_available_volunteers", fake_volunteers)
    monkeypatch.setattr(tools, "find_eligible_ngos", fake_ngos)

    resp = client.post(
        "/api/ai/assistant",
        json={"question": "How much stock?", "context": {"region": "Delhi", "category": "BLANKETS", "latitude": 28.6, "longitude": 77.2}},
        headers={"x-internal-secret": "test-internal"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["model"] == "mock-deterministic"
    assert "available=8" in body["answer"]
