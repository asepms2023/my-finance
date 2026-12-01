# =========================
# MY FINANCE API (MYFFAFIN) - ENTRYPOINT
# Vercel mencari file app.py dengan variabel top-level "app".
# Lokal: uvicorn app:app --reload
# =========================
import logging
import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from core.settings import get_settings
from core.response import res
from routers import health

# Log ke console (stdout) -> terlihat di Vercel Runtime Logs
logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(name)s | %(message)s")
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
        # Telemetri OpenTelemetry bawaan FastAPI dimatikan:
        # di Vercel, runtime menyediakan provider OTEL sehingga fitur ini aktif
        # (di laptop tidak) dan menjadi penyebab crash FUNCTION_INVOCATION_FAILED.
        telemetry={"tracing": False, "metrics": False, "logs": False},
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

    # =========================
    # PENANGKAP ERROR TERAKHIR
    # Middleware (bukan exception_handler) agar error tidak dilempar ulang
    # ke runtime Vercel, sehingga selalu dibalas JSON 500 dan tercatat di log.
    # =========================
    @vApp.middleware("http")
    async def _catch_all(vRequest: Request, call_next):
        try:
            return await call_next(vRequest)
        except Exception as vError:
            vLog.error(f"Unhandled | {vRequest.method} {vRequest.url.path} | {vError!r}\n{traceback.format_exc()}")
            return res(0, "Internal server error", None, 500)

    # =========================
    # ROUTERS
    # =========================
    vApp.include_router(health.router)

    return vApp


app = create_app()