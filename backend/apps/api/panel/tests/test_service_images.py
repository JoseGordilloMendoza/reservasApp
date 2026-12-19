import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image

from apps.businesses.models import Business
from apps.catalog.models import Resource, Service


@pytest.fixture(autouse=True)
def public_address(settings):
    settings.IMAGES_BASE_URL = "https://images.example.dev"


def picture(size=(1000, 800), fmt="JPEG", name="servicio.jpg"):
    out = io.BytesIO()
    Image.new("RGB", size, (30, 90, 200)).save(out, format=fmt)
    return SimpleUploadedFile(name, out.getvalue(), content_type="application/octet-stream")


def test_owner_uploads_and_removes_service_image(panel, service, images_in_memory):
    url = reverse("panel-service-image", kwargs={"pk": service.pk})
    response = panel.put(url, {"file": picture()}, format="multipart")

    assert response.status_code == 200
    service.refresh_from_db()
    assert service.image.startswith(f"b{service.business_id}/service-")
    assert response.json()["image_url"] == f"https://images.example.dev/{service.image}"
    assert service.image in images_in_memory.files

    deleted = panel.delete(url)
    assert deleted.status_code == 200
    assert deleted.json()["image_url"] is None
    service.refresh_from_db()
    assert service.image == ""


def test_service_image_rejects_invalid_format(panel, service):
    url = reverse("panel-service-image", kwargs={"pk": service.pk})
    response = panel.put(url, {"file": picture(fmt="GIF", name="a.gif")}, format="multipart")

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_image"


def test_deleting_a_service_deletes_its_picture(panel, service, images_in_memory):
    panel.put(reverse("panel-service-image", kwargs={"pk": service.pk}), {"file": picture()}, format="multipart")
    service.refresh_from_db()
    assert service.image in images_in_memory.files

    assert panel.delete(reverse("panel-service", kwargs={"pk": service.pk})).status_code == 204
    assert service.image not in images_in_memory.files


def test_the_picture_of_another_business_is_out_of_reach(panel, service, images_in_memory):
    other = Business.objects.create(name="Otra", slug="otra")
    resource = Resource.objects.create(business=other, name="Sala")
    theirs = Service.objects.create(business=other, resource=resource, name="Ajeno", duration_minutes=60)
    url = reverse("panel-service-image", kwargs={"pk": theirs.pk})

    assert panel.put(url, {"file": picture()}, format="multipart").status_code == 404
    assert panel.delete(url).status_code == 404
    assert not images_in_memory.files
