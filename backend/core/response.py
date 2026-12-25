# =========================
# FORMAT RESPONS STANDAR
# { "Status": 1|0, "Message": "...", "Data": ... }
# Message diterjemahkan ke bahasa permintaan (header X-MYF-Lang, lihat core/i18n.py)
# =========================
from typing import Any

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from core.i18n import tr, tr_data


def res(nStatus: int, sMessage: str, aData: Any = None, nHttp: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=nHttp,
        content=jsonable_encoder({"Status": nStatus, "Message": tr(sMessage), "Data": tr_data(jsonable_encoder(aData))}),
    )
