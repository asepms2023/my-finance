# =========================
# UANG: selalu Decimal / Decimal128 (tidak pernah float) - BRD 3.2 & Bab 7
# =========================
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from bson.decimal128 import Decimal128

dZERO = Decimal("0")
dMAX = Decimal("999999999999")  # < 1 triliun Rupiah per angka


class MoneyError(ValueError):
    pass


def to_dec(vValue) -> Decimal:
    """Nilai dari database/aggregate -> Decimal."""
    if vValue is None:
        return dZERO
    if isinstance(vValue, Decimal128):
        return vValue.to_decimal()
    return Decimal(str(vValue))


def to_d128(dValue: Decimal) -> Decimal128:
    return Decimal128(dValue.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def parse_amount(vValue, sField: str = "Amount", bAllowNegative: bool = False) -> Decimal:
    """Input API (angka atau string) -> Decimal 2 desimal, tervalidasi."""
    try:
        dValue = Decimal(str(vValue).strip())
    except (InvalidOperation, AttributeError):
        raise MoneyError(f"{sField} is not a valid number") from None
    if not dValue.is_finite():
        raise MoneyError(f"{sField} is not a valid number")
    if abs(dValue) > dMAX:  # dicek dulu: angka raksasa (mis. 1e30) membuat quantize gagal
        raise MoneyError(f"{sField} is too large")
    if dValue != dValue.quantize(Decimal("0.01")):
        raise MoneyError(f"{sField} can have at most 2 decimals")
    if not bAllowNegative and dValue < 0:
        raise MoneyError(f"{sField} cannot be negative")
    return dValue


def out(dValue: Decimal):
    """Decimal -> angka JSON (int bila bulat) untuk ditampilkan frontend."""
    dValue = to_dec(dValue)
    return int(dValue) if dValue == dValue.to_integral_value() else float(dValue)
