from django.contrib import admin

from .models import StoreSupportMessage, SupportTicket


@admin.register(SupportTicket)
class SupportTicketAdmin(admin.ModelAdmin):
    list_display = ("id", "subject", "category", "status", "user", "created_at")
    list_filter = ("status", "category")
    search_fields = ("subject", "message", "user__email")


@admin.register(StoreSupportMessage)
class StoreSupportMessageAdmin(admin.ModelAdmin):
    list_display = ("id", "store", "sender", "is_from_admin", "is_read", "created_at")
    list_filter = ("is_from_admin", "is_read")
    search_fields = ("store__name", "sender__email", "body")
