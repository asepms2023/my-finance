# =========================
# ENDPOINT CEK DOBEL (/api/duplicates/check) - dipanggil form Installments, Transaksi berulang, Savings Goals
# sebelum menyimpan. Hanya membaca; hasilnya berupa daftar yang mirip untuk ditampilkan sebagai peringatan.
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.dupcheck import dup_service as svc

router = APIRouter(prefix="/api/duplicates", tags=["duplicates"])


class CheckIn(BaseModel):
    kind: str = Field(default="", max_length=10)  # RECUR | INSTALL | GOAL (menu yang sedang diisi)
    name: str = Field(default="", max_length=80)
    amount: str | int | float | None = None
    day: int | None = None
    excludeId: int | None = None


@router.post("/check")
def check(vBody: CheckIn, vUser: dict = Depends(get_current_user)):
    return res(1, "OK", svc.check(get_db(), vUser, vBody.model_dump()))
