# =========================
# ENDPOINT PENGINGAT EMAIL (/api/notify) - untuk user yang login
#   GET  /preview : isi email pengingat hari ini (item yang sudah pernah dikirim ditandai)
#   POST /test    : kirim isi email hari ini ke email sendiri (tidak menandai terkirim)
# Pengiriman harian otomatis ada di /api/jobs/daily (cron-job.org).
# =========================
from fastapi import APIRouter, Depends

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.notify import notify_service as ns
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/notify", tags=["notify"])


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("/preview")
def preview(vUser: dict = Depends(get_current_user)):
    return _run(lambda: ns.preview(get_db(), vUser), "OK")


@router.post("/test")
def send_test(vUser: dict = Depends(get_current_user)):
    return _run(lambda: ns.send_test(get_db(), vUser), "Test email sent")
