# =========================
# GOAL IMPORT - baca file Excel/CSV: cari baris judul & tebak kolom
# Dipecah dari goal_import.py (< 350 baris per file)
# =========================
import base64
import io
from datetime import date, datetime
from services.transaction.txn_common import TxnError
from services.goal.goal_import import nMAX_BYTES, nMAX_ROWS


# ---------- baca file ----------
def _cell(v):
    if v is None:
        return None
    if isinstance(v, (datetime, date)):
        return v.isoformat()[:10]
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return int(v) if float(v).is_integer() else float(v)
    s = str(v).strip()
    return s or None


def _header_score(aRow: list, fnGuess=None) -> int:
    """Seberapa mirip baris ini dengan baris judul: jumlah sel teks yang dikenali sebagai nama kolom."""
    if fnGuess is None:
        from services.goal.goal_import_words import guess_field as fnGuess  # noqa: PLC0415, N813
    n = 0
    for v in aRow:
        if isinstance(v, str) and len(v) <= 60 and fnGuess(v):
            n += 1
    return n


def inspect(pB64: str, fnGuess=None) -> dict:
    """fnGuess: penebak nama kolom (default: kolom anggaran; Persiapan memakai penebak agenda)."""
    try:
        bData = base64.b64decode(pB64 or "", validate=False)
    except (ValueError, TypeError):
        raise TxnError(422, "The file could not be read. Upload an .xlsx file") from None
    if not bData:
        raise TxnError(422, "The file could not be read. Upload an .xlsx file")
    if len(bData) > nMAX_BYTES:
        raise TxnError(422, "The file is too large (max 3 MB)")
    try:
        from openpyxl import load_workbook  # noqa: PLC0415 (hanya dipakai saat import)
        wb = load_workbook(io.BytesIO(bData), read_only=True, data_only=True)
    except Exception:  # noqa: BLE001 (file rusak / bukan xlsx: apa pun penyebabnya, pesannya sama)
        raise TxnError(422, "The file could not be read. Upload an .xlsx file (Excel / Google Sheets download)") from None
    aSheets = []
    for ws in wb.worksheets:
        aRows = []
        for r in ws.iter_rows(values_only=True):
            aRows.append([_cell(v) for v in r])
            if len(aRows) >= nMAX_ROWS + 60:
                break
        # buang kolom kosong di ujung kanan
        nCols = max((max((i + 1 for i, v in enumerate(r) if v is not None), default=0) for r in aRows), default=0)
        aRows = [r[:nCols] + [None] * (nCols - len(r[:nCols])) for r in aRows]
        if not nCols:
            continue
        # baris judul: skor tertinggi di 60 baris pertama (yang lebih bawah menang kalau sama: tabel detail di bawah ringkasan)
        iHead, nBest = 0, -1
        for i, r in enumerate(aRows[:60]):
            n = _header_score(r, fnGuess)
            if n >= 2 and n >= nBest:
                iHead, nBest = i, n
        aSheets.append({"Name": ws.title, "HeaderRow": iHead, "Rows": aRows[: nMAX_ROWS + 60]})
    wb.close()
    if not aSheets:
        raise TxnError(422, "The file has no data")
    # sheet yang paling mirip tabel anggaran dipilih duluan
    iBest = max(range(len(aSheets)), key=lambda i: _header_score(aSheets[i]["Rows"][aSheets[i]["HeaderRow"]], fnGuess))
    return {"Sheets": aSheets, "Suggested": iBest}
