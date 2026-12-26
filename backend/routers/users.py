# =========================
# ENDPOINT USERS (/api/users/...)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.auth import auth_service as svc

router = APIRouter(prefix="/api/users", tags=["users"])


class PartnerResetIn(BaseModel):
    myPassword: str = Field(min_length=1, max_length=128)


@router.get("")
def list_users(vUser: dict = Depends(get_current_user)):
    aUsers = list(get_db()["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}).sort("ISLOTNO", 1))
    return res(1, "OK", [dict(svc.public_user(v), IsMe=v["IUSERID"] == vUser["IUSERID"]) for v in aUsers])


@router.post("/{iUserId}/reset-password")
def reset_partner_password(iUserId: int, vBody: PartnerResetIn, vUser: dict = Depends(get_current_user)):
    try:
        sTemp = svc.reset_partner_password(get_db(), vUser, iUserId, vBody.myPassword)
    except svc.AuthError as vError:
        return res(0, vError.sMessage, vError.aData, vError.nHttp)
    vTarget = get_db()["MYFFAFIN_MSTUSERS"].find_one({"IUSERID": iUserId})
    if vTarget:
        from routers.auth import sec_notify
        sec_notify(get_db(), vTarget, "SEC_PWD_PARTNER", {"Who": vUser.get("VDISPNAME") or vUser["VUSERNAME"]})
    return res(1, "Temporary password created. Share it directly with your partner; it is shown only once.",
               {"TemporaryPassword": sTemp, "ValidHours": svc.nTEMP_PASSWORD_HOURS})
