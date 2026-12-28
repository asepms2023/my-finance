# =========================
# ENDPOINT KATEGORI (/api/categories) - dikelola berdua dari Users & Settings
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.settings import category_service as svc
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/categories", tags=["categories"])


class CategoryIn(BaseModel):
    name: str = Field(default="", max_length=60)
    type: str = Field(default="EXPENSE", max_length=10)


class RenameIn(BaseModel):
    name: str = Field(default="", max_length=60)


class ActiveIn(BaseModel):
    active: bool


class FlagIn(BaseModel):
    flag: str = Field(max_length=10)   # regular | fixed
    value: bool


def _run(fnAction, sOk: str):
    try:
        fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, svc.list_view(get_db()))


@router.get("")
def list_categories(vUser: dict = Depends(get_current_user)):
    return res(1, "OK", svc.list_view(get_db()))


@router.post("")
def create_category(vBody: CategoryIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.create(get_db(), vUser, vBody.name, vBody.type), "Category added")


@router.put("/{iId}")
def rename_category(iId: int, vBody: RenameIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.rename(get_db(), vUser, iId, vBody.name), "Category renamed")


@router.post("/{iId}/active")
def activate_category(iId: int, vBody: ActiveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.set_active(get_db(), vUser, iId, vBody.active),
                "Category activated" if vBody.active else "Category deactivated")


@router.post("/{iId}/flag")
def flag_category(iId: int, vBody: FlagIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.set_flag(get_db(), vUser, iId, vBody.flag, vBody.value), "Category updated")


@router.delete("/{iId}")
def delete_category(iId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.delete(get_db(), vUser, iId), "Category deleted")
