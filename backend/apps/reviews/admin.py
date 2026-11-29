from django.contrib import admin

from .models import Review


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    """The platform team hides an offensive review, or one not about the visit, from here (RN-103)."""

    list_display = ["business", "rating", "author_name", "comment", "hidden", "created_at"]
    list_filter = ["hidden", "rating", "business"]
    search_fields = ["comment", "author_name", "business__name"]
    readonly_fields = ["business", "booking", "rating", "comment", "author_name", "reply", "replied_at", "created_at", "updated_at"]
    actions = ["hide", "show"]

    @admin.action(description="Ocultar las reseñas elegidas")
    def hide(self, request, queryset):
        queryset.update(hidden=True)

    @admin.action(description="Volver a mostrar las reseñas elegidas")
    def show(self, request, queryset):
        queryset.update(hidden=False, hidden_reason="")
