"""What kind of place a business is, as customers look for it (D129). A fixed list, so the home page can group
businesses; separate from the business type, which only sets the default rules."""

CATEGORIES = [
    ("canchas", "Deportes"),
    ("psicologia", "Psicología"),
    ("salud", "Salud y consultorios"),
    ("odontologia", "Odontología"),
    ("barberia", "Barbería"),
    ("belleza", "Salón de belleza"),
    ("unas", "Uñas y pestañas"),
    ("spa", "Spa y masajes"),
    ("gimnasio", "Gimnasio y clases"),
    ("veterinaria", "Veterinaria"),
    ("tutorias", "Clases y tutorías"),
    ("salas", "Salas y estudios"),
    ("otros", "Otros"),
]

CATEGORY_KEYS = [key for key, _ in CATEGORIES]

# A new business starts in the category its type suggests; the owner can change it.
DEFAULT_FOR_TYPE = {"court": "canchas", "psychologist": "psicologia", "generic": "otros"}


def type_for_category(category):
    """The set of default rules a new business of this category starts with."""
    return {"canchas": "court", "psicologia": "psychologist"}.get(category, "generic")


# Rubros whose new services are suggested as booked by time (D135, RN-105); the rest, by appointment.
RENTAL_CATEGORIES = {"canchas", "salas"}


def suggested_service_kind(category):
    return "rental" if category in RENTAL_CATEGORIES else "fixed"
