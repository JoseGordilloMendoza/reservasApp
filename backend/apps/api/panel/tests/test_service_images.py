import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image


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
