from django.db import migrations


def clear_seeded_unsplash_images(apps, schema_editor):
    BlogPost = apps.get_model('api', 'BlogPost')
    for post in BlogPost.objects.all():
        if post.image and post.image.startswith('https://images.unsplash.com/'):
            post.image = ''
            post.save(update_fields=['image'])


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0011_seed_blog_and_nav'),
    ]

    operations = [
        migrations.RunPython(clear_seeded_unsplash_images, noop_reverse),
    ]
