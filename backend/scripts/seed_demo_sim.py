# =========================
# SIMULASI DATA DEMO (dipakai scripts/seed_demo.py) - semua lewat service aplikasi, catatan berawalan [DEMO]
# Modul yang diisi:
#   Income & Expense : belanja harian acak (kategori default), gaji & tagihan lewat Recurring
#   Recurring        : gaji (ADJUSTMENT, tgl 27 / 25), listrik-air-internet (ADJUSTMENT, tgl 5),
#                      langganan (FLAT, tgl 12), transfer pasangan slot 1 -> slot 2 (tgl 28); dikonfirmasi saat jatuh tempo
#   Installments     : slot 1 = kredit motor (LOAN, 12x) + PayLater (3x) ; slot 2 = PayLater (6x); dibayar saat jatuh tempo
#   Split Bill       : slot 1 bayar penuh (ONEPAYS) ±tiap 9 hari, slot 2 bagi bayar (EACH) ±tiap 13 hari
#                      lalu dikonfirmasi slot 1 hari itu juga; slot 2 melunasi utang split tgl 26 (Transfer SETTLE)
#   Savings Goals    : sinking fund PBB / pajak motor / service motor (setoran tgl 28, service dibayar dari goal)
#   Budgets          : Plan + budget kategori tiap periode (jika belum disimpan)
#   Period Closing   : cek saldo hari terakhir periode, lalu Close keesokan harinya
#   Rancangan budget baru (untuk dianalisis):
#     Kategori sama dengan Prod (Rokok, Family, THR, Allowance, Incentive, Transport) + tanda Regular / Fixed
#     Family tiap gajian (Fixed), pengeluaran One-off (service motor, HP), income tidak tetap (Allowance, Incentive),
#     transfer pasangan dua arah, dan plan slot 1 sengaja TIDAK disimpan di Jan & Feb 27 (terbawa dari Dec 26)
# =========================
import random
from datetime import date, timedelta
from decimal import Decimal

from core.database import run_txn
from core.money import to_dec
from core.settings import get_settings
from core.timeutil import wib_date
from services.budget import budget_service as bs
from services.closing import closing_auto as ca
from services.closing import closing_recon as cr
from services.closing import closing_service as cs
from services.goal import goal_move as gm
from services.goal import goal_service as gs
from services.installment import installment_bill as ib
from services.installment import installment_contract as ic
from services.installment.installment_common import outstanding
from services.period import period_service as prd
from services.recurring import recurring_item as ri
from services.recurring import recurring_template as rt
from services.settings import category_service as cats
from services.split import split_partner as sp
from services.split import split_service as ss
from services.transaction import transaction_service as ts
from services.transaction import transfer_service as tfs
from services.transaction.txn_common import TxnError

sNOTE = "[DEMO]"
# nama kategori: (min, max, peluang per hari, dompet yang disukai)
vSPEND = {
    "Food & Dining": (25_000, 90_000, 0.85, "any"),
    "Groceries": (80_000, 350_000, 0.22, "main"),
    "Transportation": (15_000, 60_000, 0.6, "any"),
    "Shopping": (100_000, 450_000, 0.06, "main"),
    "Personal Care": (30_000, 150_000, 0.05, "any"),
    "Entertainment": (50_000, 200_000, 0.05, "any"),
    "Household": (40_000, 250_000, 0.06, "main"),
    "Health": (50_000, 300_000, 0.03, "main"),
    "Rokok": (30_000, 35_000, 0.5, "cash"),
}
vBUDGET_SHARE = {"Food & Dining": 0.32, "Groceries": 0.16, "Transportation": 0.12, "Bills & Utilities": 0.15,
                 "Shopping": 0.06, "Household": 0.04, "Rokok": 0.05}
vUSER_CFG = {1: {"Salary": 8_000_000, "PayDay": 27, "Expected": 7_500_000, "Partner": -2_000_000, "Scale": 0.7},
             2: {"Salary": 6_000_000, "PayDay": 25, "Expected": 5_500_000, "Partner": 2_000_000, "Scale": 0.5}}
nPARTNER_TRF = 2_000_000
# (slot, nama, jenis, cicilan, tenor, tgl jatuh tempo, mulai berapa bulan setelah bulan go-live/mulai)
aCONTRACTS = [(1, "Kredit Motor", "LOAN", 760_000, 12, 10, 1), (1, "Shopee PayLater", "PAYLATER", 215_000, 3, 5, 2),
              (2, "Kredivo", "PAYLATER", 300_000, 6, 15, 1)]
aSINKING = [("Sinking: PBB", 350_000, "2027-08"), ("Sinking: Pajak motor", 300_000, "2027-11"),
            ("Sinking: Service motor", 600_000, "2027-02")]
dSERVICE_PAID = date(2027, 2, 10)
# kategori yang ada di Prod (nama, tipe, tanda): Regular untuk income tetap, Fixed untuk pengeluaran tetap
aPROD_CATS = [("Salary", "INCOME", "regular"), ("THR", "INCOME", None), ("Allowance", "INCOME", None),
              ("Incentive", "INCOME", None), ("Transport", "INCOME", None), ("Rokok", "EXPENSE", None),
              ("Family", "EXPENSE", "fixed"), ("Subscriptions", "EXPENSE", "fixed"),
              ("Bills & Utilities", "EXPENSE", "fixed")]
# kejadian khusus: (tanggal, slot, jenis, kategori, nominal, one-off, catatan)
aEVENTS = [(date(2026, 12, 15), 1, "EXPENSE", "Transportation", 450_000, True, "Service motor besar"),
           (date(2026, 12, 30), 2, "INCOME", "Incentive", 1_500_000, False, "Insentif"),
           (date(2027, 1, 28), 1, "EXPENSE", "Shopping", 1_250_000, True, "HP baru"),
           (date(2027, 1, 27), 1, "INCOME", "Allowance", 1_000_000, False, "Allowance"),
           (date(2027, 2, 14), 2, "EXPENSE", "Shopping", 600_000, True, "Hadiah")]
nFAMILY = 800_000          # slot 1 kirim ke keluarga setiap gajian (Fixed)
dPARTNER_BACK = date(2027, 2, 10)   # slot 2 transfer balik ke slot 1 (partner dua arah)
vSKIP_PLAN = {(1, "2027-01"), (1, "2027-02")}   # plan tidak disimpan -> terbawa dari plan tersimpan terakhir


class Sim:
    def __init__(self, pDb):
        self.db = pDb
        self.aUsers = list(pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}).sort("ISLOTNO", 1))
        self.vCat = {c["VCATNM"]: c["ICATID"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find({"BACTIVE": "Y"})}
        self.vWallets = {u["IUSERID"]: list(pDb["MYFFAFIN_MSTWALLETS"].find(
            {"IUSERID": u["IUSERID"], "VSTATUS": "ACTIVE", "VWALLETTYP": {"$ne": "CREDIT"}})) for u in self.aUsers}
        self.vCount, self.aErrors, self.vGoals = {}, [], {}
        self.iHold = None  # dompet tempat uang sinking fund (tidak dipakai belanja acak)

    # ---------- bantu ----------
    def _try(self, sWhat: str, fn, *aArgs, bLog: bool = True) -> bool:
        try:
            fn(*aArgs)
            self.vCount[sWhat] = self.vCount.get(sWhat, 0) + 1
            return True
        except TxnError as e:
            if bLog:
                self.aErrors.append(f"{get_settings().TEST_TODAY} {sWhat}: {e.sMessage}")
            return False

    def _main(self, pUser: dict) -> dict | None:
        aW = self.vWallets[pUser["IUSERID"]]
        return next((w for w in aW if w["VWALLETTYP"] == "CASHLESS"), None) or next(iter(aW), None)

    def _pick(self, pUser: dict, sPref: str) -> dict | None:
        aW = self.vWallets[pUser["IUSERID"]]
        if sPref == "cash":
            vW = next((w for w in aW if w["VWALLETTYP"] == "CASH"), None)
            if vW:
                return vW
        aFree = [w for w in aW if w["IWALLETID"] != self.iHold]
        if sPref == "any" and aFree and random.random() < 0.5:
            return random.choice(aFree)
        return self._main(pUser)

    def _slot(self, pUser: dict) -> dict:
        return vUSER_CFG.get(pUser.get("ISLOTNO"), vUSER_CFG[2])

    def _pair(self) -> tuple[dict, dict] | None:
        return (self.aUsers[0], self.aUsers[1]) if len(self.aUsers) > 1 else None

    # ---------- disiapkan sekali di awal ----------
    def setup(self, dStart: date) -> None:
        if self.db["MYFFAFIN_MSTRECURS"].find_one({"VNOTE": {"$regex": "^\\[DEMO\\]"}}):
            print("Recurring & cicilan demo sudah ada; tidak dibuat lagi.")
        else:
            self._recurring(dStart)
            self._contracts(dStart)
        self._goals()
        self._categories()
        ri.generate_items(self.db)

    def _categories(self) -> None:
        """Samakan kategori Dev dengan Prod + tanda Regular / Fixed."""
        u = self.aUsers[0]
        for sName, sType, sFlag in aPROD_CATS:
            if sName not in self.vCat:
                self._try("category added", cats.create, self.db, u, sName, sType)
                vC = self.db["MYFFAFIN_MSTCATEGRS"].find_one({"VCATNM": sName, "VCATTYPE": sType})
                if vC:
                    self.vCat[sName] = vC["ICATID"]
            if sFlag and sName in self.vCat:
                self._try("category flag", cats.set_flag, self.db, u, self.vCat[sName], sFlag, True)

    def _recurring(self, dStart: date) -> None:
        for u in self.aUsers:
            c, vW = self._slot(u), self._main(u)
            if not vW:
                continue
            aT = [("INCOME", "Salary", c["Salary"], "ADJUSTMENT", c["PayDay"], "Salary"),
                  ("EXPENSE", "Bills & Utilities", int(650_000 * c["Scale"]), "ADJUSTMENT", 5, "Listrik, air, internet")]
            if u is self.aUsers[0]:
                aT.append(("EXPENSE", "Subscriptions", 55_000, "FLAT", 12, "Langganan"))
            for sType, sCat, nAmt, sMode, nDay, sLbl in aT:
                if sCat in self.vCat:
                    self._try("recurring template", rt.create_template, self.db, u, {
                        "type": sType, "categoryId": self.vCat[sCat], "walletId": vW["IWALLETID"], "amount": nAmt,
                        "mode": sMode, "dayOfMonth": nDay, "startDate": dStart.isoformat(), "note": f"{sNOTE} {sLbl}"})
        vP = self._pair()
        if vP and self._main(vP[0]) and self._main(vP[1]):
            self._try("recurring template", rt.create_template, self.db, vP[0], {
                "type": "TRANSFER", "trfType": "PARTNER", "walletId": self._main(vP[0])["IWALLETID"],
                "toWalletId": self._main(vP[1])["IWALLETID"], "amount": nPARTNER_TRF, "mode": "FLAT", "dayOfMonth": 28,
                "startDate": dStart.isoformat(), "note": f"{sNOTE} Transfer bulanan"})

    def _contracts(self, dStart: date) -> None:
        sBase = prd.natural_code_for(dStart, prd.get_global_config(self.db).get("ISTARTDAY", 24))
        for nSlot, sName, sLiab, nAmt, nTenor, nDue, nAfter in aCONTRACTS:
            u = next((x for x in self.aUsers if x.get("ISLOTNO") == nSlot), None)
            if u:
                self._try("installment contract", ic.create_contract, self.db, u, {
                    "provider": f"{sName} {sNOTE}", "liabType": sLiab, "baseAmount": nAmt, "tenor": nTenor,
                    "dueDay": nDue, "firstDueMonth": prd.add_months(sBase, nAfter), "defaultMode": "FLAT",
                    "note": sNOTE}, run_txn)

    def _goals(self) -> None:
        u = self.aUsers[0]
        vMain = self._main(u)
        if not vMain or not any(w["IWALLETID"] != vMain["IWALLETID"] for w in self.vWallets[u["IUSERID"]]):
            print("Sinking fund dilewati: user pertama butuh minimal 2 dompet non-kartu kredit.")
            return
        aOther = [w for w in self.vWallets[u["IUSERID"]] if w["IWALLETID"] != vMain["IWALLETID"]]
        # uang goal disimpan di dompet non-tunai lain (mis. GoPay); dompet ini tidak dipakai belanja acak
        # supaya uang goal tidak ikut terpakai (saldo dompet bisa minus saat goal dibelanjakan)
        self.iHold = (next((w for w in aOther if w["VWALLETTYP"] == "CASHLESS"), None) or aOther[0])["IWALLETID"]
        for sName, nTarget, sDead in aSINKING:
            vG = self.db["MYFFAFIN_MSTGOALS"].find_one({"VGOALNM": sName, "IOWNERID": u["IUSERID"]})
            if not vG:
                self._try("goal", gs.create_goal, self.db, u, {
                    "name": sName, "scope": "PERSONAL", "target": nTarget, "deadline": sDead, "note": sNOTE})
                vG = self.db["MYFFAFIN_MSTGOALS"].find_one({"VGOALNM": sName, "IOWNERID": u["IUSERID"]})
            if vG:
                self.vGoals[sName] = vG

    # ---------- job & periode ----------
    def daily_job(self) -> None:
        prd.current_period(self.db)
        cs.auto_close_old(self.db)
        ca.auto_close_due(self.db, run_txn)
        prd.lock_old_periods(self.db)
        ri.generate_items(self.db)

    def plan(self, pCode: str) -> None:
        for u in self.aUsers:
            if bs._plan_doc(self.db, u["IUSERID"], pCode) or (u.get("ISLOTNO"), pCode) in vSKIP_PLAN:
                continue  # rencana yang sudah disimpan user tidak ditimpa; vSKIP_PLAN sengaja tidak disimpan
            c = self._slot(u)
            dMin = gs.min_save_this_period(self.db, u["IUSERID"], pCode)
            vOpt = bs.savings_options(self.db, u["IUSERID"], pCode, dMin)
            vRec = next((o for o in vOpt["Options"] if o["Key"] == "RECOMM"), None)
            nSave = max(int(vRec["Amount"]) if vRec else 500_000, int(dMin))
            self._try("plan", bs.save_plan, self.db, u, pCode, {
                "expectedIncome": c["Expected"], "plannedPartner": c["Partner"] if self._pair() else 0,
                "savingsTarget": nSave, "saveOption": "RECOMM" if vRec and nSave == int(vRec["Amount"]) else "CUSTOM"})
            dCap = bs.expense_cap(self.db, u["IUSERID"], pCode)["Cap"]
            aRows = [{"categoryId": self.vCat[n], "amount": int(dCap * Decimal(str(p)) / 10_000) * 10_000}
                     for n, p in vBUDGET_SHARE.items() if n in self.vCat]
            self._try("category budgets", bs.save_budgets, self.db, u, pCode, aRows)

    def period_end(self, dDay: date, vP: dict) -> None:
        """Hari terakhir periode: cek saldo (saldo nyata = saldo aplikasi)."""
        if wib_date(vP["DEND"]) != dDay:
            return
        for u in self.aUsers:
            aRows = [r for r in cr.recon_rows(self.db, u, vP["VPERIODCD"], self.aUsers)["Rows"] if r["Mine"]]
            if aRows:
                self._try("balance check", cr.save_recon, self.db, u, vP["VPERIODCD"],
                          [{"walletId": r["WalletId"], "real": r["App"]} for r in aRows])

    def close(self, sCode: str) -> None:
        vP = self.db[prd.sCOL_PERIODS].find_one({"VPERIODCD": sCode})
        if vP and vP["VSTATUS"] == "OPEN":
            self._try("period closed", cs.close, self.db, self.aUsers[0], sCode, run_txn)

    # ---------- per hari ----------
    def recurring_due(self, dDay: date) -> None:
        for u in self.aUsers:
            for vI in self.db[ri.sCOL_I].find({"IUSERID": u["IUSERID"], "VSTATUS": "PENDING"}).sort("DDUEDATE", 1):
                if wib_date(vI["DDUEDATE"]) > dDay:
                    continue
                vR = self.db["MYFFAFIN_MSTRECURS"].find_one({"IRECURID": vI["IRECURID"]})
                nPlan = int(to_dec(vI["MPLANAMT"]))
                if vR["VMODE"] == "FLAT":
                    nAmt = nPlan
                elif vR["VTRANSTYPE"] == "INCOME":
                    nAmt = nPlan + random.choice([-500_000, 0, 0, 250_000])  # gaji tidak tetap
                else:
                    nAmt = nPlan + random.randrange(-50_000, 90_001, 1_000)
                self._try("recurring confirmed", ri.confirm_item, self.db, u, vI["IRECITID"],
                          {"amount": nAmt, "date": dDay.isoformat()}, run_txn)

    def bills_due(self, dDay: date) -> None:
        for u in self.aUsers:
            vW = self._main(u)
            aS = self.db["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": u["IUSERID"], "VSTATUS": "ACTIVE",
                                                     "BHISTORIC": {"$ne": "Y"}, "VPAYSTAT": {"$ne": "PAID"}})
            for s in sorted(aS, key=lambda x: x["DDUEDATE"]):
                if wib_date(s["DDUEDATE"]) == dDay and vW:
                    dLeft = outstanding(s) if s["VCONFSTAT"] == "CONFIRMED" else to_dec(s["MBASEAMT"])
                    self._try("installment paid", ib.record_payment, self.db, u, s["ISCHEDID"], {
                        "walletId": vW["IWALLETID"], "amount": int(dLeft), "date": dDay.isoformat(),
                        "note": sNOTE}, run_txn)

    def splits(self, dDay: date) -> None:
        vP = self._pair()
        if not vP or "Food & Dining" not in self.vCat:
            return
        u1, u2 = vP
        nOrd = dDay.toordinal()
        if nOrd % 9 == 0:
            nTot = random.randrange(150_000, 400_001, 1_000)
            self._try("split (paid in full)", ss.create, self.db, u1, {
                "date": dDay.isoformat(), "categoryId": self.vCat["Food & Dining"], "total": nTot,
                "myShare": nTot // 2, "walletId": self._main(u1)["IWALLETID"], "mode": "ONEPAYS",
                "note": f"{sNOTE} Makan berdua"}, run_txn)
        if nOrd % 13 == 0:
            nTot = random.randrange(100_000, 250_001, 1_000)
            n0 = self.db[ss.sCOL_S].count_documents({})
            if self._try("split (each pays)", ss.create, self.db, u2, {
                    "date": dDay.isoformat(), "categoryId": self.vCat["Food & Dining"], "total": nTot,
                    "myShare": nTot // 2, "walletId": self._main(u2)["IWALLETID"], "mode": "EACH",
                    "note": f"{sNOTE} Jajan berdua"}, run_txn) and self.db[ss.sCOL_S].count_documents({}) > n0:
                iId = self.db[ss.sCOL_S].find_one(sort=[("ISPLITID", -1)])["ISPLITID"]
                # pasangan mengonfirmasi bagiannya di hari yang sama (dibayar dari dompetnya sendiri)
                self._try("split confirmed", sp.confirm, self.db, u1, iId, self._main(u1)["IWALLETID"], run_txn)
        if dDay.day == 26:  # pasangan melunasi utang split
            dOwe = -sp.split_balance(self.db, u2["IUSERID"], u1["IUSERID"])
            if dOwe > 0:
                self._try("split payback", tfs.create, self.db, u2, {
                    "type": "SETTLE", "fromWalletId": self._main(u2)["IWALLETID"],
                    "toWalletId": self._main(u1)["IWALLETID"], "amount": int(dOwe), "date": dDay.isoformat(),
                    "note": f"{sNOTE} Bayar split"}, run_txn)

    def spend(self, dDay: date) -> None:
        for u in self.aUsers:
            nScale = self._slot(u)["Scale"]
            for sName, (nMin, nMax, nP, sPref) in vSPEND.items():
                if sName not in self.vCat or random.random() > nP * nScale:
                    continue
                nAmt = random.randrange(nMin, nMax + 1, 500)
                # dompet pilihan dulu; jika saldonya kurang (mis. Cash habis) bayar dari dompet utama
                aTry = list(dict.fromkeys(w["IWALLETID"] for w in (self._pick(u, sPref), self._main(u)) if w))
                for i, iW in enumerate(aTry):
                    if self._try("expense", ts.create, self.db, u, {
                            "type": "EXPENSE", "walletId": iW, "categoryId": self.vCat[sName],
                            "amount": nAmt, "date": dDay.isoformat(), "note": sNOTE}, run_txn,
                            bLog=i == len(aTry) - 1):
                        break

    def events(self, dDay: date) -> None:
        """Family tiap gajian, income tidak tetap, pengeluaran one-off, transfer balik dari pasangan."""
        vBySlot = {u.get("ISLOTNO"): u for u in self.aUsers}
        u1 = vBySlot.get(1)
        if u1 and "Family" in self.vCat and dDay.day == self._slot(u1)["PayDay"] and self._main(u1):
            self._try("family", ts.create, self.db, u1, {
                "type": "EXPENSE", "walletId": self._main(u1)["IWALLETID"], "categoryId": self.vCat["Family"],
                "amount": nFAMILY, "date": dDay.isoformat(), "note": f"{sNOTE} Kirim keluarga"}, run_txn)
        for dE, nSlot, sType, sCat, nAmt, bOne, sLbl in aEVENTS:
            u = vBySlot.get(nSlot)
            if dE == dDay and u and sCat in self.vCat and self._main(u):
                self._try("one-off" if bOne else "extra income", ts.create, self.db, u, {
                    "type": sType, "walletId": self._main(u)["IWALLETID"], "categoryId": self.vCat[sCat],
                    "amount": nAmt, "date": dDay.isoformat(), "oneOff": bOne, "note": f"{sNOTE} {sLbl}"}, run_txn)
        vP = self._pair()
        if vP and dDay == dPARTNER_BACK and self._main(vP[0]) and self._main(vP[1]):
            self._try("partner back", tfs.create, self.db, vP[1], {
                "type": "PARTNER", "fromWalletId": self._main(vP[1])["IWALLETID"],
                "toWalletId": self._main(vP[0])["IWALLETID"], "amount": 500_000, "date": dDay.isoformat(),
                "note": f"{sNOTE} Transfer balik"}, run_txn)

    def goals(self, dDay: date, sCode: str) -> None:
        u = self.aUsers[0]
        vMain = self._main(u)
        aOther = [w for w in self.vWallets[u["IUSERID"]] if vMain and w["IWALLETID"] != vMain["IWALLETID"]]
        vHold = next((w for w in aOther if w["IWALLETID"] == self.iHold), None)
        if not self.vGoals or not vHold:
            return
        vBal = gs.goal_balances(self.db, [g["IGOALID"] for g in self.vGoals.values()])
        for sName, vG in self.vGoals.items():
            dBal = to_dec(vBal.get(vG["IGOALID"], 0))
            dLeft = to_dec(vG["MTARGET"]) - dBal
            if dDay.day == 28 and dLeft > 0 and vG["VDEADPRD"] >= sCode:
                nPer = prd.code_diff(vG["VDEADPRD"], sCode) + 1
                nAmt = int((dLeft / max(1, nPer) / 1000).to_integral_value()) * 1000 or int(dLeft)
                self._try("goal deposit", gm.move, self.db, u, vG["IGOALID"], "IN", {
                    "walletId": vMain["IWALLETID"], "toWalletId": vHold["IWALLETID"],
                    "amount": min(nAmt, int(dLeft)), "date": dDay.isoformat(), "note": sNOTE})
            if sName.endswith("Service motor") and dDay == dSERVICE_PAID and dBal > 0:
                iCat = self.vCat.get("Transportation") or self.vCat.get("Other Expense")
                self._try("goal spent", gm.move, self.db, u, vG["IGOALID"], "OUT", {
                    "mode": "SPENT", "walletId": vHold["IWALLETID"], "categoryId": iCat, "amount": int(dBal),
                    "date": dDay.isoformat(), "note": f"{sNOTE} Service motor (dari sinking fund)"})


def next_day(dDay: date) -> date:
    return dDay + timedelta(days=1)
