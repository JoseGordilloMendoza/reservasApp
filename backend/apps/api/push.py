"""Web Push over the API (D139): the same body for the panel and for a customer's ticket."""

from rest_framework import serializers

from apps.notifications.push import b64decode, is_push_endpoint


def _check_key(value, size):
    try:
        if len(b64decode(value)) == size:
            return value
    except ValueError:
        pass
    raise serializers.ValidationError("No es una clave válida.")


class PushKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(max_length=120)
    auth = serializers.CharField(max_length=40)

    def validate_p256dh(self, value):
        return _check_key(value, 65)

    def validate_auth(self, value):
        return _check_key(value, 16)


class PushEndpointSerializer(serializers.Serializer):
    endpoint = serializers.CharField(max_length=1000)

    def validate_endpoint(self, value):
        if not is_push_endpoint(value):
            raise serializers.ValidationError("No es la dirección de un servicio de avisos conocido.")
        return value


class PushSubscriptionSerializer(PushEndpointSerializer):
    """What the browser's PushManager gives, as it gives it."""

    keys = PushKeysSerializer()

    def fields_of(self):
        data = self.validated_data
        return {"endpoint": data["endpoint"], **data["keys"]}


class PushKeySerializer(serializers.Serializer):
    public_key = serializers.CharField(help_text="The applicationServerKey to subscribe with.")


class PushSentSerializer(serializers.Serializer):
    sent = serializers.IntegerField(help_text="How many of your devices took the test notice.")
