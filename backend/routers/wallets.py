# =========================
# ENDPOINT DOMPET (/api/wallets) & INITIAL SETUP (/api/setup)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.settings import setup_service as setup
from services.wallet import wallet_service as svc

router = APIRouter(prefix="/api", tags=["wallets"])


class WalletIn(BaseModel):
    name: str = Field(default="", max_length=60)
    type: str = Field(default="", max_length=10)
    initialBalance: str | float | int = 0
    openDate: str | None = None
    creditLimit: str | float | int | None = None
    dueDay: int | None = None
    isSavings: bool = False
    reason: str | None = Field(default=None, max_length=300)


class HistoryRowIn(BaseModel):
    periodCode: str = Field(pattern=r"^\d{4}-\d{2}$")
    income: str | float | int | None = None
    routineExpense: str | float | int | None = None
    partnerNet: str | float | int | None = None


class HistoryIn(BaseModel):
    rows: list[HistoryRowIn] = Field(max_length=3)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except (svc.WalletError, setup.SetupError) as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("/wallets")
def list_wallets(includeArchived: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.list_wallets(get_db(), vUser, includeArchived), "OK")


@router.post("/wallets")
def create_wallet(vBody: WalletIn, vUser: dict = Depends(get_current_user)):
    def act():
        svc.create_wallet(get_db(), vUser, vBody.model_dump())
        return svc.list_wallets(get_db(), vUser, False)
    return _run(act, "Wallet created")


@router.put("/wallets/{iWalletId}")
def update_wallet(iWalletId: int, vBody: WalletIn, vUser: dict = Depends(get_current_user)):
    def act():
        svc.update_wallet(get_db(), vUser, iWalletId, vBody.model_dump())
        return svc.list_wallets(get_db(), vUser, False)
    return _run(act, "Wallet updated")


@router.post("/wallets/{iWalletId}/archive")
def archive_wallet(iWalletId: int, vUser: dict = Depends(get_current_user)):
    def act():
        svc.set_archived(get_db(), vUser, iWalletId, True)
        return svc.list_wallets(get_db(), vUser, True)
    return _run(act, "Wallet archived")


@router.post("/wallets/{iWalletId}/restore")
def restore_wallet(iWalletId: int, vUser: dict = Depends(get_current_user)):
    def act():
        svc.set_archived(get_db(), vUser, iWalletId, False)
        return svc.list_wallets(get_db(), vUser, True)
    return _run(act, "Wallet restored")


@router.get("/setup")
def get_setup(vUser: dict = Depends(get_current_user)):
    return _run(lambda: setup.get_setup(get_db(), vUser), "OK")


@router.put("/setup/history")
def save_history(vBody: HistoryIn, vUser: dict = Depends(get_current_user)):
    def act():
        setup.save_history(get_db(), vUser, [v.model_dump() for v in vBody.rows])
        return setup.get_setup(get_db(), vUser)
    return _run(act, "History saved")


@router.post("/setup/finish")
def finish_setup(vUser: dict = Depends(get_current_user)):
    def act():
        setup.finish_setup(get_db(), vUser)
        return setup.get_setup(get_db(), vUser)
    return _run(act, "Initial Setup finished")
