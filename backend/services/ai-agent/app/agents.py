from __future__ import annotations

import json
from typing import Any

from . import tools
from .config import settings
from .schemas import AssistantResponse, Recommendation

URGENCY_BASE = {"LOW": 30.0, "MEDIUM": 55.0, "HIGH": 75.0, "CRITICAL": 92.0}


class RequestNotFound(Exception):
    pass


def _priority(urgency: str, quantity: int | float) -> float:
    base = URGENCY_BASE.get((urgency or "MEDIUM").upper(), 55.0)
    qty_bonus = min(10.0, max(0.0, (float(quantity or 1) - 1.0)) * 1.5)
    return round(min(100.0, base + qty_bonus), 1)


def build_recommendation(
    request: dict[str, Any],
    inventory: dict[str, Any],
    ngos: list[dict[str, Any]],
    volunteers: list[dict[str, Any]],
) -> Recommendation:
    category = request.get("assistanceType", "BLANKETS")
    urgency = request.get("urgency", "MEDIUM")
    quantity = request.get("quantity", 1)
    score = _priority(urgency, quantity)

    ranked = []
    ordered = sorted(
        ngos,
        key=lambda n: (n.get("distanceKm") if n.get("distanceKm") is not None else 9999),
    )
    for ngo in ordered[:5]:
        ranked.append(
            {
                "ngoId": ngo.get("ngoId"),
                "distanceKm": ngo.get("distanceKm"),
                "reasoning": f"Verified NGO {ngo.get('name', '')} within {ngo.get('distanceKm')}km",
            }
        )

    candidate_volunteers = [
        {
            "volunteerId": v.get("volunteerId"),
            "name": v.get("name"),
            "distanceKm": None,
        }
        for v in volunteers[:5]
    ]

    totals = (inventory or {}).get("totals", {}).get(category, {})
    available = totals.get("available", 0)
    reasoning = (
        f"Classified the request as {category} with {urgency} urgency. "
        f"Regional available stock for {category} is {available}. "
        f"Evaluated {len(ranked)} eligible NGO(s) and {len(candidate_volunteers)} "
        f"available volunteer(s). Recommended priority {score}/100."
    )

    return Recommendation(
        requestId=request.get("requestId", ""),
        assistanceType=category,
        urgency=urgency,
        priorityScore=score,
        reasoning=reasoning,
        rankedNgos=ranked,
        candidateVolunteers=candidate_volunteers,
        model="mock-deterministic",
    )


async def _refine_with_bedrock(rec: Recommendation) -> Recommendation:
    try:
        import boto3

        kwargs: dict[str, Any] = {"region_name": settings.aws_region}
        if settings.aws_endpoint:
            kwargs["endpoint_url"] = settings.aws_endpoint
        client = boto3.client("bedrock-runtime", **kwargs)
        prompt = (
            "You are WarmthOS, a winter-relief prioritisation assistant. "
            "Given this grounded recommendation, write a concise (max 90 words) "
            "human-readable justification. Do not invent facts.\n\n"
            f"Recommendation: {rec.model_dump_json()}"
        )
        body = json.dumps(
            {
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 300,
                "messages": [{"role": "user", "content": prompt}],
            }
        )
        resp = client.invoke_model(
            modelId=settings.bedrock_model_id,
            body=body,
            contentType="application/json",
            accept="application/json",
        )
        payload = json.loads(resp["body"].read())
        text = "".join(
            part.get("text", "") for part in payload.get("content", []) if part.get("type") == "text"
        ).strip()
        if text:
            rec.reasoning = text[:1500]
            rec.model = settings.bedrock_model_id
    except Exception:  # noqa: BLE001 - fall back to grounded deterministic reasoning
        rec.model = "mock-fallback"
    return rec


async def analyze(request_id: str) -> Recommendation:
    request = await tools.get_relief_request(request_id)
    if not request:
        raise RequestNotFound(request_id)

    region = request.get("region", "")
    category = request.get("assistanceType", "BLANKETS")
    latitude = request.get("latitude")
    longitude = request.get("longitude")

    inventory = await tools.get_regional_inventory(region, category)
    ngos = await tools.find_eligible_ngos(latitude, longitude, region, category)
    volunteers = await tools.find_available_volunteers(region)

    rec = build_recommendation(request, inventory, ngos, volunteers)
    if settings.ai_mode == "bedrock":
        rec = await _refine_with_bedrock(rec)
    return rec


async def assistant(question: str, context: dict | None = None) -> AssistantResponse:
    context = context or {}
    answer = (
        "WarmthOS assistant (grounded): "
        f"question='{question}'. "
        f"Context summary: {json.dumps(context)[:800] if context else 'none provided'}. "
        "AI recommends and explains; backend validation and human approval control assignments."
    )
    return AssistantResponse(answer=answer, model="mock-deterministic")
