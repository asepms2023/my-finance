# =========================
# ENDPOINT SAVINGS GOALS (/api/goals)
# =========================
from core.demo import blocked as demo_blocked
from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.goal import goal_agenda as gag
from services.goal import goal_alloc as ga
from services.goal import goal_import as gx
from services.goal import goal_items as gi
from services.goal import goal_move as gm
from services.goal import goal_service as gs
from services.goal import goal_setoran as gp
from services.goal import goal_trx as gt
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/goals", tags=["goals"])

tAmount = str | float | int | None


class GoalIn(BaseModel):
    name: str = Field(default="", max_length=80)
    scope: str = Field(default="PERSONAL", max_length=10)
    target: tAmount = None
    deadline: str | None = Field(default=None, max_length=7)
    eventDate: str | None = Field(default=None, max_length=10)
    mySharePct: int | None = None
    emergency: bool = False
    mustPay: bool = False  # goal berulang: wajib dibayar walau penghasilan berhenti -> ikut dana darurat
    initialBalance: tAmount = None
    initialWalletId: int | None = None
    note: str | None = Field(default=None, max_length=300)
    repeatMonths: int | None = None  # goal berulang: tenggat maju N bulan (1-12) setelah lewat


class StatusIn(BaseModel):
    status: str = Field(default="", max_length=12)


class MoveIn(BaseModel):
    walletId: int | None = None
    toWalletId: int | None = None
    mode: str | None = Field(default=None, max_length=10)
    categoryId: int | None = None
    goalItemId: int | None = None  # tarik "dibelanjakan" untuk pos / item goal
    amount: tAmount = None
    date: str = Field(default="", max_length=10)
    note: str | None = Field(default=None, max_length=300)


class AllocateIn(BaseModel):
    amount: tAmount = None
    urgentPct: int | None = None


class SplitItem(BaseModel):
    goalId: int
    amount: tAmount = None


class DepositManyIn(BaseModel):
    items: list[SplitItem] = Field(default_factory=list, max_length=50)
    fromWalletId: int | None = None
    toWalletId: int | None = None
    note: str | None = Field(default=None, max_length=300)


class ItemIn(BaseModel):
    kind: str = Field(default="ITEM", max_length=6)
    parentId: int | None = None
    name: str = Field(default="", max_length=80)
    jenis: str | None = Field(default=None, max_length=40)
    budget: tAmount = None
    estimate: tAmount = None
    deal: tAmount = None
    links: list[str] = Field(default_factory=list, max_length=5)
    note: str | None = Field(default=None, max_length=300)
    status: str | None = Field(default=None, max_length=10)
    split: dict[str, int] | None = None
    moveTo: int | None = None  # ubah: pindah ke pos / kelompok lain


class LinkIn(BaseModel):
    transIds: list[int] = Field(default_factory=list, max_length=200)
    splitIds: list[int] = Field(default_factory=list, max_length=200)


class UnlinkIn(BaseModel):
    transId: int | None = None
    splitId: int | None = None


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.post("/allocate")
def allocate(vBody: AllocateIn, vUser: dict = Depends(get_current_user)):
    """Usulan pembagian satu setoran ke beberapa goal (urgent % / santai), belum menyimpan apa pun."""
    return _run(lambda: ga.allocate(get_db(), vUser, vBody.amount, vBody.urgentPct), "OK")


@router.post("/deposit-many")
def deposit_many(vBody: DepositManyIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ga.deposit_many(get_db(), vUser, [i.model_dump() for i in vBody.items], vBody.fromWalletId,
                                        vBody.toWalletId, vBody.note), "Deposited to goals")


@router.get("")
def goals(includeClosed: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gt.list_goals(get_db(), vUser, includeClosed), "OK")


@router.post("")
def create(vBody: GoalIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.create_goal(get_db(), vUser, vBody.model_dump()), "Goal created")


@router.put("/{iGoalId}")
def update(iGoalId: int, vBody: GoalIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.update_goal(get_db(), vUser, iGoalId, vBody.model_dump()), "Goal updated")


@router.post("/{iGoalId}/status")
def status(iGoalId: int, vBody: StatusIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.set_status(get_db(), vUser, iGoalId, vBody.status), "Goal status updated")


@router.get("/item-options")
def item_options(vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.options(get_db(), vUser), "OK")


class ImportFileIn(BaseModel):
    file: str = Field(default="", max_length=4_500_000)  # .xlsx base64
    template: str = Field(default="", max_length=20)  # atau kode template bawaan (dibaca server, tanpa unduh)


def _inspect_src(vBody, vGoal: dict, fnGuess=None, sSheet: str = "Anggaran") -> dict:
    """Isi file unggahan, atau template bawaan (lembar yang sesuai langsung dipilih)."""
    if not vBody.template:
        return gx.inspect(vBody.file, fnGuess)
    from services.goal import goal_templates as gtp  # noqa: PLC0415
    v = gx.inspect(gtp.as_b64(vBody.template, vGoal), fnGuess)
    v["Sheets"] = [x for x in v["Sheets"] if x["Name"] != "Petunjuk"]
    v["Suggested"] = next((i for i, x in enumerate(v["Sheets"]) if x["Name"] == sSheet), 0)
    return v


class ImportRowsIn(BaseModel):
    rows: list[dict] = Field(default_factory=list, max_length=1000)
    defaultPos: str | None = Field(default=None, max_length=80)


@router.get("/{iGoalId}/templates")
def templates(iGoalId: int, vUser: dict = Depends(get_current_user)):
    """Daftar template bawaan + apakah boleh diunduh (mode demo: tidak)."""
    from core.demo import is_demo  # noqa: PLC0415
    from services.goal import goal_templates as gtp  # noqa: PLC0415

    def go():
        gi._goal(get_db(), vUser, iGoalId)  # noqa: SLF001
        return {"Templates": gtp.list_templates(), "CanDownload": not is_demo()}
    return _run(go, "OK")


@router.get("/{iGoalId}/templates/{sCode}/download")
def template_download(iGoalId: int, sCode: str, vUser: dict = Depends(get_current_user)):
    if (vDemo := demo_blocked()) is not None:
        return vDemo
    from services.goal import goal_templates as gtp  # noqa: PLC0415
    try:
        bData, sName = gtp.build(sCode, gi._goal(get_db(), vUser, iGoalId, True))  # noqa: SLF001
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return Response(content=bData, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{sName}"', "Cache-Control": "no-store"})


@router.post("/{iGoalId}/import/inspect")
def import_inspect(iGoalId: int, vBody: ImportFileIn, vUser: dict = Depends(get_current_user)):
    """Baca file Excel: sheet, tebakan baris judul, isi tabel (belum menyimpan apa pun)."""
    def go():
        vGoal = gi._goal(get_db(), vUser, iGoalId, True)  # noqa: SLF001 (cek akses dulu)
        return _inspect_src(vBody, vGoal)
    return _run(go, "OK")


@router.post("/{iGoalId}/import/preview")
def import_preview(iGoalId: int, vBody: ImportRowsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gx.preview(get_db(), vUser, iGoalId, vBody.rows, vBody.defaultPos), "OK")


@router.post("/{iGoalId}/import/apply")
def import_apply(iGoalId: int, vBody: ImportRowsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gx.apply(get_db(), vUser, iGoalId, vBody.rows, vBody.defaultPos), "Saved")


@router.get("/{iGoalId}/export")
def export_items(iGoalId: int, vUser: dict = Depends(get_current_user)):
    if (vDemo := demo_blocked()) is not None:
        return vDemo
    try:
        bData, sName = gx.export(get_db(), vUser, iGoalId)
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return Response(content=bData, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{sName}"', "Cache-Control": "no-store"})


class TermsIn(BaseModel):
    terms: list[dict] = Field(default_factory=list, max_length=12)


@router.put("/items/{iItemId}/terms")
def set_terms(iItemId: int, vBody: TermsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.set_terms(get_db(), vUser, iItemId, vBody.terms), "Saved")


class EventIn(BaseModel):
    eventDate: str | None = Field(default=None, max_length=10)


@router.put("/{iGoalId}/event")
def set_event(iGoalId: int, vBody: EventIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.set_event(get_db(), vUser, iGoalId, vBody.eventDate), "Saved")


# ---------- Setoran (rencana dana per periode) ----------
class PlanRow(BaseModel):
    period: str = Field(default="", max_length=7)
    amount: tAmount = None
    note: str | None = Field(default=None, max_length=60)


class PlanIn(BaseModel):
    rows: list[PlanRow] = Field(default_factory=list, max_length=72)


@router.get("/{iGoalId}/setoran")
def setoran(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gp.view(get_db(), vUser, iGoalId), "OK")


@router.put("/{iGoalId}/setoran")
def save_setoran(iGoalId: int, vBody: PlanIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gp.set_plan(get_db(), vUser, iGoalId, [r.model_dump() for r in vBody.rows]), "Plan saved")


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


@router.get("/{iGoalId}/items")
def items(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.tree(get_db(), vUser, iGoalId), "OK")


@router.post("/{iGoalId}/items")
def add_item(iGoalId: int, vBody: ItemIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.create(get_db(), vUser, iGoalId, vBody.model_dump()), "Added")


@router.put("/items/{iItemId}")
def edit_item(iItemId: int, vBody: ItemIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.update(get_db(), vUser, iItemId, vBody.model_dump()), "Saved")


@router.post("/items/{iItemId}/status")
def item_status(iItemId: int, vBody: StatusIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.set_status(get_db(), vUser, iItemId, vBody.status), "Saved")


@router.post("/items/{iItemId}/clear-envelope")
def clear_envelope(iItemId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.clear_envelope(get_db(), vUser, iItemId), "Saved")


@router.delete("/items/{iItemId}")
def delete_item(iItemId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.delete(get_db(), vUser, iItemId), "Deleted")


@router.post("/items/{iItemId}/link")
def link_item(iItemId: int, vBody: LinkIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.link(get_db(), vUser, iItemId, vBody.transIds, vBody.splitIds), "Linked")


@router.post("/items/unlink")
def unlink_item(vBody: UnlinkIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.unlink(get_db(), vUser, vBody.transId, vBody.splitId), "Unlinked")


@router.get("/{iGoalId}/link-candidates")
def link_candidates(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gi.candidates(get_db(), vUser, iGoalId), "OK")


@router.get("/{iGoalId}/history")
def history(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gt.goal_history(get_db(), vUser, iGoalId), "OK")


@router.post("/{iGoalId}/deposit")
def deposit(iGoalId: int, vBody: MoveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.move(get_db(), vUser, iGoalId, "IN", vBody.model_dump()), "Deposit saved")


@router.post("/{iGoalId}/withdraw")
def withdraw(iGoalId: int, vBody: MoveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.move(get_db(), vUser, iGoalId, "OUT", vBody.model_dump()), "Withdrawal saved")


@router.post("/entries/{iTrxId}/void")
def void(iTrxId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.void_trx(get_db(), vUser, iTrxId, vBody.reason), "Entry voided")
