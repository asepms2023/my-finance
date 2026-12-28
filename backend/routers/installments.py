# =========================
# ENDPOINT INSTALLMENTS & BILLS
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.installment import installment_service as svc
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api", tags=["installments"])

tAmount = str | float | int | None


class ContractIn(BaseModel):
    provider: str = Field(default="", max_length=80)
    liabType: str = Field(default="", max_length=20)
    categoryId: int | None = None
    baseAmount: tAmount = None
    defaultMode: str = Field(default="FLAT", max_length=12)
    dueDay: int | None = None
    firstDueMonth: str = Field(default="", max_length=7)
    tenor: int | None = None
    principal: tAmount = None
    histPaidCount: int | None = None
    histPaidAmount: tAmount = None
    cardWalletId: int | None = None  # wajib untuk cicilan kartu kredit (CREDITCARD)
    note: str | None = Field(default=None, max_length=300)


class ConfirmIn(BaseModel):
    mode: str = Field(default="", max_length=12)
    actualAmount: tAmount = None
    reason: str | None = Field(default=None, max_length=300)


class PartIn(BaseModel):
    walletId: int | None = None
    amount: tAmount = None


class PayIn(BaseModel):
    walletId: int | None = None
    amount: tAmount = None
    date: str = Field(default="", max_length=10)
    note: str | None = Field(default=None, max_length=300)
    parts: list[PartIn] = Field(default_factory=list, max_length=4)  # sisanya dari dompet lain


class CloseEarlyIn(BaseModel):
    payoffAmount: tAmount = None
    dueDate: str = Field(default="", max_length=10)


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("/installments/options")
def options(vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.form_options(get_db(), vUser), "OK")


@router.get("/installments/hist-count")
def hist_count(firstDueMonth: str, tenor: int, dueDay: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: {"DueBeforeGoLive": svc.count_due_before_golive(get_db(), firstDueMonth, tenor, dueDay)},
                "OK")


@router.get("/installments/bills")
def bills(owner: str = "me", period: str | None = None, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.bills_view(get_db(), vUser, owner, period), "OK")


@router.get("/installments")
def contracts(owner: str = "me", includeClosed: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.contracts_view(get_db(), vUser, owner, includeClosed), "OK")


@router.get("/installments/{iId}")
def detail(iId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.contract_detail(get_db(), vUser, iId), "OK")


@router.post("/installments")
def create(vBody: ContractIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.create_contract(get_db(), vUser, vBody.model_dump(), run_txn), "Installment created")


@router.put("/installments/{iId}")
def update(iId: int, vBody: ContractIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.update_contract(get_db(), vUser, iId, vBody.model_dump(), run_txn), "Installment updated")


@router.post("/installments/{iId}/cancel")
def cancel(iId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.cancel_contract(get_db(), vUser, iId, vBody.reason), "Installment cancelled")


@router.post("/installments/{iId}/close-early")
def close_early(iId: int, vBody: CloseEarlyIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.close_early(get_db(), vUser, iId, vBody.model_dump()), "Payoff bill created")


@router.post("/schedules/{iSchedId}/confirm")
def confirm(iSchedId: int, vBody: ConfirmIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.confirm_bill(get_db(), vUser, iSchedId, vBody.model_dump(), run_txn), "Bill confirmed")


@router.post("/schedules/{iSchedId}/unconfirm")
def unconfirm(iSchedId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.unconfirm_bill(get_db(), vUser, iSchedId, vBody.reason, run_txn), "Bill confirmation undone")


@router.post("/schedules/{iSchedId}/pay")
def pay(iSchedId: int, vBody: PayIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.record_payment(get_db(), vUser, iSchedId, vBody.model_dump(), run_txn), "Payment recorded")


@router.post("/payments/{iPayId}/void")
def void_payment(iPayId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.void_payment(get_db(), vUser, iPayId, vBody.reason, run_txn), "Payment voided")
