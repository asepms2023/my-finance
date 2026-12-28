# =========================
# ROUTER GOALS - agenda Persiapan (daftar, CRUD, impor & ekspor)
# Dipecah dari routers/goals.py (< 350 baris per file); rute terdaftar di router yang sama
# =========================
from core.demo import blocked as demo_blocked
from fastapi import Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field
from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.goal import goal_agenda as gag
from services.transaction.txn_common import TxnError
from routers.goals import ImportFileIn, _inspect_src, _run, router


# ---------- Persiapan (agenda) ----------
class AgendaIn(BaseModel):
    title: str = Field(default="", max_length=120)
    target: str | None = Field(default=None, max_length=10)
    start: str | None = Field(default=None, max_length=10)
    pic: str | None = Field(default=None, max_length=12)
    itemId: int | None = None
    note: str | None = Field(default=None, max_length=300)
    reason: str | None = Field(default=None, max_length=200)
    done: bool = False
    doneDate: str | None = Field(default=None, max_length=10)


class AgendaDoneIn(BaseModel):
    done: bool = True
    date: str | None = Field(default=None, max_length=10)


class AgendaRowsIn(BaseModel):
    rows: list[dict] = Field(default_factory=list, max_length=1000)


@router.get("/{iGoalId}/agenda")
def agenda_list(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.list_agenda(get_db(), vUser, iGoalId), "OK")


@router.post("/{iGoalId}/agenda")
def agenda_create(iGoalId: int, vBody: AgendaIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.create(get_db(), vUser, iGoalId, vBody.model_dump()), "Agenda added")


@router.put("/agenda/{iId}")
def agenda_update(iId: int, vBody: AgendaIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.update(get_db(), vUser, iId, vBody.model_dump()), "Agenda saved")


@router.post("/agenda/{iId}/done")
def agenda_done(iId: int, vBody: AgendaDoneIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.set_done(get_db(), vUser, iId, vBody.done, vBody.date), "Saved")


@router.delete("/agenda/{iId}")
def agenda_delete(iId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.delete(get_db(), vUser, iId), "Agenda deleted")


@router.post("/{iGoalId}/agenda/import/inspect")
def agenda_inspect(iGoalId: int, vBody: ImportFileIn, vUser: dict = Depends(get_current_user)):
    from services.goal.goal_agenda_words import guess_field  # noqa: PLC0415

    def go():
        vGoal = gag._goal_ev(get_db(), vUser, iGoalId)  # noqa: SLF001 (cek akses dulu)
        return _inspect_src(vBody, vGoal, guess_field, "Persiapan")
    return _run(go, "OK")


@router.post("/{iGoalId}/agenda/import/preview")
def agenda_preview(iGoalId: int, vBody: AgendaRowsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.preview(get_db(), vUser, iGoalId, vBody.rows), "OK")


@router.post("/{iGoalId}/agenda/import/apply")
def agenda_apply(iGoalId: int, vBody: AgendaRowsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gag.apply(get_db(), vUser, iGoalId, vBody.rows), "Saved")


@router.get("/{iGoalId}/agenda/export")
def agenda_export(iGoalId: int, vUser: dict = Depends(get_current_user)):
    if (vDemo := demo_blocked()) is not None:
        return vDemo
    try:
        bData, sName = gag.export(get_db(), vUser, iGoalId)
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return Response(content=bData, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{sName}"', "Cache-Control": "no-store"})
