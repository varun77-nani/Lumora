from fastapi import Depends, FastAPI

from app.routers.ai import router as ai_router
from app.security import require_internal_key

app = FastAPI(
    title="Lumora AI",
    version="0.1.0",
    description="Resume analysis, internship matching, and skill-gap analysis.",
)

app.include_router(
    ai_router,
    prefix="/ai",
    tags=["AI"],
    dependencies=[Depends(require_internal_key)],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "lumora-ai", "version": "0.1.0"}
