from django.db import migrations

# Every business was created with a start every 60 minutes, whatever its services last, so a 30 minute
# service lost half of the day. That starting value becomes "automatic" (0); any other was chosen and stays.
# For services of an hour or more nothing changes.


def _replace(apps, old, new):
    Business = apps.get_model("businesses", "Business")
    for business in Business.objects.all().only("id", "settings"):
        if business.settings.get("slot_interval_minutes") == old:
            business.settings = {**business.settings, "slot_interval_minutes": new}
            business.save(update_fields=["settings"])


def to_automatic(apps, schema_editor):
    _replace(apps, 60, 0)


def to_every_hour(apps, schema_editor):
    _replace(apps, 0, 60)


class Migration(migrations.Migration):
    dependencies = [("businesses", "0018_category_sports_label")]

    operations = [migrations.RunPython(to_automatic, to_every_hour)]
