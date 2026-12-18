from typing import Any

import httpx

from .config import settings

HEADERS = {
    "content-type": "application/json",
    "x-internal-secret": settings.internal_service_secret,
}


def _clip(value: Any) -> Any:
    """Bound tool output so oversized untrusted text can't flood the LLM prompt."""
    if isinstance(value, str):
        return value[: settings.max_tool_output_chars]
    if isinstance(value, list):
        return [_clip(item) for item in value]
    if isinstance(value, dict):
        return {key: _clip(item) for key, item in value.items()}
    return value


async def _get(url: str, params: dict[str, Any] | None = None) -> dict[str, Any] | None:
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            resp = await client.get(url, headers=HEADERS, params=params)
            if resp.status_code >= 400:
                return None
            return _clip(resp.json())
    except Exception:  # noqa: BLE001 - tools must degrade gracefully
        return None


async def get_relief_request(request_id: str) -> dict[str, Any] | None:
    """Fetch a relief request by ID from Relief Core."""
    data = await _get(f"{settings.relief_service_url}/internal/relief/requests/{request_id}")
    return (data or {}).get("request")


async def get_regional_inventory(region: str, category: str) -> dict[str, Any]:
    """Return regional inventory totals and items for a relief category."""
    data = await _get(
        f"{settings.relief_service_url}/internal/relief/inventory/summary/regional",
        {"region": region, "category": category},
    )
    return data or {"region": region, "category": category, "totals": {}, "items": []}


async def find_eligible_ngos(
    latitude: float | None,
    longitude: float | None,
    region: str,
    category: str,
) -> list[dict[str, Any]]:
    """Find verified NGOs eligible for a location, region, and assistance category."""
    if latitude is None or longitude is None:
        return []
    data = await _get(
        f"{settings.auth_service_url}/internal/auth/ngos/nearby",
        {
            "latitude": latitude,
            "longitude": longitude,
            "region": region,
            "category": category,
            "radiusKm": 100,
            "status": "VERIFIED",
        },
    )
    return (data or {}).get("ngos", [])


async def find_available_volunteers(region: str) -> list[dict[str, Any]]:
    """List available volunteers in a region."""
    data = await _get(
        f"{settings.auth_service_url}/internal/auth/volunteers",
        {"region": region, "availability": "AVAILABLE"},
    )
    return (data or {}).get("volunteers", [])
