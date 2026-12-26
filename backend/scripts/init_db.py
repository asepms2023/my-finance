# =========================
# INISIALISASI DATABASE MY FINANCE (MYFFAFIN)
# Membuat 20 collection, index (penamaan AHM-IT-STD-GEN), sequence,
# konfigurasi global, dan kategori awal.
#
# Aman dijalankan berulang kali (idempotent): yang sudah ada tidak diubah.
# Jalankan dari folder backend:  python -m scripts.init_db
# =========================
import sys
from datetime import datetime, timezone

from bson.decimal128 import Decimal128
from pymongo import ASCENDING, IndexModel
from pymongo.errors import CollectionInvalid, OperationFailure, PyMongoError

from core.database import get_db
from core.sequence import next_seq
from core.settings import get_settings

sAPP = "MYFFAFIN"


def _ix(sName: str, aFields: list[str], **vOpts) -> IndexModel:
    return IndexModel([(sField, ASCENDING) for sField in aFields], name=sName, **vOpts)


# =========================
# SKEMA: (identifikasi tabel, field PK, nama index PK, pakai sequence?, index tambahan)
# =========================
aSCHEMA = [
    ("MSTUSERS", "IUSERID", "MFAUSER_PK", True, [
        # Username & email disimpan huruf kecil oleh aplikasi -> unique biasa sudah case-insensitive
        _ix("MFAUSER_UK_1", ["VUSERNAME"], unique=True),
        _ix("MFAUSER_UK_2", ["VEMAILPRI"], unique=True),
        _ix("MFAUSER_UK_3", ["ISLOTNO"], unique=True, partialFilterExpression={"BACTIVE": "Y"}),
        _ix("MFAUSER_UK_4", ["VEMAILSEC"], unique=True, partialFilterExpression={"VEMAILSEC": {"$type": "string"}}),
    ]),
    ("TXNOTPS", "IOTPID", "XFAOTP_PK", True, [
        # TTL hanya untuk membersihkan data lama; masa berlaku OTP dicek di kode (DEXPIRES)
        _ix("IX_TXNOTPS_FAFIN_1", ["DCREATED"], expireAfterSeconds=3600),
    ]),
    ("MSTWALLETS", "IWALLETID", "MFAWALLT_PK", True, [
        _ix("IX_MSTWALLETS_FAFIN_1", ["IUSERID", "VSTATUS"]),
    ]),
    ("MSTCATEGRS", "ICATID", "MFACATEG_PK", True, [
        _ix("MFACATEG_UK_1", ["VCATNM", "VCATTYPE"], unique=True),
    ]),
    ("MSTPERIODS", "VPERIODCD", "MFAPERIO_PK", False, [
        _ix("IX_MSTPERIODS_FAFIN_1", ["DSTART", "DEND"]),
    ]),
    ("MSTGOALITEMS", "IITEMID", "MFAGITEM_PK", True, [   # pos / kelompok / item goal
        _ix("IX_MSTGOALITEMS_FAFIN_1", ["IGOALID", "IPARENTID"]),
    ]),
    ("TXNGOALAGENDA", "IAGENDAID", "XFAGAGND_PK", True, [   # Persiapan (agenda) goal
        _ix("IX_TXNGOALAGENDA_FAFIN_1", ["IGOALID", "DTARGET"]),
    ]),
    ("TXNDEVICES", "IDEVID", "XFADEVIC_PK", True, [   # perangkat tepercaya untuk login PIN
        _ix("XFADEVIC_UK_1", ["VTOKHASH"], unique=True),
        _ix("IX_TXNDEVICES_FAFIN_1", ["IUSERID", "VSTATUS"]),
    ]),
    ("TXNTRANS", "ITRANSID", "XFATRANS_PK", True, [
        _ix("IX_TXNTRANS_FAFIN_1", ["IUSERID", "VPERIODCD"]),
        _ix("IX_TXNTRANS_FAFIN_2", ["IWALLETID"]),
        _ix("XFATRANS_UK_1", ["ISCHEDID"], unique=True,
            partialFilterExpression={"VSOURCE": "INSTALLMENT", "VSTATUS": "ACTIVE"}),
    ]),
    ("TXNTRANSFRS", "ITRFID", "XFATRFER_PK", True, [
        _ix("IX_TXNTRANSFRS_FAFIN_1", ["VPERIODCD", "DTRFDT"]),
    ]),
    ("MSTINSTALLS", "IINSTLID", "MFAINSTL_PK", True, [
        _ix("IX_MSTINSTALLS_FAFIN_1", ["IUSERID", "VSTATUS"]),
    ]),
    ("TXNSCHEDS", "ISCHEDID", "XFASCHED_PK", True, [
        _ix("XFASCHED_UK_1", ["IINSTLID", "ISEQNO"], unique=True),
        _ix("IX_TXNSCHEDS_FAFIN_1", ["DDUEDATE", "VPAYSTAT"]),
        _ix("IX_TXNSCHEDS_FAFIN_2", ["IUSERID", "VPERIODCD"]),
    ]),
    ("TXNPAYMENTS", "IPAYID", "XFAPAYMT_PK", True, [
        _ix("IX_TXNPAYMENTS_FAFIN_1", ["ISCHEDID"]),
    ]),
    ("MSTGOALS", "IGOALID", "MFAGOAL_PK", True, []),
    ("TXNGOALTRXS", "IGLTRXID", "XFAGLTRX_PK", True, [
        _ix("IX_TXNGOALTRXS_FAFIN_1", ["IGOALID"]),
    ]),
    ("TXNPLANS", "IPLANID", "XFAPLAN_PK", True, [
        _ix("XFAPLAN_UK_1", ["IUSERID", "VPERIODCD"], unique=True),
    ]),
    ("MSTCONFIGS", "ICONFIGID", "MFACONFG_PK", True, [
        _ix("MFACONFG_UK_1", ["IUSERID"], unique=True),
    ]),
    ("HISSNAPS", "ISNAPID", "HFASNAP_PK", True, [
        _ix("HFASNAP_UK_1", ["VPERIODCD", "IUSERID"], unique=True),
    ]),
    ("LOGAUDITS", "IAUDITID", "LFAAUDIT_PK", True, [
        _ix("IX_LOGAUDITS_FAFIN_1", ["DLOGDT"]),
    ]),
    ("MSTSEQS", "VSEQNM", "MFASEQ_PK", False, []),
    ("MSTRECURS", "IRECURID", "MFARECUR_PK", True, [
        _ix("IX_MSTRECURS_FAFIN_1", ["IUSERID", "BACTIVE"]),
    ]),
    ("TXNRECURS", "IRECITID", "XFARECIT_PK", True, [
        _ix("XFARECIT_UK_1", ["IRECURID", "VPERIODCD"], unique=True),
    ]),
    ("TXNSPLITS", "ISPLITID", "XFASPLIT_PK", True, [
        _ix("IX_TXNSPLITS_FAFIN_1", ["IPARTNERID", "VPRTSTAT"]),
    ]),
    ("TXNRECONS", "IRECONID", "XFARECON_PK", True, [   # cocokkan saldo saat Period Closing
        _ix("XFARECON_UK_1", ["VPERIODCD", "IWALLETID"], unique=True),
    ]),
    ("LOGNOTIFS", "INOTIFID", "LFANOTIF_PK", True, [   # pengingat email yang sudah terkirim (anti-dobel)
        _ix("LFANOTIF_UK_1", ["VNOTIFKEY"], unique=True),
    ]),
]

# =========================
# KATEGORI AWAL (dipakai berdua, bisa ditambah/diubah dari aplikasi)
# =========================
aDEFAULT_CATEGORIES = [
    ("Salary", "INCOME"), ("Bonus / THR", "INCOME"), ("Other Income", "INCOME"),
    ("Food & Dining", "EXPENSE"), ("Groceries", "EXPENSE"), ("Transportation", "EXPENSE"),
    ("Bills & Utilities", "EXPENSE"), ("Shopping", "EXPENSE"), ("Health", "EXPENSE"),
    ("Personal Care", "EXPENSE"), ("Subscriptions", "EXPENSE"),
    ("Entertainment", "EXPENSE"), ("Household", "EXPENSE"), ("Bank Fee", "EXPENSE"),
    ("Other Expense", "EXPENSE"),
    ("Installment", "DEBT"),
]


def _now() -> datetime:
    return datetime.now(timezone.utc)


# =========================
# LANGKAH 1: COLLECTION + INDEX + SEQUENCE
# =========================
def setup_collections(vDb) -> None:
    aExisting = set(vDb.list_collection_names())

    for sIdent, sPkField, sPkIndex, bUseSeq, aIndexes in aSCHEMA:
        sName = f"{sAPP}_{sIdent}"

        try:
            if sName in aExisting:
                raise CollectionInvalid(sName)
            vDb.create_collection(sName)
            print(f"  + Collection dibuat : {sName}")
        except CollectionInvalid:
            # Sudah ada (termasuk MSTSEQS yang otomatis terbentuk saat sequence pertama dibuat)
            print(f"  = Collection ada   : {sName}")

        aAll = [_ix(sPkIndex, [sPkField], unique=True)] + aIndexes
        try:
            vDb[sName].create_indexes(aAll)
        except OperationFailure as vError:
            # Biasanya: index bernama sama sudah ada dengan definisi berbeda
            print(f"  ! Index {sName} gagal: {vError.details.get('errmsg', vError)}")

        if bUseSeq:
            sSeq = f"SE_{sIdent}"
            vDb[f"{sAPP}_MSTSEQS"].update_one(
                {"VSEQNM": sSeq},
                {"$setOnInsert": {"VSEQNM": sSeq, "ISEQVAL": 0}},
                upsert=True,
            )


# =========================
# LANGKAH 2: KONFIGURASI GLOBAL (IUSERID = 0)
# =========================
def setup_global_config(vDb) -> None:
    vCol = vDb[f"{sAPP}_MSTCONFIGS"]
    if vCol.find_one({"IUSERID": 0}):
        print("  = Konfigurasi global sudah ada")
        return

    dNow = _now()
    vCol.insert_one({
        "ICONFIGID": next_seq(vDb, "SE_MSTCONFIGS"),
        "IUSERID": 0,
        "VTIMEZONE": "Asia/Jakarta",
        "ISTARTDAY": 24,
        "DGOLIVE": None,
        "BSETUPDONE": "N",
        "NBUFFERPCT": Decimal128("0.10"),
        "BPENALTY": "Y",
        "IIDLEMIN": 30,
        "ANOTIFDAYS": [3, 1, 0],
        "IAUTOCLOSE": 3,
        "DCREATED": dNow,
        "DUPDATED": dNow,
    })
    print("  + Konfigurasi global dibuat (periode mulai tgl 24, buffer 10%)")


# =========================
# LANGKAH 3: KATEGORI AWAL
# =========================
def setup_categories(vDb) -> None:
    vCol = vDb[f"{sAPP}_MSTCATEGRS"]
    nAdded = 0
    for sName, sType in aDEFAULT_CATEGORIES:
        if vCol.find_one({"VCATNM": sName, "VCATTYPE": sType}):
            continue
        dNow = _now()
        vCol.insert_one({
            "ICATID": next_seq(vDb, "SE_MSTCATEGRS"),
            "VCATNM": sName,
            "VCATTYPE": sType,
            "BACTIVE": "Y",
            "DCREATED": dNow,
            "DUPDATED": dNow,
        })
        nAdded += 1
    print(f"  + Kategori baru: {nAdded} (total default {len(aDEFAULT_CATEGORIES)})")


# =========================
# MAIN
# =========================
def main() -> int:
    vCfg = get_settings()
    print(f"Database tujuan: {vCfg.MONGODB_DB} ({vCfg.APP_ENV})")

    # Pengaman: inisialisasi database produksi harus dikonfirmasi
    if vCfg.MONGODB_DB == "DBMYFIN":
        sAnswer = input("Ini database PRODUKSI. Ketik YES untuk lanjut: ").strip()
        if sAnswer != "YES":
            print("Dibatalkan.")
            return 1

    try:
        vDb = get_db()
        vDb.command("ping")
        print("Koneksi Atlas: OK\n")

        print("[1/3] Collection, index & sequence")
        setup_collections(vDb)
        print("\n[2/3] Konfigurasi global")
        setup_global_config(vDb)
        print("\n[3/3] Kategori awal")
        setup_categories(vDb)
    except PyMongoError as vError:
        print(f"\nGAGAL terhubung / menulis ke MongoDB: {vError}")
        print("Cek: MONGODB_URI di .env, password myf_app, dan IP laptop di Atlas IP Access List.")
        return 1

    print("\nSelesai.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
