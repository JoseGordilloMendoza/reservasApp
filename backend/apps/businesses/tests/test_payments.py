import pytest
from django.core.exceptions import ValidationError

from apps.businesses.payments import clean_payment_methods, payment_text


def test_only_the_methods_with_their_data_are_kept():
    clean = clean_payment_methods(
        {
            "yape": {"phone": "987 654 321", "holder": "  Rosa   Quispe "},
            "plin": {"phone": "", "holder": "Rosa"},
            "transfer": {"bank": "BCP", "account": "215-1234567-0-12", "cci": "002 215 001234567012 34", "holder": "Rosa Quispe"},
            "cash": True,
        }
    )

    assert clean == {
        "yape": {"phone": "+51987654321", "holder": "Rosa Quispe"},
        "transfer": {"bank": "BCP", "account": "215-1234567-0-12", "cci": "00221500123456701234", "holder": "Rosa Quispe"},
        "cash": True,
    }


@pytest.mark.parametrize(
    "value",
    [
        {"bitcoin": {"phone": "987654321"}},
        {"yape": {"phone": "123"}},
        {"transfer": {"cci": "123"}},
        "Yape",
    ],
)
def test_what_cannot_be_used_is_refused(value):
    with pytest.raises(ValidationError):
        clean_payment_methods(value)


def test_written_out_for_an_email_or_a_message():
    methods = {
        "yape": {"phone": "+51987654321", "holder": "Rosa Q."},
        "transfer": {"bank": "BCP", "account": "215-1234567", "cci": "", "holder": ""},
        "cash": True,
    }

    assert payment_text(methods, "Adelanto de S/ 20 para separar.") == (
        "Yape: 987654321 (Rosa Q.)\nTransferencia BCP: cuenta 215-1234567\nEfectivo en el local\nAdelanto de S/ 20 para separar."
    )
    assert payment_text({}, "") == ""
