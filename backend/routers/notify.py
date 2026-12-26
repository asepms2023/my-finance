# =========================
# ENDPOINT NOTIFIKASI (/api/notify) - untuk user yang login
#   GET  /inbox   : isi lonceng (maks 200, 14 hari) + jumlah belum dibaca; teks ikut bahasa tampilan
#   GET  /count   : jumlah belum dibaca (untuk tanda di lonceng)
#   POST /read    : tandai dibaca ({ids: [..]} atau {all: true})
#   GET  /prefs   : saklar per jenis (aplikasi & email) + saklar utama email
#   PUT  /prefs   : simpan saklar
#   GET  /preview : isi email berikutnya (yang sudah terkirim hari ini ditandai)
#   POST /test    : kirim isi email ke email sendiri (tidak menandai terkirim)
# Pengiriman harian otomatis ada di /api/jobs/daily (cron-job.org).
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.notify import notify_kinds as nk
from services.notify import notify_service as ns
from services.notify import notify_store as nst
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/notify", tags=["notify"])


class ReadIn(BaseModel):
    ids: list[int] | None = Field(default=None, max_length=200)
    all: bool = False


class SlotIn(BaseModel):
    app: bool = False
    email: bool = False


class KindIn(BaseModel):
    on: bool = True
    slots: dict[str, SlotIn] = Field(default_factory=dict, max_length=10)


class PrefsIn(BaseModel):
    email: bool
    kinds: dict[str, KindIn] = Field(default_factory=dict, max_length=30)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("/inbox")
def inbox(vUser: dict = Depends(get_current_user)):
    return _run(lambda: nst.inbox(get_db(), vUser), "OK")


@router.get("/count")
def count(vUser: dict = Depends(get_current_user)):
    return _run(lambda: nst.count(get_db(), vUser), "OK")


@router.post("/read")
def read(vBody: ReadIn, vUser: dict = Depends(get_current_user)):
    if not vBody.all and not vBody.ids:
        return res(0, "Choose which notifications to mark as read", None, 422)
    return _run(lambda: nst.mark_read(get_db(), vUser, None if vBody.all else vBody.ids), "OK")


@router.get("/prefs")
def get_prefs(vUser: dict = Depends(get_current_user)):
    return _run(lambda: nk.view(get_db(), vUser["IUSERID"]), "OK")


@router.put("/prefs")
def put_prefs(vBody: PrefsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: nk.save(get_db(), vUser, vBody.email,
                                {k: {"on": v.on, "slots": {s: {"app": c.app, "email": c.email} for s, c in v.slots.items()}}
                                 for k, v in vBody.kinds.items()}),
                "Notification settings saved")


@router.get("/preview")
def preview(vUser: dict = Depends(get_current_user)):
    return _run(lambda: ns.preview(get_db(), vUser), "OK")


@router.post("/test")
def send_test(vUser: dict = Depends(get_current_user)):
    return _run(lambda: ns.send_test(get_db(), vUser), "Test email sent")
