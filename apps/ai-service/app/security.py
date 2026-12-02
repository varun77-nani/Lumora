import hmac
import os

from fastapi import Header, HTTPException, status


async def require_internal_key(
    x_internal_api_key: str | None = Header(default=None),
) -> None:
    expected = os.getenv("LUMORA_AI_INTERNAL_API_KEY")
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service authentication is not configured",
        )
    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")
