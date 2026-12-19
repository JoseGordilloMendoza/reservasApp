import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()

# After Django is ready: the clock reads the database.
from apps.bookings import clock  # noqa: E402

clock.start()
