from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from catalog.models import Category
from locations.models import District, Governorate
from subscriptions.models import SubscriptionPackage


class Command(BaseCommand):
    help = "Create the initial reference data for local development."

    @transaction.atomic
    def handle(self, *args, **options):
        governorates_data = {
            "إب": ["الظهار", "المشنة"],
            "صنعاء": ["السبعين", "معين"],
            "تعز": ["القاهرة", "المظفر"],
        }

        created_governorates = 0
        created_districts = 0

        for governorate_name, district_names in governorates_data.items():
            governorate, governorate_created = (
                Governorate.objects.get_or_create(
                    name=governorate_name,
                    defaults={"is_active": True},
                )
            )

            if governorate_created:
                created_governorates += 1

            for district_name in district_names:
                _, district_created = District.objects.get_or_create(
                    governorate=governorate,
                    name=district_name,
                    defaults={"is_active": True},
                )

                if district_created:
                    created_districts += 1

        categories_data = [
            ("الأغذية المنزلية", "منتجات غذائية منزلية."),
            ("الحلويات والمخبوزات", "حلويات ومخبوزات منزلية."),
            ("الملابس والمنسوجات", "ملابس ومنتجات نسيجية."),
            ("الحرف اليدوية", "منتجات حرفية مصنوعة يدويًا."),
            ("العناية والجمال", "منتجات العناية والجمال المنزلية."),
        ]

        created_categories = 0

        for name, description in categories_data:
            _, category_created = Category.objects.get_or_create(
                name=name,
                defaults={
                    "description": description,
                    "is_active": True,
                },
            )

            if category_created:
                created_categories += 1

        package, package_created = (
            SubscriptionPackage.objects.update_or_create(
                name="الباقة الأساسية",
                currency=SubscriptionPackage.Currency.SAR,
                defaults={
                    "description": "باقة أساسية لاستخدام المنسق الذكي لمدة 30 يومًا.",
                    "price": Decimal("100.00"),
                    "duration_days": 30,
                    "is_active": True,
                },
            )
        )

        self.stdout.write(
            self.style.SUCCESS(
                "Initial data seeded successfully."
            )
        )
        self.stdout.write(
            f"Governorates created: {created_governorates}"
        )
        self.stdout.write(
            f"Districts created: {created_districts}"
        )
        self.stdout.write(
            f"Categories created: {created_categories}"
        )
        self.stdout.write(
            f"Subscription package: {package.name}"
        )
        self.stdout.write(
            f"Subscription package created: {package_created}"
        )