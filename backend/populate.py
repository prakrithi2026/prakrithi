import os
import json
import django
from decimal import Decimal
from pathlib import Path

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')
django.setup()

from api.models import Category, Product, SiteConfig, BlogPost

BASE_DIR = Path(__file__).resolve().parent
json_path = BASE_DIR / 'default_config.json'

if json_path.exists():
    with open(json_path, 'r', encoding='utf-8') as f:
        full_data = json.load(f)
else:
    full_data = {}

products_data = full_data.pop('products', [])
categories_data = full_data.pop('categories', [
    {"id": "all", "label": "All"},
    {"id": "spices", "label": "Spices"},
    {"id": "snacks", "label": "Snacks"},
    {"id": "honey", "label": "Honey"},
    {"id": "whole-grains", "label": "Whole Grains"},
])

# 1. Seed / Update Categories
print("Seeding/updating Categories...")
for cat in categories_data:
    cid = cat.get("category_id") or cat.get("id")
    if cid:
        Category.objects.update_or_create(
            category_id=cid,
            defaults={"label": cat.get("label", cid)}
        )

# 2. Seed / Update SiteConfig
config_obj = SiteConfig.objects.filter(id=1).first()
if not config_obj:
    print("Creating initial SiteConfig with full images...")
    SiteConfig.objects.create(id=1, config_data=full_data)
else:
    # If existing SiteConfig is missing logo, delivery images, press images, etc., merge and restore them
    existing = config_obj.config_data or {}
    
    # Restore navbar logo if empty
    if not existing.get('navbar', {}).get('logo') and full_data.get('navbar', {}).get('logo'):
        existing.setdefault('navbar', {})['logo'] = full_data['navbar']['logo']
        
    # Restore delivery step images if empty
    if full_data.get('delivery', {}).get('steps'):
        existing_steps = existing.get('delivery', {}).get('steps', [])
        for i, default_step in enumerate(full_data['delivery']['steps']):
            if i < len(existing_steps):
                if not existing_steps[i].get('image') and default_step.get('image'):
                    existing_steps[i]['image'] = default_step['image']
                if not existing_steps[i].get('label') and default_step.get('label'):
                    existing_steps[i]['label'] = default_step['label']
            else:
                existing_steps.append(default_step)
        existing.setdefault('delivery', {})['steps'] = existing_steps

    # Restore press logos if empty
    if full_data.get('press', {}).get('logos'):
        existing_logos = existing.get('press', {}).get('logos', [])
        for i, default_logo in enumerate(full_data['press']['logos']):
            if i < len(existing_logos):
                if not existing_logos[i].get('image') and default_logo.get('image'):
                    existing_logos[i]['image'] = default_logo['image']
            else:
                existing_logos.append(default_logo)
        existing.setdefault('press', {})['logos'] = existing_logos

    # Restore reviews image if empty
    if not existing.get('reviewsSection', {}).get('image') and full_data.get('reviewsSection', {}).get('image'):
        existing.setdefault('reviewsSection', {})['image'] = full_data['reviewsSection']['image']

    # Seed initial hero section only if completely absent from SiteConfig (never overwrite admin changes)
    if 'hero' not in existing and full_data.get('hero'):
        existing['hero'] = full_data['hero']

    # Ensure Blog link exists in My Account & More dropdown
    navbar_items = existing.get('navbar', {}).get('items', [])
    if isinstance(navbar_items, list):
        for nav_item in navbar_items:
            if isinstance(nav_item, dict) and (
                nav_item.get('id') == 'account'
                or (isinstance(nav_item.get('label'), str) and 'account' in nav_item['label'].lower())
            ):
                dd_items = list(nav_item.get('dropdownItems') or [])
                has_blog = any(
                    isinstance(dd, dict)
                    and ((dd.get('label') or '').strip().lower() == 'blog' or dd.get('href') == '/blog')
                    for dd in dd_items
                )
                if not has_blog:
                    dd_items.append({'href': '/blog', 'label': 'Blog'})
                    nav_item['hasDropdown'] = True
                    nav_item['dropdownItems'] = dd_items

    config_obj.config_data = existing
    config_obj.save()
    print("SiteConfig updated with complete section images.")

# 3. Seed / Update Products
print(f"Seeding/updating {len(products_data)} Products...")
for prod in products_data:
    cat_id = prod.get("category")
    category_obj = Category.objects.filter(category_id=cat_id).first() if cat_id else None
    
    price_val = prod.get("price")
    try:
        price_dec = Decimal(str(price_val)) if price_val not in (None, "") else Decimal("0.00")
    except Exception:
        price_dec = Decimal("0.00")
        
    sale_val = prod.get("salePrice")
    try:
        sale_dec = Decimal(str(sale_val)) if sale_val not in (None, "") else None
    except Exception:
        sale_dec = None
        
    rating_val = prod.get("rating")
    try:
        rating_dec = Decimal(str(rating_val)) if rating_val not in (None, "") else Decimal("0.0")
    except Exception:
        rating_dec = Decimal("0.0")
        
    reviews_val = prod.get("reviews")
    try:
        reviews_int = int(reviews_val) if reviews_val not in (None, "") else 0
    except Exception:
        reviews_int = 0
        
    prod_id = prod.get("id")
    images_val = prod.get("images", [])
    if not isinstance(images_val, list):
        images_val = [images_val] if images_val else []
    image_val = prod.get("image", "")
    if not image_val and images_val:
        image_val = images_val[0]
    if image_val and not images_val:
        images_val = [image_val]

    defaults = {
        "name": prod.get("name", ""),
        "description": prod.get("description", ""),
        "price": price_dec,
        "salePrice": sale_dec,
        "image": image_val,
        "images": images_val,
        "category": category_obj,
        "tags": prod.get("tags", []),
        "variants": prod.get("variants", []),
        "badge": prod.get("badge") or None,
        "badgeColor": prod.get("badgeColor") or None,
        "badgeTextColor": prod.get("badgeTextColor") or None,
        "rating": rating_dec,
        "reviews": reviews_int,
        "couponNote": prod.get("couponNote") or None,
    }
    
    existing_p = Product.objects.filter(id=prod_id).first()
    if existing_p:
        # Preserve whatever image/images the admin currently configured in the database!
        defaults["image"] = existing_p.image
        defaults["images"] = existing_p.images

    Product.objects.update_or_create(
        id=prod_id,
        defaults=defaults
    )

# 4. Seed initial BlogPost entries if table is empty
if BlogPost.objects.count() == 0:
    from datetime import date
    print("Seeding initial BlogPost articles...")
    initial_posts = [
        {
            "title": "Turmeric For Inflammation: Benefits, supplements, powders & how to take it",
            "excerpt": "Discover how pure heirloom turmeric from Kerala farms supports natural joint comfort, immunity, and everyday wellness — and the best ways to include it in your daily routine.",
            "content": (
                "Turmeric has been a cornerstone of traditional Ayurvedic wellness and Indian kitchens for centuries. "
                "At Prakrithi Origins, our single-origin turmeric is cultivated in mineral-rich soil without synthetic pesticides, "
                "preserving its vibrant golden colour and natural curcuminoid potency.\n\n"
                "## Why Curcumin Matters\n"
                "Curcumin is the primary bioactive compound in turmeric responsible for its natural anti-inflammatory and antioxidant properties. "
                "Pairing turmeric with a pinch of freshly cracked black pepper significantly enhances absorption.\n\n"
                "## Simple Ways to Take It Daily\n"
                "Stir half a teaspoon into warm milk or plant-based milk with black pepper for golden milk, blend into morning smoothies, "
                "or simmer into comforting dals, curries, and herbal infusions."
            ),
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": True,
            "is_published": True,
        },
        {
            "title": "Rooted In Nature",
            "excerpt": "Stories, insights, and wisdom from the earth to your home...",
            "content": "Every jar of spice and bottle of wild honey begins with patience, healthy soil, and generational farming wisdom.",
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": False,
            "is_published": True,
        },
        {
            "title": "The Green Journal",
            "excerpt": "Exploring natural living, traditional wellness, and sustainable choices....",
            "content": "Traditional Indian wellness teaches that food and medicine are deeply connected.",
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": False,
            "is_published": True,
        },
        {
            "title": "From Soil To Soul",
            "excerpt": "A journey through the purity of nature and mindful living....",
            "content": "Healthy soil is alive with microbes, organic matter, and natural nutrients.",
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": False,
            "is_published": True,
        },
        {
            "title": "Earthwise Living",
            "excerpt": "Embracing nature's wisdom in everyday life...",
            "content": "Small daily habits create lasting positive change for our planet and communities.",
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": False,
            "is_published": True,
        },
        {
            "title": "The Nature Edit",
            "excerpt": "Curated stories on natural products, wellness, and eco-conscious living....",
            "content": "High in the misty hills of the Western Ghats, terraced gardens flourish alongside native shade trees.",
            "image": "",
            "author": "Prakrithi Origins",
            "published_date": date(2026, 3, 18),
            "is_featured": False,
            "is_published": True,
        },
    ]
    for post in initial_posts:
        BlogPost.objects.create(**post)

print("Database population and image restoration completed successfully!")
