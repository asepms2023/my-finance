# =========================
# FORMAT RESPONS STANDAR
# { "Status": 1|0, "Message": "...", "Data": ... }
# =========================
from typing import Any

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse


def res(nStatus: int, sMessage: str, aData: Any = None, nHttp: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=nHttp,
        content=jsonable_encoder({"Status": nStatus, "Message": sMessage, "Data": aData}),
    )
