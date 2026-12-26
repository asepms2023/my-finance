# =========================
# ENDPOINT INCOME & EXPENSE (/api/transactions) & TRANSFERS (/api/transfers)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.transaction import transaction_service as trx
from services.transaction import transfer_service as trf
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api", tags=["transactions"])

tAmount = str | float | int | None


class PartIn(BaseModel):
    walletId: int | None = None
    amount: tAmount = None


class TransIn(BaseModel):
    type: str = Field(default="", max_length=10)
    date: str = Field(default="", max_length=10)
    walletId: int | None = None
    categoryId: int | None = None
    amount: tAmount = None
    note: str | None = Field(default=None, max_length=300)
    oneOff: bool = False  # pengeluaran sekali bayar: tidak ikut rata-rata
    refCategoryId: int | None = None  # pengembalian (Reimbursement): kategori belanja yang diganti
    parts: list[PartIn] = Field(default_factory=list, max_length=4)  # bayar sisanya dari dompet lain
    goalItemId: int | None = None  # tautkan ke pos / item goal (dibayar dari uang bulanan)


class TransferIn(BaseModel):
    type: str = Field(default="", max_length=10)
    date: str = Field(default="", max_length=10)
    fromWalletId: int | None = None
    toWalletId: int | None = None
    amount: tAmount = None
    fee: tAmount = None
    note: str | None = Field(default=None, max_length=300)
    parts: list[PartIn] = Field(default_factory=list, max_length=4)  # sisanya dari dompet asal lain


class VoidIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


# ---------- Income & Expense ----------
@router.get("/transactions")
def list_transactions(owner: str = "me", period: str | None = None, type: str | None = None,
                      includeVoid: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trx.list_view(get_db(), vUser, owner, period, type, includeVoid), "OK")


@router.get("/transactions/options")
def transaction_options(vUser: dict = Depends(get_current_user)):
    return _run(lambda: trx.form_options(get_db(), vUser), "OK")


@router.post("/transactions")
def create_transaction(vBody: TransIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trx.create(get_db(), vUser, vBody.model_dump(), run_txn), "Transaction saved")


@router.put("/transactions/{iTransId}")
def update_transaction(iTransId: int, vBody: TransIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trx.update(get_db(), vUser, iTransId, vBody.model_dump()), "Transaction updated")


@router.post("/transactions/{iTransId}/void")
def void_transaction(iTransId: int, vBody: VoidIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trx.void(get_db(), vUser, iTransId, vBody.reason), "Transaction voided")


# ---------- Transfers ----------
@router.get("/transfers")
def list_transfers(period: str | None = None, includeVoid: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trf.list_view(get_db(), vUser, period, includeVoid), "OK")


@router.post("/transfers")
def create_transfer(vBody: TransferIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trf.create(get_db(), vUser, vBody.model_dump(), run_txn), "Transfer saved")


@router.post("/transfers/{iTrfId}/void")
def void_transfer(iTrfId: int, vBody: VoidIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: trf.void(get_db(), vUser, iTrfId, vBody.reason, run_txn), "Transfer voided")
