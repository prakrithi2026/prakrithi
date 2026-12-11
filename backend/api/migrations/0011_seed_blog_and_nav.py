from datetime import date
from django.db import migrations


INITIAL_BLOG_POSTS = [
    {
        'title': 'Turmeric For Inflammation: Benefits, supplements, powders & how to take it',
        'excerpt': (
            'Discover how pure heirloom turmeric from Kerala farms supports natural joint comfort, '
            'immunity, and everyday wellness — and the best ways to include it in your daily routine.'
        ),
        'content': (
            'Turmeric has been a cornerstone of traditional Ayurvedic wellness and Indian kitchens for centuries. '
            'At Prakrithi Origins, our single-origin turmeric is cultivated in mineral-rich soil without synthetic pesticides, '
            'preserving its vibrant golden colour and natural curcuminoid potency.\n\n'
            '## Why Curcumin Matters\n'
            'Curcumin is the primary bioactive compound in turmeric responsible for its natural anti-inflammatory and antioxidant properties. '
            'Pairing turmeric with a pinch of freshly cracked black pepper significantly enhances absorption.\n\n'
            '## Simple Ways to Take It Daily\n'
            'Stir half a teaspoon into warm milk or plant-based milk with black pepper for golden milk, blend into morning smoothies, '
            'or simmer into comforting dals, curries, and herbal infusions.'
        ),
        'image': '',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': True,
        'is_published': True,
    },
    {
        'title': 'Rooted In Nature',
        'excerpt': 'Stories, insights, and wisdom from the earth to your home...',
        'content': (
            'Every jar of spice and bottle of wild honey begins with patience, healthy soil, and generational farming wisdom. '
            'In Rooted In Nature, we share stories directly from the small-scale growers in Wayanad and Idukki who nurture every harvest.\n\n'
            '## Harvesting With Respect\n'
            'By harvesting only at peak ripeness and sun-drying using traditional methods, essential oils and natural aromas stay intact '
            'from our partner farms straight to your kitchen.'
        ),
        'image': 'https://images.unsplash.com/photo-1591857177580-dc82b9ac4e1e?auto=format&fit=crop&w=900&q=80',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': False,
        'is_published': True,
    },
    {
        'title': 'The Green Journal',
        'excerpt': 'Exploring natural living, traditional wellness, and sustainable choices....',
        'content': (
            'Traditional Indian wellness teaches that food and medicine are deeply connected. Whole spices like nutmeg, cardamom, and '
            'black pepper do far more than add flavour — they support digestion, warmth, and balance.\n\n'
            '## Mindful Pantry Swaps\n'
            'Choosing unrefined, minimally processed ingredients supports both personal vitality and ecological biodiversity.'
        ),
        'image': 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=900&q=80',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': False,
        'is_published': True,
    },
    {
        'title': 'From Soil To Soul',
        'excerpt': 'A journey through the purity of nature and mindful living....',
        'content': (
            'Healthy soil is alive with microbes, organic matter, and natural nutrients. When farms avoid harsh chemical inputs, '
            'every tender sprout grows stronger and more flavourful.\n\n'
            '## Pure Ingredients You Can Trust\n'
            'Every batch at Prakrithi Origins is carefully cleaned, sorted, and packed in small quantities so freshness reaches your table.'
        ),
        'image': 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=900&q=80',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': False,
        'is_published': True,
    },
    {
        'title': 'Earthwise Living',
        'excerpt': "Embracing nature's wisdom in everyday life...",
        'content': (
            'Small daily habits — from reducing single-use plastics to supporting regenerative agriculture — create lasting positive change '
            'for our planet and communities.\n\n'
            '## Conscious Packaging & Sourcing\n'
            'We partner with local farming collectives committed to water conservation, intercropping, and fair grower livelihoods.'
        ),
        'image': 'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?auto=format&fit=crop&w=900&q=80',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': False,
        'is_published': True,
    },
    {
        'title': 'The Nature Edit',
        'excerpt': 'Curated stories on natural products, wellness, and eco-conscious living....',
        'content': (
            'High in the misty hills of the Western Ghats, terraced gardens flourish alongside native shade trees and monsoon streams. '
            'This unique microclimate gives Kerala spices their unmistakable depth and aroma.\n\n'
            '## Seasonal Rituals\n'
            'Explore simple seasonal recipes, spice pairings, and holistic routines curated by our team.'
        ),
        'image': 'https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=900&q=80',
        'author': 'Prakrithi Origins',
        'published_date': date(2026, 3, 18),
        'is_featured': False,
        'is_published': True,
    },
]


def seed_blog_and_nav(apps, schema_editor):
    BlogPost = apps.get_model('api', 'BlogPost')
    SiteConfig = apps.get_model('api', 'SiteConfig')

    if BlogPost.objects.count() == 0:
        for post in INITIAL_BLOG_POSTS:
            BlogPost.objects.create(**post)

    config_obj = SiteConfig.objects.filter(id=1).first()
    if config_obj and isinstance(config_obj.config_data, dict):
        data = dict(config_obj.config_data)
        navbar = data.get('navbar')
        if isinstance(navbar, dict) and isinstance(navbar.get('items'), list):
            changed = False
            new_items = []
            for item in navbar['items']:
                if isinstance(item, dict) and (
                    item.get('id') == 'account'
                    or (isinstance(item.get('label'), str) and 'account' in item['label'].lower())
                ):
                    dd_items = list(item.get('dropdownItems') or [])
                    has_blog = any(
                        isinstance(dd, dict)
                        and (
                            (isinstance(dd.get('label'), str) and dd['label'].strip().lower() == 'blog')
                            or dd.get('href') == '/blog'
                        )
                        for dd in dd_items
                    )
                    if not has_blog:
                        dd_items.append({'href': '/blog', 'label': 'Blog'})
                        item = {**item, 'hasDropdown': True, 'dropdownItems': dd_items}
                        changed = True
                new_items.append(item)
            if changed:
                navbar = {**navbar, 'items': new_items}
                data['navbar'] = navbar
                config_obj.config_data = data
                config_obj.save(update_fields=['config_data'])


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0010_blogpost'),
    ]

    operations = [
        migrations.RunPython(seed_blog_and_nav, noop_reverse),
    ]
