# =========================
# AUDIT LOG (MYFFAFIN_LOGAUDITS) - append-only
# =========================
import json

from core.sequence import next_seq
from core.timeutil import now_utc


def write_audit(vDb, iActorId: int | None, sAction: str, sEntity: str, iEntityId=None, vDetail=None) -> None:
    vDb["MYFFAFIN_LOGAUDITS"].insert_one({
        "IAUDITID": next_seq(vDb, "SE_LOGAUDITS"),
        "DLOGDT": now_utc(),
        "IACTORID": iActorId,
        "VACTION": sAction,
        "VENTITY": sEntity,
        "IENTITYID": iEntityId,
        "VDETAIL": json.dumps(vDetail, default=str) if vDetail is not None else None,
    })
