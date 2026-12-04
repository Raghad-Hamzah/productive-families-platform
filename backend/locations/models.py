from django.db import models


class Governorate(models.Model):
    name = models.CharField(max_length=100, unique=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "Governorate"
        verbose_name_plural = "Governorates"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        self.name = " ".join(self.name.split())
        super().save(*args, **kwargs)


class District(models.Model):
    governorate = models.ForeignKey(
        Governorate,
        on_delete=models.PROTECT,
        related_name="districts",
    )
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["governorate__name", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["governorate", "name"],
                name="unique_district_name_per_governorate",
            ),
        ]
        verbose_name = "District"
        verbose_name_plural = "Districts"

    def __str__(self):
        return f"{self.governorate.name} - {self.name}"

    def save(self, *args, **kwargs):
        self.name = " ".join(self.name.split())
        super().save(*args, **kwargs)