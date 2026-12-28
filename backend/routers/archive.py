# =========================
# ENDPOINT ARSIP DATA LAMA (/api/archive) - lihat services/archive/archive_service.py
#   GET  /preview?keep=1|2|3   rincian yang akan diarsipkan
#   GET  /export?keep=1|2|3    ZIP Excel per periode (+ tiket 24 jam)
#   POST /run                  arsipkan (password + kalimat konfirmasi + tiket ZIP yang sama)
# =========================
from core.demo import blocked as demo_blocked
from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.archive import archive_service as svc
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/archive", tags=["archive"])


class RunIn(BaseModel):
    keep: int
    password: str = Field(default="", max_length=128)
    phrase: str = Field(default="", max_length=60)
    saved: bool = False


def _run(fnAction, sOk: str):
    try:
        return res(1, sOk, fnAction())
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)


@router.get("/preview")
def preview(keep: int = 1, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.preview(get_db(), keep), "OK")


@router.get("/export")
def export(keep: int = 1, vUser: dict = Depends(get_current_user)):
    if (vDemo := demo_blocked()) is not None:
        return vDemo
    try:
        bZip, sName = svc.export_zip(get_db(), vUser, keep)
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return Response(content=bZip, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{sName}"', "Cache-Control": "no-store"})


@router.post("/run")
def run(vBody: RunIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.run(get_db(), vUser, vBody.keep, vBody.password, vBody.phrase, vBody.saved, run_txn),
                "Old data archived")
