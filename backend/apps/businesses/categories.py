"""What kind of place a business is, as customers look for it (D129). A fixed list, so the home page can group
businesses; separate from the business type, which only sets the default rules."""

CATEGORIES = [
    ("canchas", "Canchas deportivas"),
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
