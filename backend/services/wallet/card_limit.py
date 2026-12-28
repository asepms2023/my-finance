# =========================
# SISA LIMIT KARTU KREDIT
# Sisa limit = limit − tagihan kartu belum dibayar (saldo minus dompet kartu) − limit yang terpakai cicilan kartu.
# Cicilan kartu (VLIABTYPE CREDITCARD) yang ditautkan ke dompet kartu (ICARDWID) menahan limit sebesar
# POKOK cicilan yang belum dibayar: per jadwal = min(sisa bayar jadwal, total pinjaman ÷ tenor).
# Total pinjaman kosong -> pakai sisa bayar jadwal (sudah termasuk bunga, jadi sedikit lebih ketat).
# Jadwal yang sudah lunas / dibatalkan (termasuk karena dilunasi lebih awal) langsung membebaskan limitnya.
# Cicilan kartu dibayar lewat modul Installments dari dompet bank, jadi tidak terhitung dua kali dengan saldo kartu.
# =========================
from decimal import Decimal

from core.money import to_dec

dZERO = Decimal("0")


def blocked_by_card(pDb, pWalletIds: list[int]) -> dict[int, dict]:
    """{IWALLETID kartu: {"Blocked": Decimal, "Count": jumlah cicilan aktif yang masih menahan limit}}."""
    from services.installment.installment_common import outstanding  # noqa: PLC0415

    vOut = {i: {"Blocked": dZERO, "Count": 0} for i in pWalletIds}
    aC = list(pDb["MYFFAFIN_MSTINSTALLS"].find({"VLIABTYPE": "CREDITCARD", "VSTATUS": "ACTIVE",
                                                "ICARDWID": {"$in": list(pWalletIds)}}))
    if not aC:
        return vOut
    vC = {c["IINSTLID"]: c for c in aC}
    for s in pDb["MYFFAFIN_TXNSCHEDS"].find({"IINSTLID": {"$in": list(vC)}, "VSTATUS": "ACTIVE",
                                            "VPAYSTAT": {"$ne": "PAID"}}):
        c = vC[s["IINSTLID"]]
        dLeft = outstanding(s)
        if dLeft <= 0:
            continue
        if c.get("MPRINCIPAL") is not None and c.get("ITENOR"):
            dLeft = min(dLeft, to_dec(c["MPRINCIPAL"]) / c["ITENOR"])
        vOut[c["ICARDWID"]]["Blocked"] += dLeft
        vOut[c["ICARDWID"]].setdefault("_ids", set()).add(c["IINSTLID"])
    for v in vOut.values():
        v["Count"] = len(v.pop("_ids", ()))
        v["Blocked"] = v["Blocked"].quantize(Decimal("0.01"))
    return vOut


def unlinked_count(pDb, pUserId: int) -> int:
    """Cicilan kartu aktif yang belum dipilih kartunya (belum ikut dihitung di sisa limit)."""
    return pDb["MYFFAFIN_MSTINSTALLS"].count_documents({"IUSERID": pUserId, "VLIABTYPE": "CREDITCARD",
                                                         "VSTATUS": "ACTIVE", "ICARDWID": None})
