from django.contrib import admin

from .models import CoordinatorMessage, CoordinatorSession

admin.site.register(CoordinatorSession)
admin.site.register(CoordinatorMessage)
