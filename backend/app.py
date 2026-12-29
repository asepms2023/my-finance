# =========================
# myfinaa API (MYFFAFIN) - ENTRYPOINT
# Vercel mencari file app.py dengan variabel top-level "app".
# Lokal: uvicorn app:app --reload
# =========================
import logging
import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from core.demo import demo_locked_path, locked
from core.settings import get_settings
from core import reqcache
from core.i18n import norm_lang, vLangCtx
from core.response import res
from core.security import cookie_params, sCOOKIE_NAME
from routers import (activity, advisor, archive, auth, budgets, categories, closing, dupcheck, export, goals, health,
                     installments, jobs, notify, overview, recurring, settings, splits, transactions, users, wallets)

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
        title="myfinaa API",
        version="0.1.0",
        docs_url=None if bIsProd else "/api/docs",
        redoc_url=None,
        openapi_url=None if bIsProd else "/api/openapi.json",
        # Telemetri OpenTelemetry bawaan FastAPI tidak dipakai (tidak ada sistem monitoring)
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
        allow_headers=["Content-Type", "X-MYF-Client", "X-MYF-Lang"],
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
        vLangCtx.set(norm_lang(vRequest.headers.get("X-MYF-Lang")))  # bahasa pesan respons
        # Proteksi CSRF: request yang mengubah data wajib membawa header X-MYF-Client
        if (
            vRequest.method in ("POST", "PUT", "PATCH", "DELETE")
            and vRequest.url.path.startswith("/api/")
            and not vRequest.url.path.startswith("/api/jobs/")
            and vRequest.headers.get("X-MYF-Client") != "web"
        ):
            return res(0, "Forbidden", None, 403)
        if demo_locked_path(vRequest.method, vRequest.url.path):  # mode demo: pengaturan akun dikunci
            return locked()

        oCache = reqcache.start() if vRequest.method == "GET" else None
        try:
            vResponse = await call_next(vRequest)
        except Exception as vError:
            vLog.error(f"Unhandled | {vRequest.method} {vRequest.url.path} | {vError!r}\n{traceback.format_exc()}")
            return res(0, "Internal server error", None, 500)
        finally:
            if oCache is not None:
                reqcache.stop(oCache)

        # Header keamanan: data keuangan tidak boleh disimpan cache browser/proxy
        vResponse.headers.setdefault("Cache-Control", "no-store")
        vResponse.headers.setdefault("X-Content-Type-Options", "nosniff")
        vResponse.headers.setdefault("X-Frame-Options", "DENY")
        vResponse.headers.setdefault("Referrer-Policy", "same-origin")

        # Sliding session: pasang cookie baru / hapus cookie yang tidak valid
        sNewToken = getattr(vRequest.state, "sNewToken", None)
        if sNewToken and vResponse.status_code < 400:
            vResponse.set_cookie(value=sNewToken, **cookie_params())
        elif getattr(vRequest.state, "bClearCookie", False):
            vResponse.delete_cookie(sCOOKIE_NAME, path="/")
        return vResponse

    # =========================
    # ROUTERS
    # =========================
    vApp.include_router(health.router)
    vApp.include_router(auth.router)
    vApp.include_router(users.router)
    vApp.include_router(settings.router)
    vApp.include_router(jobs.router)
    vApp.include_router(wallets.router)
    vApp.include_router(transactions.router)
    vApp.include_router(installments.router)
    vApp.include_router(recurring.router)
    vApp.include_router(goals.router)
    vApp.include_router(budgets.router)
    vApp.include_router(splits.router)
    vApp.include_router(advisor.router)
    vApp.include_router(overview.router)
    vApp.include_router(closing.router)
    vApp.include_router(notify.router)
    vApp.include_router(activity.router)
    vApp.include_router(export.router)
    vApp.include_router(categories.router)
    vApp.include_router(archive.router)
    vApp.include_router(dupcheck.router)

    return vApp


app = create_app()
