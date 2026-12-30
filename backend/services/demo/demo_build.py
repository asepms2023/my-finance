# =========================
# PEMBUAT DATA DEMO (khusus mode demo)
# Seluruh data dibuat di database sementara di memori (mongomock) lewat service aplikasi yang sama dengan input
# dari layar, dengan "hari ini" dimajukan hari demi hari (core.timeutil.set_sim_today, hanya di alur ini).
# Hasil: {nama collection: [dokumen]} untuk dipasang ke DEMO* oleh demo_load.py.
# Isi: Bima & Sari (demo-pria / demo-wanita), 5 periode sampai hari ini; 4 periode lalu sudah ditutup.
# =========================
import contextlib
import io
import random
from datetime import date, timedelta

from core.security import hash_secret
from core.timeutil import now_utc, set_sim_today, today_wib
from services.demo import demo_data as dd

aDROP_INDEXES = [("MYFFAFIN_MSTUSERS", "MFAUSER_UK_4"), ("MYFFAFIN_MSTUSERS", "MFAUSER_UK_3"),
                 ("MYFFAFIN_TXNTRANS", "XFATRANS_UK_1")]  # partial index tidak didukung mongomock


def _no_txn(fn):
    return fn(None)


def _fresh_db():
    import mongomock  # noqa: PLC0415 (hanya dibutuhkan saat membuat data demo)

    import scripts.init_db as idb  # noqa: PLC0415
    vDb = mongomock.MongoClient(tz_aware=True)["DEMOBUILD"]
    with contextlib.redirect_stdout(io.StringIO()):  # init_db mencetak laporan; tidak perlu di sini
        idb.setup_collections(vDb)
        idb.setup_global_config(vDb)
        idb.setup_categories(vDb)
    for sCol, sIx in aDROP_INDEXES:
        try:
            vDb[sCol].drop_index(sIx)
        except Exception:  # noqa: BLE001 (index memang mungkin tidak ada)
            pass
    return vDb


def _users(pDb) -> list[dict]:
    from core.sequence import next_seq  # noqa: PLC0415
    sHash = hash_secret(dd.sPASSWORD)
    for nSlot, sUser, sName, sEmail in dd.aUSERS:
        pDb["MYFFAFIN_MSTUSERS"].insert_one({
            "IUSERID": next_seq(pDb, "SE_MSTUSERS"), "VUSERNAME": sUser, "VEMAILPRI": sEmail, "VEMAILSEC": None,
            "VPASSHASH": sHash, "VDISPNAME": sName, "ISLOTNO": nSlot, "IFAILCNT": 0, "DLOCKUNTIL": None,
            "IOTPFAIL": 0, "DOTPLOCK": None, "AACTIVEJTI": [], "BMUSTCHGPW": "N", "BACTIVE": "Y",
            "DCREATED": now_utc(), "DUPDATED": now_utc()})
    return list(pDb["MYFFAFIN_MSTUSERS"].find().sort("ISLOTNO", 1))


def _wallets(pDb, aUsers: list[dict], dStart: date) -> dict:
    from services.wallet import wallet_write as ww  # noqa: PLC0415
    vSave = {}
    for u in aUsers:
        for sName, sType, nInit, bSave in dd.vWALLETS[u["ISLOTNO"]]:
            v = ww.create_wallet(pDb, u, {"name": sName, "type": sType, "initialBalance": nInit,
                                          "openDate": dStart.isoformat(), "isSavings": bSave})
            if bSave:
                vSave[u["IUSERID"]] = v
        if u["ISLOTNO"] in dd.vCARD:
            sName, nLimit, nDue = dd.vCARD[u["ISLOTNO"]]
            ww.create_wallet(pDb, u, {"name": sName, "type": "CREDIT", "initialBalance": 0,
                                      "openDate": dStart.isoformat(), "creditLimit": nLimit, "dueDay": nDue})
    return vSave


def _patch_sim(dStart: date):
    import scripts.seed_demo_sim as sim  # noqa: PLC0415
    sim.sNOTE = ""
    sim.vSPEND, sim.vBUDGET_SHARE, sim.vUSER_CFG = dd.vSPEND, dd.vBUDGET_SHARE, dd.vUSER_CFG
    sim.nPARTNER_TRF, sim.nFAMILY, sim.aCONTRACTS = dd.nPARTNER_TRF, dd.nFAMILY, dd.aCONTRACTS
    sim.aPROD_CATS, sim.aEVENTS, sim.vSKIP_PLAN = dd.aEXTRA_CATS, dd.events(dStart), set()
    sim.aSINKING = []  # goal dibuat & disetor oleh modul ini (bukan Sim)
    sim.dSERVICE_PAID, sim.dPARTNER_BACK = date(1900, 1, 1), dd.partner_back(dStart)
    sim.run_txn = _no_txn
    return sim


class _Goals:
    """Goal pribadi Bima + goal bersama pernikahan (pos dari template, agenda persiapan, setoran)."""

    def __init__(self, pDb, aUsers, vSave, vSim, dStart: date, sStartCode: str):
        from services.goal import goal_service as gs  # noqa: PLC0415
        from services.period import period_service as prd  # noqa: PLC0415
        self.db, self.aUsers, self.vSave, self.sim = pDb, aUsers, vSave, vSim
        self.vIds, u1, self.dStart = {}, aUsers[0], dStart
        for sName, nTarget, sDead in dd.sinking(dStart, prd.add_months, sStartCode):
            v = gs.create_goal(pDb, u1, {"name": sName, "scope": "PERSONAL", "target": nTarget, "deadline": sDead,
                                         "emergency": sName == "Dana Darurat"})
            self.vIds[sName] = v["IGOALID"] if isinstance(v, dict) and "IGOALID" in v else \
                pDb["MYFFAFIN_MSTGOALS"].find_one({"VGOALNM": sName})["IGOALID"]
        self.dEvent = dStart + timedelta(days=30 * dd.nWEDDING_MONTHS)
        sDead = prd.add_months(sStartCode, dd.nWEDDING_MONTHS)
        gs.create_goal(pDb, u1, {"name": dd.sWEDDING, "scope": "JOINT", "target": dd.nWEDDING_TARGET,
                                 "deadline": sDead, "eventDate": self.dEvent.isoformat(), "mySharePct": 55})
        self.iWed = pDb["MYFFAFIN_MSTGOALS"].find_one({"VGOALNM": dd.sWEDDING})["IGOALID"]
        self._wedding_detail(sStartCode, sDead, prd)

    def _wedding_detail(self, sStartCode: str, sDead: str, prd) -> None:
        from services.goal import goal_agenda as gai  # noqa: PLC0415 (goal_agenda memuat ulang apply dari _io)
        from services.goal import goal_import as gx  # noqa: PLC0415
        from services.goal import goal_setoran as gp  # noqa: PLC0415
        from services.goal import goal_templates as gtp  # noqa: PLC0415
        u1, vT = self.aUsers[0], gtp.vTEMPLATES["WEDDING"]
        aRows = [{"pos": p, "group": g, "item": i, "budget": round(b * dd.nWEDDING_SCALE / 50_000) * 50_000,
                  "note": n or None} for p, g, i, b, n in vT["Rows"]]
        gx.apply(self.db, u1, self.iWed, aRows, None)
        aAg = [{"title": t, "target": (self.dEvent - timedelta(days=n)).isoformat(), "pic": "Berdua"}
               for t, n in vT["Agenda"]]
        gai.apply(self.db, u1, self.iWed, aAg)
        nPer = prd.code_diff(sDead, sStartCode) + 1
        nEach = -(-dd.nWEDDING_TARGET // (nPer * 100_000)) * 100_000  # dibulatkan ke atas
        gp.set_plan(self.db, u1, self.iWed, [{"period": prd.add_months(sStartCode, k), "amount": nEach}
                                             for k in range(nPer)])

    def daily(self, dDay: date) -> None:
        from services.goal import goal_agenda as ga  # noqa: PLC0415
        from services.goal import goal_move as gm  # noqa: PLC0415
        u1 = self.aUsers[0]
        if dDay.day == 26:  # sehari setelah gajian: isi ulang tunai & e-wallet, lalu setor ke goal
            self._topup(dDay)
            for u, nAmt in zip(self.aUsers, dd.nWEDDING_DEPOSIT, strict=False):
                self._in(gm, u, self.iWed, nAmt, dDay)
            for sName, iG in self.vIds.items():
                self._in(gm, u1, iG, {"Dana Darurat": 350_000, "Liburan Akhir Tahun": 300_000}.get(sName, 150_000), dDay)
        for nDay, sItem, nAmt in dd.aWEDDING_PAY:  # DP vendor dibayar dari uang goal di dompet tabungan
            if dDay == self.dStart + timedelta(days=nDay):
                vIt = self.db["MYFFAFIN_MSTGOALITEMS"].find_one({"IGOALID": self.iWed, "VITEMNM": sItem})
                vHold = self.vSave.get(u1["IUSERID"])
                if vIt and vHold:
                    self.sim._try("wedding payment", gm.move, self.db, u1, self.iWed, "OUT", {
                        "mode": "SPENT", "walletId": vHold["IWALLETID"], "categoryId": self.sim.vCat.get("Other Expense"),
                        "goalItemId": vIt["IITEMID"], "amount": nAmt, "date": dDay.isoformat(), "note": f"DP {sItem}"})
        for a in self.db["MYFFAFIN_TXNGOALAGENDA"].find({"IGOALID": self.iWed, "BDONE": {"$ne": "Y"}}):
            if str(a.get("DTARGET") or "")[:10] == dDay.isoformat() and random.random() < 0.85:
                self.sim._try("agenda done", ga.set_done, self.db, u1, a["IAGENDAID"], True, dDay)

    def _topup(self, dDay: date) -> None:
        from services.transaction import transfer_service as tfs  # noqa: PLC0415
        for u in self.aUsers:
            vMain = self.sim._main(u)
            for w in self.sim.vWallets[u["IUSERID"]]:
                if vMain and w["IWALLETID"] != vMain["IWALLETID"]:
                    self.sim._try("top up", tfs.create, self.db, u, {
                        "type": "SELF", "fromWalletId": vMain["IWALLETID"], "toWalletId": w["IWALLETID"],
                        "amount": 400_000 if w["VWALLETTYP"] == "CASH" else 300_000, "date": dDay.isoformat(),
                        "note": "Isi ulang"}, _no_txn)

    def _in(self, gm, u: dict, iGoal: int, nAmt: int, dDay: date) -> None:
        from services.goal import goal_service as gs  # noqa: PLC0415
        vMain, vHold = self.sim._main(u), self.vSave.get(u["IUSERID"])
        vG = self.db["MYFFAFIN_MSTGOALS"].find_one({"IGOALID": iGoal})
        if vG and vG["VSCOPE"] != "JOINT":  # goal pribadi: berhenti setor kalau target sudah tercapai
            dLeft = float(str(vG["MTARGET"])) - float(str(gs.goal_balances(self.db, [iGoal]).get(iGoal, 0)))
            nAmt = int(min(nAmt, max(0, dLeft)))
        if vMain and vHold and nAmt > 0:
            self.sim._try("goal deposit", gm.move, self.db, u, iGoal, "IN", {
                "walletId": vMain["IWALLETID"], "toWalletId": vHold["IWALLETID"], "amount": nAmt,
                "date": dDay.isoformat()})


def build(dToday: date | None = None, nSeed: int = 7) -> dict[str, list]:
    """Buat seluruh data demo s.d. dToday (default: hari ini WIB). Mengembalikan isi semua collection."""
    from services.period import period_service as prd  # noqa: PLC0415
    from services.settings import settings_service as sts  # noqa: PLC0415
    from services.settings import setup_service as sus  # noqa: PLC0415
    dToday = dToday or today_wib()
    random.seed(nSeed)
    vDb = _fresh_db()
    tok = set_sim_today(dToday)
    import services.transaction.transaction_service as tsv  # noqa: PLC0415
    fnWarn, tsv._warnings = tsv._warnings, lambda *a, **k: []  # peringatan saldo tidak dipakai simulasi; ±30% lebih cepat
    try:
        nStartDay = prd.get_global_config(vDb).get("ISTARTDAY", 24)
        sStartCode = prd.add_months(prd.natural_code_for(dToday, nStartDay), -(dd.nMONTHS - 1))
        dStart = prd.natural_start(sStartCode, nStartDay)
        set_sim_today(dStart)
        aUsers = _users(vDb)
        prd.current_period(vDb)
        sts.set_go_live(vDb, aUsers[0], sStartCode)
        vSave = _wallets(vDb, aUsers, dStart)
        sus.finish_setup(vDb, aUsers[0])
        sim = _patch_sim(dStart)
        S = sim.Sim(vDb)
        S.vWallets = {k: [w for w in v if w.get("BSAVINGS") != "Y"] for k, v in S.vWallets.items()}
        S.daily_job()
        S.setup(dStart)
        S.iHold = None  # semua dompet harian boleh dipakai belanja (uang goal ada di dompet tabungan)
        G = _Goals(vDb, aUsers, vSave, S, dStart, sStartCode)
        sLast, dDay = None, dStart
        while dDay <= dToday:
            set_sim_today(dDay)
            S.daily_job()
            vP = prd.current_period(vDb)
            if vP["VPERIODCD"] != sLast:
                if sLast:
                    S.close(sLast)
                S.plan(vP["VPERIODCD"])
                sLast = vP["VPERIODCD"]
            S.recurring_due(dDay)
            S.bills_due(dDay)
            S.splits(dDay)
            S.spend(dDay)
            S.events(dDay)
            G.daily(dDay)
            if dDay < dToday:
                S.period_end(dDay, vP)
            dDay += timedelta(days=1)
        set_sim_today(dToday)
        S.daily_job()
    finally:
        tsv._warnings = fnWarn
        set_sim_today(None)
        del tok
    vOut = {c: list(vDb[c].find()) for c in vDb.list_collection_names()}
    vOut["_meta"] = [{"Built": dToday.isoformat(), "Counts": S.vCount, "Errors": S.aErrors}]
    return vOut
