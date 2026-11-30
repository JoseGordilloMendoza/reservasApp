"""How a business gets paid, in order (D132): Yape, Plin, a bank transfer and cash, each with its data.

The platform takes no money: these only tell the customer where to pay the business. What does not fit stays
in the free text "Otras indicaciones" (`payment_instructions`).
"""

import re

from django.core.exceptions import ValidationError

from apps.bookings.phone import InvalidPhone, normalize_phone

WALLETS = ("yape", "plin")
METHODS = (*WALLETS, "transfer", "cash")
LABELS = {"yape": "Yape", "plin": "Plin", "transfer": "Transferencia", "cash": "Efectivo en el local"}


def _text(value, field, limit):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValidationError({field: "Escribe un texto."})
    value = " ".join(value.split())
    if len(value) > limit:
        raise ValidationError({field: f"Hasta {limit} caracteres."})
    return value


def clean_payment_methods(value):
    """Checks what the owner wrote and keeps only the methods with their data filled in."""
    if value in (None, ""):
        return {}
    if not isinstance(value, dict):
        raise ValidationError("Formas de pago no válidas.")
    unknown = set(value) - set(METHODS)
    if unknown:
        raise ValidationError(f"No existe la forma de pago {sorted(unknown)[0]}.")

    clean = {}
    for wallet in WALLETS:
        data = value.get(wallet)
        if not data:
            continue
        if not isinstance(data, dict):
            raise ValidationError({wallet: "Datos no válidos."})
        phone = _text(data.get("phone"), f"{wallet}.phone", 20)
        holder = _text(data.get("holder"), f"{wallet}.holder", 80)
        if not phone:
            continue  # Without a number there is nothing to pay to.
        try:
            phone = normalize_phone(phone)
        except InvalidPhone as error:
            raise ValidationError({f"{wallet}.phone": str(error)})
        clean[wallet] = {"phone": phone, "holder": holder}

    transfer = value.get("transfer")
    if transfer:
        if not isinstance(transfer, dict):
            raise ValidationError({"transfer": "Datos no válidos."})
        bank = _text(transfer.get("bank"), "transfer.bank", 40)
        account = _text(transfer.get("account"), "transfer.account", 30)
        cci = re.sub(r"\D", "", _text(transfer.get("cci"), "transfer.cci", 30))
        holder = _text(transfer.get("holder"), "transfer.holder", 80)
        if cci and len(cci) != 20:
            raise ValidationError({"transfer.cci": "El CCI tiene 20 números."})
        if account or cci:
            clean["transfer"] = {"bank": bank, "account": account, "cci": cci, "holder": holder}

    if value.get("cash") is True:
        clean["cash"] = True
    return clean


def payment_text(methods, instructions=""):
    """All of it in plain lines, for an email or a WhatsApp message."""
    lines = []
    for wallet in WALLETS:
        data = (methods or {}).get(wallet)
        if data:
            number = data["phone"].removeprefix("+51")
            lines.append(f"{LABELS[wallet]}: {number}" + (f" ({data['holder']})" if data.get("holder") else ""))
    transfer = (methods or {}).get("transfer")
    if transfer:
        title = f"Transferencia {transfer['bank']}" if transfer.get("bank") else "Transferencia"
        bits = [f"cuenta {transfer['account']}" if transfer.get("account") else "", f"CCI {transfer['cci']}" if transfer.get("cci") else ""]
        holder = f" ({transfer['holder']})" if transfer.get("holder") else ""
        lines.append(f"{title}: {', '.join(bit for bit in bits if bit)}{holder}")
    if (methods or {}).get("cash"):
        lines.append("Efectivo en el local")
    if instructions:
        lines.append(instructions)
    return "\n".join(lines)
