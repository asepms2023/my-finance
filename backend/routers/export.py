# =========================
# ENDPOINT EXPORT EXCEL (/api/export)
#   GET /api/export/{periode} -> file .xlsx laporan periode (berdua). Periode OPEN diberi label DRAFT.
# =========================
from core.demo import blocked as demo_blocked
from fastapi import APIRouter, Depends
from fastapi.responses import Response

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.export import export_data, export_xlsx
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, period_options

router = APIRouter(prefix="/api/export", tags=["export"])


@router.get("/periods")
def periods(vUser: dict = Depends(get_current_user)):
    vDb = get_db()
    sCur = prd.current_period(vDb)["VPERIODCD"]
    return res(1, "OK", {"Periods": [p for p in period_options(vDb) if p["Code"] <= sCur]})


@router.get("/{sCode}")
def download(sCode: str, vUser: dict = Depends(get_current_user)):
    if (vDemo := demo_blocked()) is not None:
        return vDemo
    try:
        vRep = export_data.collect(get_db(), sCode)
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return Response(
        content=export_xlsx.build(vRep),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{export_xlsx.file_name(vRep)}"',
            "Cache-Control": "no-store",
        },
    )
