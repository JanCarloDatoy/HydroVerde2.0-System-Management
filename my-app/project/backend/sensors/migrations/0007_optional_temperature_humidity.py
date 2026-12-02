from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('sensors', '0006_alter_reading_humidity_alter_reading_temperature'),
    ]

    operations = [
        migrations.AlterField(
            model_name='reading',
            name='temperature',
            field=models.FloatField(blank=True, help_text='°C', null=True),
        ),
        migrations.AlterField(
            model_name='reading',
            name='humidity',
            field=models.FloatField(blank=True, help_text='% relative humidity', null=True),
        ),
    ]
