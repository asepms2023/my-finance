# =========================
# ENDPOINT SETTINGS & PERIODE
# =========================
from datetime import date

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from core.timeutil import today_wib, wib_date
from services.period import period_service as prd
from services.settings import appearance_service as aps
from services.settings import settings_service as svc
from services.settings import storage_service as stg
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api", tags=["settings"])


class GlobalIn(BaseModel):
    startDay: int
    bufferPct: int
    penalty: bool
    notifDays: list[int] = Field(max_length=10)
    autoCloseDays: int = 3
    efMonths: int = 6
    useHistory: bool = True


class AppearanceIn(BaseModel):
    theme: str = Field(default="light", max_length=10)
    accent: str = Field(default="", max_length=7)
    lang: str | None = Field(default=None, max_length=2)


class NotesModeIn(BaseModel):
    mode: str = Field(max_length=4)


class MeIn(BaseModel):
    payDay: int
    notifEmail: bool | None = None  # saklar utama email; kini diatur di /api/notify/prefs


class GoLiveIn(BaseModel):
    periodCode: str = Field(pattern=r"^\d{4}-\d{2}$")


class ShiftIn(BaseModel):
    newEnd: date
    reason: str = Field(default="", max_length=200)


def _run(fnAction, sOkMessage: str):
    try:
        vData = fnAction()
    except (svc.SettingsError, prd.PeriodError) as vError:
        return res(0, vError.sMessage, getattr(vError, "aData", None), vError.nHttp)
    return res(1, sOkMessage, vData)


@router.get("/settings")
def get_settings(vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.get_settings_view(get_db(), vUser), "OK")


@router.put("/settings/global")
def put_global(vBody: GlobalIn, vUser: dict = Depends(get_current_user)):
    def act():
        svc.update_global(get_db(), vUser, vBody.startDay, vBody.bufferPct, vBody.penalty, vBody.notifDays, run_txn,
                          vBody.autoCloseDays, vBody.efMonths, vBody.useHistory)
        return svc.get_settings_view(get_db(), vUser)
    return _run(act, "Settings saved")


@router.put("/settings/me")
def put_me(vBody: MeIn, vUser: dict = Depends(get_current_user)):
    def act():
        svc.update_me(get_db(), vUser, vBody.payDay, vBody.notifEmail)
        return svc.get_settings_view(get_db(), vUser)
    return _run(act, "Settings saved")


@router.get("/settings/appearance")
def get_appearance(vUser: dict = Depends(get_current_user)):
    return _run(lambda: aps.get_appearance(get_db(), vUser["IUSERID"]), "OK")


@router.put("/settings/appearance")
def put_appearance(vBody: AppearanceIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: aps.update_appearance(get_db(), vUser, vBody.theme, vBody.accent, vBody.lang), "Appearance saved")


@router.put("/settings/notes-mode")
def put_notes_mode(vBody: NotesModeIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: aps.update_notes_mode(get_db(), vUser, vBody.mode), "Explanation setting saved")


@router.put("/settings/go-live")
def put_go_live(vBody: GoLiveIn, vUser: dict = Depends(get_current_user)):
    def act():
        svc.set_go_live(get_db(), vUser, vBody.periodCode)
        return svc.get_settings_view(get_db(), vUser)
    return _run(act, "Go-live date saved")


@router.get("/periods")
def get_periods(vUser: dict = Depends(get_current_user)):
    return _run(lambda: prd.list_periods(get_db()), "OK")


@router.get("/periods/current")
def get_current_period(vUser: dict = Depends(get_current_user)):
    """Periode berjalan untuk penanda di bagian atas layar (label, tanggal, hari ke-)."""
    def act():
        vP = prd.current_period(get_db())
        dStart, dEnd = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
        return {"Code": vP["VPERIODCD"], "Label": vP["VLABEL"], "Start": dStart.isoformat(), "End": dEnd.isoformat(),
                "Day": (today_wib() - dStart).days + 1, "Days": (dEnd - dStart).days + 1}
    return _run(act, "OK")


@router.post("/periods/{sCode}/shift-end")
def shift_end(sCode: str, vBody: ShiftIn, vUser: dict = Depends(get_current_user)):
    def act():
        vResult = prd.shift_boundary(get_db(), vUser, sCode, vBody.newEnd, vBody.reason, run_txn)
        return dict(vResult, **prd.list_periods(get_db()))
    return _run(act, "Period dates updated")


# =========================
# STORAGE (pemakaian database) & BERSIH-BERSIH MANUAL
# =========================
class CleanupIn(BaseModel):
    option: str = Field(max_length=20)


def _run_stg(fnAction, sOk: str):
    try:
        return res(1, sOk, fnAction())
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)


@router.get("/settings/storage")
def storage(vUser: dict = Depends(get_current_user)):
    return _run_stg(lambda: stg.view(get_db()), "OK")


@router.post("/settings/storage/cleanup")
def storage_cleanup(vBody: CleanupIn, vUser: dict = Depends(get_current_user)):
    return _run_stg(lambda: stg.cleanup(get_db(), vUser, vBody.option), "Cleanup done")
