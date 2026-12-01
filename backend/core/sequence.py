# =========================
# SEQUENCE (AHM-IT-STD-GEN 9.11: SE_AAABBBBBBBB)
# Disimpan di MYFFAFIN_MSTSEQS: { VSEQNM: "SE_MSTUSERS", ISEQVAL: 5 }
# =========================
from pymongo import ReturnDocument
from pymongo.database import Database

sSEQ_COLLECTION = "MYFFAFIN_MSTSEQS"


def next_seq(vDb: Database, sSeqName: str, vSession=None) -> int:
    # Atomik: aman walaupun dua request mengambil nomor bersamaan
    vDoc = vDb[sSEQ_COLLECTION].find_one_and_update(
        {"VSEQNM": sSeqName},
        {"$inc": {"ISEQVAL": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
        session=vSession,
    )
    return int(vDoc["ISEQVAL"])
