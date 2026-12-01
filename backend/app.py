# =========================
# MY FINANCE API (MYFFAFIN) - ENTRYPOINT
# Vercel mencari file app.py dengan variabel top-level "app".
# Lokal: uvicorn app:app --reload
# =========================
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from core.settings import get_settings
from core.response import res
from routers import health

vLog = logging.getLogger("myffafin")


# =========================
# CREATE APP
# =========================
def create_app() -> FastAPI:
    vCfg = get_settings()
    bIsProd = vCfg.APP_ENV == "production"

    # Dokumentasi API (/api/docs) hanya aktif di development
    vApp = FastAPI(
        title="MY FINANCE API",
        version="0.1.0",
        docs_url=None if bIsProd else "/api/docs",
        redoc_url=None,
        openapi_url=None if bIsProd else "/api/openapi.json",
    )

    # =========================
    # CORS (hanya frontend resmi, cookie diizinkan)
    # =========================
    vApp.add_middleware(
        CORSMiddleware,
        allow_origins=[vCfg.FRONTEND_ORIGIN],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-MYF-Client"],
    )

    # =========================
    # FORMAT ERROR STANDAR {Status, Message, Data}
    # =========================
    @vApp.exception_handler(StarletteHTTPException)
    async def _http_error(vRequest: Request, vError: StarletteHTTPException):
        return res(0, str(vError.detail), None, vError.status_code)

    @vApp.exception_handler(RequestValidationError)
    async def _validation_error(vRequest: Request, vError: RequestValidationError):
        aErrors = vError.errors()
        sMessage = "Invalid request"
        if aErrors:
            aLoc = [str(x) for x in aErrors[0].get("loc", [])[1:]]
            if aLoc:
                sMessage = f"{'.'.join(aLoc)} is invalid"
        return res(0, sMessage, None, 422)

    @vApp.exception_handler(Exception)
    async def _unhandled_error(vRequest: Request, vError: Exception):
        # Tidak ada file log: error ditulis ke console (terlihat di Vercel Runtime Logs)
        vLog.error(f"Unhandled | {vRequest.method} {vRequest.url.path} | {vError!r}")
        return res(0, "Internal server error", None, 500)

    # =========================
    # ROUTERS
    # =========================
    vApp.include_router(health.router)

    return vApp


app = create_app()
