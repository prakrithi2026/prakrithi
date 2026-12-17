import os
import json
import random
from pathlib import Path
from rest_framework import viewsets, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.decorators import api_view, action
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.utils import timezone
from django.core.mail import send_mail
from datetime import timedelta
import traceback
import razorpay
from .models import SiteConfig, Category, Product, Order, PasswordResetCode, Review, OfferCode, OfferUsage, BlogPost
from .serializers import (
    SiteConfigSerializer, CategorySerializer, ProductSerializer,
    OrderSerializer, ReviewSerializer, OfferCodeSerializer, OfferUsageSerializer,
    BlogPostSerializer,
)
from .utils import build_guest_tracking_url, send_guest_order_tracking_email



class LoginView(APIView):
    """
    POST /api/auth/login/
    Body: { "email": "...", "password": "..." }
    Returns: { "token": "...", "name": "...", "email": "..." }
    """
    def post(self, request):
        email = request.data.get('email', '').strip()
        password = request.data.get('password', '')

        if not email or not password:
            return Response(
                {'detail': 'Email and password are required.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Django's auth uses username; look up by email
        user_obj = User.objects.filter(email__iexact=email).order_by('-date_joined').first()
        if not user_obj:
            return Response(
                {'detail': 'No account found with this email.'},
                status=status.HTTP_401_UNAUTHORIZED
            )


        user = authenticate(request, username=user_obj.username, password=password)
        if user is None:
            return Response(
                {'detail': 'Incorrect password.'},
                status=status.HTTP_401_UNAUTHORIZED
            )

        # Simple session-less token (username:id, base64 encoded)
        import base64
        raw = f"{user.username}:{user.id}"
        token = base64.b64encode(raw.encode()).decode()

        return Response({
            'token': token,
            'name': user.get_full_name() or user.username,
            'email': user.email,
        })


class RegisterView(APIView):
    """
    POST /api/auth/register/
    Body: { "name": "...", "email": "...", "password": "..." }
    """
    def post(self, request):
        name = request.data.get('name', '').strip()
        email = request.data.get('email', '').strip()
        password = request.data.get('password', '')

        if not email or not password:
            return Response(
                {'detail': 'Email and password are required.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {'detail': 'An account with this email already exists.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Use email as username (truncate to 150 chars Django limit)
        username = email.split('@')[0][:30]
        # Ensure username is unique
        base = username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base}{counter}"
            counter += 1

        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
        )
        if name:
            parts = name.strip().split(' ', 1)
            user.first_name = parts[0]
            user.last_name = parts[1] if len(parts) > 1 else ''
            user.save()

        import base64
        raw = f"{user.username}:{user.id}"
        token = base64.b64encode(raw.encode()).decode()

        return Response({
            'token': token,
            'name': user.get_full_name() or user.username,
            'email': user.email,
        }, status=status.HTTP_201_CREATED)


class ForgotPasswordView(APIView):
    """
    POST /api/auth/forgot-password/
    Body: { "email": "..." }
    """
    def post(self, request):
        try:
            email = request.data.get('email', '').strip()
            if not email:
                return Response(
                    {'detail': 'Email address is required.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            user_obj = User.objects.filter(email__iexact=email).order_by('-date_joined').first()
            if not user_obj:
                return Response(
                    {'detail': 'No account found with this email address.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Invalidate any previous unused reset codes for this user
            PasswordResetCode.objects.filter(user=user_obj, is_used=False).update(is_used=True)

            # Generate a 6-digit verification code
            code = f"{random.randint(100000, 999999)}"
            expires_at = timezone.now() + timedelta(minutes=10)

            # Save to database
            PasswordResetCode.objects.create(
                user=user_obj,
                code=code,
                expires_at=expires_at,
            )

            # Email content
            subject = "Your Password Reset Code — Prakrithi Naturals"
            html_content = f"""
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8">
              <style>
                body {{ font-family: 'Helvetica Neue', Arial, sans-serif; background-color: #f7faf8; color: #1a332a; margin: 0; padding: 24px; }}
                .card {{ max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 36px 32px; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid #e5ede9; }}
                .brand {{ font-size: 20px; font-weight: 800; color: #004E38; text-transform: uppercase; letter-spacing: 1.5px; text-align: center; margin-bottom: 24px; }}
                h2 {{ font-size: 20px; color: #004E38; margin: 0 0 12px; }}
                p {{ font-size: 14px; color: #4a5568; line-height: 1.6; margin: 0 0 16px; }}
                .code-box {{ background: #f0f7f4; border: 2px dashed #004E38; border-radius: 12px; padding: 18px; text-align: center; margin: 24px 0; }}
                .otp {{ font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #004E38; margin: 0; font-family: monospace; }}
                .note {{ font-size: 13px; color: #718096; }}
                .footer {{ font-size: 12px; color: #a0aec0; text-align: center; margin-top: 28px; border-top: 1px solid #edf2f7; padding-top: 16px; }}
              </style>
            </head>
            <body>
              <div class="card">
                <div class="brand">Prakrithi Naturals</div>
                <h2>Password Reset Verification</h2>
                <p>Hello {user_obj.first_name or user_obj.username},</p>
                <p>You requested to reset your password. Use the 6-digit verification code below to proceed:</p>
                <div class="code-box">
                  <div class="otp">{code}</div>
                </div>
                <p class="note">This code will expire in <strong>10 minutes</strong>. If you did not make this request, you can safely ignore this email.</p>
                <div class="footer">
                  &copy; Prakrithi Naturals. All rights reserved.
                </div>
              </div>
            </body>
            </html>
            """
            plain_content = (
                f"Hello {user_obj.first_name or user_obj.username},\n\n"
                f"Your 6-digit password reset verification code is: {code}\n\n"
                f"This code will expire in 10 minutes.\n"
                f"If you did not request this, please ignore this email.\n\n"
                f"— Prakrithi Naturals"
            )

            email_sent = False
            smtp_error_msg = None

            # 1. Try Resend HTTP REST API (Bypasses all SMTP port blocks on Render Free Tier via HTTPS port 443)
            resend_key = os.environ.get('RESEND_API_KEY') or getattr(settings, 'RESEND_API_KEY', None)
            if not email_sent and resend_key:

                try:
                    import requests
                    
                    # Try custom verified domain first, fallback to onboarding@resend.dev
                    from_candidates = []
                    env_from = os.environ.get('RESEND_FROM_EMAIL')
                    if env_from:
                        from_candidates.append(env_from)
                    else:
                        from_candidates.append('Prakrithi Naturals <noreply@prakrithi.in>')
                        from_candidates.append('Prakrithi Naturals <onboarding@resend.dev>')

                    for cand_from in from_candidates:
                        r = requests.post(
                            "https://api.resend.com/emails",
                            headers={
                                "Authorization": f"Bearer {resend_key.strip()}",
                                "Content-Type": "application/json",
                            },
                            json={
                                "from": cand_from,
                                "to": [user_obj.email],
                                "subject": subject,
                                "html": html_content,
                            },
                            timeout=8,
                        )
                        if r.status_code in (200, 201):
                            email_sent = True
                            break
                        else:
                            smtp_error_msg = f"Resend API error ({r.status_code}): {r.text}"
                except Exception as e:
                    smtp_error_msg = f"Resend error: {e}"

            # 2. Try Brevo HTTP REST API (Also uses HTTPS port 443, never blocked by Render)
            brevo_key = os.environ.get('BREVO_API_KEY')
            if not email_sent and brevo_key:
                try:
                    import requests
                    from_addr = os.environ.get('DEFAULT_FROM_EMAIL', 'sale.prakrithi@gmail.com')
                    r = requests.post(
                        "https://api.brevo.com/v3/smtp/email",
                        headers={
                            "api-key": brevo_key.strip(),
                            "Content-Type": "application/json",
                        },
                        json={
                            "sender": {"name": "Prakrithi Naturals", "email": from_addr},
                            "to": [{"email": user_obj.email}],
                            "subject": subject,
                            "htmlContent": html_content,
                        },
                        timeout=8,
                    )
                    if r.status_code in (200, 201):
                        email_sent = True
                    else:
                        smtp_error_msg = f"Brevo API error ({r.status_code}): {r.text}"
                except Exception as e:
                    smtp_error_msg = f"Brevo error: {e}"

            # 3. Fallback to Gmail SMTP (Works on Localhost and Paid Cloud)
            if not email_sent and getattr(settings, 'EMAIL_HOST_USER', None) and getattr(settings, 'EMAIL_HOST_PASSWORD', None):
                try:
                    send_mail(
                        subject=subject,
                        message=plain_content,
                        from_email=settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER,
                        recipient_list=[user_obj.email],
                        html_message=html_content,
                        fail_silently=False,
                    )
                    email_sent = True
                except Exception as e:
                    smtp_error_msg = str(e)
                    print(f"\n================ [PASSWORD RESET OTP] ================")
                    print(f"Recipient: {user_obj.email}")
                    print(f"Code: {code}")
                    print(f"SMTP error: {smtp_error_msg}")
                    print(f"======================================================\n")


            if email_sent:
                return Response({
                    'email_sent': True,
                    'detail': f'A 6-digit verification code has been sent to {user_obj.email}. Please check your inbox (and spam folder).',
                }, status=status.HTTP_200_OK)
            else:
                resp_data = {
                    'email_sent': False,
                    'dev_code': code,
                    'detail': f'Email delivery note: Resend sandbox delivers to sale.prakrithi@gmail.com. Verification code: {code}',
                    'smtp_error': smtp_error_msg,
                }
                return Response(resp_data, status=status.HTTP_200_OK)

        except Exception as exc:
            traceback.print_exc()
            return Response({
                'detail': f'Server error: {str(exc)}',
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class VerifyResetCodeView(APIView):
    """
    POST /api/auth/verify-reset-code/
    Body: { "email": "...", "code": "..." }
    """
    def post(self, request):
        try:
            email = request.data.get('email', '').strip()
            code = request.data.get('code', '').strip()

            if not email or not code:
                return Response(
                    {'detail': 'Email and 6-digit verification code are required.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            user_obj = User.objects.filter(email__iexact=email).order_by('-date_joined').first()
            if not user_obj:
                return Response(
                    {'detail': 'No account found with this email.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Check for active valid code
            reset_entry = PasswordResetCode.objects.filter(
                user=user_obj,
                code=code,
                is_used=False,
                expires_at__gte=timezone.now(),
            ).first()

            if not reset_entry:
                return Response(
                    {'detail': 'Invalid or expired verification code. Please check the code or request a new one.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            return Response({
                'detail': 'Code verified successfully.',
                'valid': True,
            }, status=status.HTTP_200_OK)

        except Exception as exc:
            traceback.print_exc()
            return Response({
                'detail': f'Server error: {str(exc)}',
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ResetPasswordView(APIView):
    """
    POST /api/auth/reset-password/
    Body: { "email": "...", "code": "...", "password": "..." }
    """
    def post(self, request):
        try:
            email = request.data.get('email', '').strip()
            code = request.data.get('code', '').strip()
            password = request.data.get('password', '')

            if not email or not code or not password:
                return Response(
                    {'detail': 'Email, verification code, and new password are required.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if len(password) < 6:
                return Response(
                    {'detail': 'Password must be at least 6 characters long.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            user_obj = User.objects.filter(email__iexact=email).order_by('-date_joined').first()
            if not user_obj:
                return Response(
                    {'detail': 'No account found with this email.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Validate code
            reset_entry = PasswordResetCode.objects.filter(
                user=user_obj,
                code=code,
                is_used=False,
                expires_at__gte=timezone.now(),
            ).first()

            if not reset_entry:
                return Response(
                    {'detail': 'Invalid or expired verification code. Please request a new code.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Set new password
            user_obj.set_password(password)
            user_obj.save()

            # Mark code as used
            reset_entry.is_used = True
            reset_entry.save()

            return Response({
                'detail': 'Your password has been reset successfully. You can now log in with your new password.',
            }, status=status.HTTP_200_OK)

        except Exception as exc:
            traceback.print_exc()
            return Response({
                'detail': f'Server error: {str(exc)}',
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)



def deep_merge(base, update):
    if not isinstance(base, dict) or not isinstance(update, dict):
        return update
    result = dict(base)
    for key, value in update.items():
        if key in result:
            if isinstance(result[key], dict) and isinstance(value, dict):
                result[key] = deep_merge(result[key], value)
            elif isinstance(result[key], list) and isinstance(value, list):
                # For lists of objects (like delivery steps, press logos, etc.)
                merged_list = []
                for i, item in enumerate(value):
                    if i < len(result[key]) and isinstance(result[key][i], dict) and isinstance(item, dict):
                        merged_item = dict(result[key][i])
                        for k, v in item.items():
                            # If updating an image/logo/icon field with empty string or None, preserve existing valid image
                            if k in ('image', 'logo', 'icon') and (v is None or (isinstance(v, str) and not v.strip())):
                                if merged_item.get(k):
                                    continue
                            merged_item[k] = v
                        merged_list.append(merged_item)
                    else:
                        merged_list.append(item)
                result[key] = merged_list
            elif key in ('image', 'logo', 'icon') and (value is None or (isinstance(value, str) and not value.strip())):
                # If updating a top-level image/logo with empty string, keep existing
                if not result.get(key):
                    result[key] = value
            else:
                result[key] = value
        else:
            result[key] = value
    return result

_CACHED_DEFAULT_CONFIG = None

def load_default_config():
    global _CACHED_DEFAULT_CONFIG
    if _CACHED_DEFAULT_CONFIG is not None:
        return _CACHED_DEFAULT_CONFIG
    try:
        from django.conf import settings
        default_file = getattr(settings, 'BASE_DIR', Path('.')) / 'default_config.json'
        if default_file.exists():
            with open(default_file, 'r', encoding='utf-8') as f:
                _CACHED_DEFAULT_CONFIG = json.load(f)
                return _CACHED_DEFAULT_CONFIG
    except Exception as e:
        print(f"Error loading default_config.json: {e}")
    return {}

def enforce_image_fallbacks(config_data, defaults=None):
    if not defaults:
        defaults = load_default_config()
    if not defaults or not isinstance(config_data, dict):
        return config_data, False

    updated = False
    # 1. Delivery steps
    def_steps = defaults.get('delivery', {}).get('steps', [])
    cur_steps = config_data.get('delivery', {}).get('steps', [])
    if def_steps:
        if not cur_steps:
            config_data.setdefault('delivery', {})['steps'] = def_steps
            updated = True
        else:
            for idx, d_step in enumerate(def_steps):
                if idx < len(cur_steps):
                    if not cur_steps[idx].get('image') and d_step.get('image'):
                        cur_steps[idx]['image'] = d_step['image']
                        updated = True
                    if not cur_steps[idx].get('label') and d_step.get('label'):
                        cur_steps[idx]['label'] = d_step['label']
                        updated = True
                else:
                    cur_steps.append(d_step)
                    updated = True

    # 2. Press logos
    def_press = defaults.get('press', {}).get('logos', [])
    cur_press = config_data.get('press', {}).get('logos', [])
    if def_press:
        if not cur_press:
            config_data.setdefault('press', {})['logos'] = def_press
            updated = True
        else:
            for idx, d_logo in enumerate(def_press):
                if idx < len(cur_press):
                    cur_img = cur_press[idx].get('image') or ''
                    if (not cur_img or 'IzAwNDcyQ' in cur_img) and d_logo.get('image'):
                        cur_press[idx]['image'] = d_logo['image']
                        updated = True
                else:
                    cur_press.append(d_logo)
                    updated = True

    # 3. Reviews Section image
    def_rev_img = defaults.get('reviewsSection', {}).get('image')
    if def_rev_img and not config_data.get('reviewsSection', {}).get('image'):
        config_data.setdefault('reviewsSection', {})['image'] = def_rev_img
        updated = True

    # 4. Navbar logo
    def_logo = defaults.get('navbar', {}).get('logo')
    if def_logo and not config_data.get('navbar', {}).get('logo'):
        config_data.setdefault('navbar', {})['logo'] = def_logo
        updated = True

    return config_data, updated

class SiteConfigView(APIView):
    def get(self, request):
        try:
            config, created = SiteConfig.objects.get_or_create(id=1)
            config_data = config.config_data or {}
            
            defaults = load_default_config()
            if created or not config_data:
                config_data = defaults
                config.config_data = config_data
                config.save()
            else:
                config_data, updated = enforce_image_fallbacks(config_data, defaults)
                if updated:
                    config.config_data = config_data
                    config.save()

            serializer = SiteConfigSerializer(config)
            raw_data = serializer.data.get('config_data') or config_data
            resp_data = dict(raw_data) if isinstance(raw_data, dict) else {}

            # Embed authoritative products and categories for single-flight instant loading
            resp_data['products'] = ProductSerializer(Product.objects.all().order_by('id'), many=True).data
            resp_data['categories'] = CategorySerializer(Category.objects.all(), many=True).data

            # Calculate a robust ETag based on config updated timestamp, counts, and product image signatures
            import hashlib
            prod_count = len(resp_data.get('products', []))
            cat_count = len(resp_data.get('categories', []))
            updated_ts = int(config.updated_at.timestamp()) if config.updated_at else 0
            prod_sig = "-".join(f"{p.get('id')}:{len(p.get('image') or '')}:{(p.get('image') or '')[:15]}" for p in resp_data.get('products', []))
            sig_hash = hashlib.md5(f"{updated_ts}-{prod_count}-{cat_count}-{prod_sig}".encode()).hexdigest()[:16]
            etag = f'W/"{sig_hash}"'
            if_none_match = request.headers.get('If-None-Match')
            if if_none_match and if_none_match.strip() == etag:
                not_modified = Response(status=status.HTTP_304_NOT_MODIFIED)
                not_modified['ETag'] = etag
                not_modified['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
                return not_modified

            response = Response(resp_data)
            response['ETag'] = etag
            response['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
            return response
        except Exception as e:
            import traceback
            traceback.print_exc()
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def put(self, request):
        try:
            from django.db import transaction

            data = request.data.copy()
            products = data.pop('products', None)
            categories = data.pop('categories', None)
            deleted_product_id = data.pop('delete_product_id', None)
            
            # Ensure hero.bgImage stays in sync with hero.images if hero.images is provided
            if 'hero' in data and isinstance(data['hero'], dict):
                hero_images = data['hero'].get('images')
                if isinstance(hero_images, list):
                    if len(hero_images) == 0:
                        data['hero']['bgImage'] = ''
                    else:
                        data['hero']['bgImage'] = hero_images[0]

            with transaction.atomic():
                config, created = SiteConfig.objects.get_or_create(id=1)
                merged_config = deep_merge(config.config_data or {}, data)
                if 'hero' in data and isinstance(data['hero'], dict):
                    hero_data = data['hero']
                    if 'images' in hero_data and isinstance(hero_data['images'], list):
                        merged_config.setdefault('hero', {})['images'] = hero_data['images']
                        if len(hero_data['images']) == 0:
                            merged_config['hero']['bgImage'] = ''
                            merged_config['hero']['mobileImages'] = []
                            merged_config['hero']['productLinks'] = []
                            merged_config['hero']['categoryLinks'] = []
                        else:
                            merged_config['hero']['bgImage'] = hero_data.get('bgImage') or hero_data['images'][0]
                    if 'mobileImages' in hero_data and isinstance(hero_data['mobileImages'], list):
                        if len(hero_data.get('images', [])) > 0:
                            merged_config.setdefault('hero', {})['mobileImages'] = hero_data['mobileImages']
                        else:
                            merged_config.setdefault('hero', {})['mobileImages'] = []
                    if 'productLinks' in hero_data and isinstance(hero_data['productLinks'], list):
                        if len(hero_data.get('images', [])) > 0:
                            merged_config.setdefault('hero', {})['productLinks'] = hero_data['productLinks']
                        else:
                            merged_config.setdefault('hero', {})['productLinks'] = []
                    if 'categoryLinks' in hero_data and isinstance(hero_data['categoryLinks'], list):
                        if len(hero_data.get('images', [])) > 0:
                            merged_config.setdefault('hero', {})['categoryLinks'] = hero_data['categoryLinks']
                        else:
                            merged_config.setdefault('hero', {})['categoryLinks'] = []
                    if 'bgImage' in hero_data and len(hero_data.get('images', [])) > 0:
                        merged_config.setdefault('hero', {})['bgImage'] = hero_data['bgImage']
                if 'ourStory' in data and isinstance(data['ourStory'], dict):
                    if 'image' in data['ourStory']:
                        merged_config.setdefault('ourStory', {})['image'] = data['ourStory']['image']
                    if 'video' in data['ourStory']:
                        merged_config.setdefault('ourStory', {})['video'] = data['ourStory']['video']
                merged_config, _ = enforce_image_fallbacks(merged_config)
                config.config_data = merged_config
                config.save()

                # Handle explicit single product deletion safely
                if deleted_product_id is not None:
                    try:
                        Product.objects.filter(id=int(deleted_product_id)).delete()
                    except (ValueError, TypeError):
                        pass
                
                # Sync Categories efficiently
                if categories is not None and isinstance(categories, list) and len(categories) > 0:
                    existing_cats = {c.category_id: c for c in Category.objects.all()}
                    for cat in categories:
                        if isinstance(cat, dict) and cat.get('id'):
                            cat_id = cat.get('id')
                            cat_label = cat.get('label', '')
                            existing_cat = existing_cats.get(cat_id)
                            if existing_cat:
                                if existing_cat.label != cat_label:
                                    existing_cat.label = cat_label
                                    existing_cat.save(update_fields=['label'])
                            else:
                                Category.objects.create(category_id=cat_id, label=cat_label)
                    
                # Sync Products without deleting unspecified products (preserves all catalog items)
                if products is not None and isinstance(products, list) and len(products) > 0:
                    category_map = {c.category_id: c for c in Category.objects.all()}
                    existing_ids = []
                    for p in products:
                        if isinstance(p, dict) and p.get('id'):
                            try:
                                existing_ids.append(int(p['id']))
                            except (ValueError, TypeError):
                                pass

                    existing_prods = {p.id: p for p in Product.objects.filter(id__in=existing_ids)}
                    
                    for prod in products:
                        if not isinstance(prod, dict):
                            continue
                        cat_id = prod.get('category')
                        category_obj = category_map.get(cat_id) if cat_id else None
                        
                        price_val = prod.get('price')
                        try:
                            price_num = float(price_val) if price_val not in (None, '') else 0.0
                        except (ValueError, TypeError):
                            price_num = 0.0

                        sale_price_val = prod.get('salePrice')
                        try:
                            sale_price_num = float(sale_price_val) if sale_price_val not in (None, '') else None
                        except (ValueError, TypeError):
                            sale_price_num = None

                        rating_val = prod.get('rating')
                        try:
                            rating_num = float(rating_val) if rating_val not in (None, '') else 0.0
                        except (ValueError, TypeError):
                            rating_num = 0.0

                        reviews_val = prod.get('reviews')
                        try:
                            reviews_num = int(reviews_val) if reviews_val not in (None, '') else 0
                        except (ValueError, TypeError):
                            reviews_num = 0

                        try:
                            prod_id = int(prod.get('id')) if prod.get('id') else None
                        except (ValueError, TypeError):
                            prod_id = None
                        name = prod.get('name', '')
                        description = prod.get('description', '')
                        image = prod.get('image', '')
                        images = prod.get('images', [])
                        if not isinstance(images, list):
                            images = [images] if images else []
                        if not images and image:
                            images = [image]
                        if images and not image:
                            image = images[0]
                        tags = prod.get('tags', []) if isinstance(prod.get('tags'), list) else []
                        variants = prod.get('variants', []) if isinstance(prod.get('variants'), list) else []
                        badge = prod.get('badge') or None
                        badgeColor = prod.get('badgeColor') or None
                        badgeTextColor = prod.get('badgeTextColor') or None
                        couponNote = prod.get('couponNote') or None

                        existing = existing_prods.get(prod_id) if prod_id else None
                        if existing:
                            changed = (
                                existing.name != name or
                                existing.description != description or
                                float(existing.price) != price_num or
                                (existing.salePrice is not None and float(existing.salePrice) != sale_price_num) or
                                (existing.salePrice is None and sale_price_num is not None) or
                                existing.image != image or
                                existing.images != images or
                                existing.category_id != (category_obj.category_id if category_obj else None) or
                                existing.tags != tags or
                                existing.variants != variants or
                                existing.badge != badge or
                                existing.badgeColor != badgeColor or
                                existing.badgeTextColor != badgeTextColor or
                                float(existing.rating) != rating_num or
                                existing.reviews != reviews_num or
                                existing.couponNote != couponNote
                            )
                            if changed:
                                existing.name = name
                                existing.description = description
                                existing.price = price_num
                                existing.salePrice = sale_price_num
                                existing.image = image
                                existing.images = images
                                existing.category = category_obj
                                existing.tags = tags
                                existing.variants = variants
                                existing.badge = badge
                                existing.badgeColor = badgeColor
                                existing.badgeTextColor = badgeTextColor
                                existing.rating = rating_num
                                existing.reviews = reviews_num
                                existing.couponNote = couponNote
                                existing.save()
                        else:
                            Product.objects.create(
                                id=prod_id if prod_id else None,
                                name=name,
                                description=description,
                                price=price_num,
                                salePrice=sale_price_num,
                                image=image,
                                images=images,
                                category=category_obj,
                                tags=tags,
                                variants=variants,
                                badge=badge,
                                badgeColor=badgeColor,
                                badgeTextColor=badgeTextColor,
                                rating=rating_num,
                                reviews=reviews_num,
                                couponNote=couponNote
                            )
                    
            all_products = ProductSerializer(Product.objects.all().order_by('id'), many=True).data
            all_categories = CategorySerializer(Category.objects.all(), many=True).data
            return Response({
                "status": "success",
                "message": "Configuration updated",
                "config_data": merged_config,
                "products": all_products,
                "categories": all_categories
            })
        except Exception as e:
            import traceback
            traceback.print_exc()
            return Response({"status": "error", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    def list(self, request, *args, **kwargs):
        try:
            response = super().list(request, *args, **kwargs)
            import hashlib
            prods = response.data if isinstance(response.data, list) else []
            prod_sig = "-".join(f"{p.get('id')}:{len(p.get('image') or '')}:{(p.get('image') or '')[:15]}" for p in prods)
            etag = f'W/"{hashlib.md5(prod_sig.encode()).hexdigest()[:16]}"'
            if_none_match = request.headers.get('If-None-Match')
            if if_none_match and if_none_match.strip() == etag:
                not_modified = Response(status=status.HTTP_304_NOT_MODIFIED)
                not_modified['ETag'] = etag
                not_modified['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
                return not_modified
            response['ETag'] = etag
            response['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
            return response
        except Exception as e:
            return Response([], status=status.HTTP_200_OK)

class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.all().order_by('id')
    serializer_class = ProductSerializer

    def list(self, request, *args, **kwargs):
        try:
            response = super().list(request, *args, **kwargs)
            import hashlib
            prods = response.data if isinstance(response.data, list) else []
            prod_sig = "-".join(f"{p.get('id')}:{len(p.get('image') or '')}:{(p.get('image') or '')[:15]}" for p in prods)
            etag = f'W/"{hashlib.md5(prod_sig.encode()).hexdigest()[:16]}"'
            if_none_match = request.headers.get('If-None-Match')
            if if_none_match and if_none_match.strip() == etag:
                not_modified = Response(status=status.HTTP_304_NOT_MODIFIED)
                not_modified['ETag'] = etag
                not_modified['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
                return not_modified
            response['ETag'] = etag
            response['Cache-Control'] = 'no-cache, max-age=0, must-revalidate'
            return response
        except Exception as e:
            return Response([], status=status.HTTP_200_OK)

class OrderViewSet(viewsets.ModelViewSet):
    queryset = Order.objects.all()
    serializer_class = OrderSerializer

    def create(self, request, *args, **kwargs):
        offer_code_str = request.data.get('offer_code')
        customer_email = request.data.get('customer_email', '').strip()
        offer_obj = None

        if offer_code_str:
            offer_obj = OfferCode.objects.filter(code__iexact=str(offer_code_str).strip(), is_active=True).first()
            if not offer_obj:
                return Response(
                    {'detail': f'Offer code "{offer_code_str}" is invalid or inactive.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if customer_email:
                if OfferUsage.objects.filter(offer=offer_obj, user_email__iexact=customer_email).exists():
                    return Response(
                        {'detail': f'You have already used offer code "{offer_obj.code}". Each offer code can only be used once per user.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

        # 1. Save your internal Order first
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.save()

        # If offer code was applied, record the usage
        if offer_obj and customer_email:
            try:
                user_obj = User.objects.filter(email__iexact=customer_email).first()
                OfferUsage.objects.get_or_create(
                    offer=offer_obj,
                    user_email=customer_email,
                    defaults={
                        'user': user_obj,
                        'order': order,
                        'discount_amount': order.discount_amount or 0
                    }
                )
            except Exception as e:
                print(f"Error creating OfferUsage: {e}")

        # Check if Razorpay is needed
        payment_method = request.data.get('payment_method', 'cod')
        tracking_url = build_guest_tracking_url(order, request)
        
        if payment_method in ['upi', 'credit_card']:
            amount_in_paise = int(order.total_amount * 100)
            if settings.RAZORPAY_KEY_ID.startswith('rzp_test_dummy'):
                return Response({
                    'order': OrderSerializer(order).data,
                    'tracking_id': order.tracking_id,
                    'tracking_url': tracking_url,
                    'email_sent': order.tracking_email_sent,
                    'razorpay_order_id': f"order_dummy_{order.id}",
                    'razorpay_key': settings.RAZORPAY_KEY_ID,
                    'amount': amount_in_paise
                })
            
            try:
                client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
                razorpay_order = client.order.create({
                    "amount": amount_in_paise,
                    "currency": "INR",
                    "receipt": f"order_rcptid_{order.id}"
                })
                
                return Response({
                    'order': OrderSerializer(order).data,
                    'tracking_id': order.tracking_id,
                    'tracking_url': tracking_url,
                    'email_sent': order.tracking_email_sent,
                    'razorpay_order_id': razorpay_order['id'],
                    'razorpay_key': settings.RAZORPAY_KEY_ID,
                    'amount': amount_in_paise
                })
            except Exception as e:
                # Fallback to standard response if Razorpay errors (e.g. invalid keys)
                print(f"Razorpay error: {e}")

        if order.is_guest and not order.tracking_email_sent:
            try:
                _, tracking_url, _ = send_guest_order_tracking_email(order, request)
            except Exception as e:
                print(f"Guest tracking email error: {e}")

        return Response({
            'order': OrderSerializer(order).data,
            'tracking_id': order.tracking_id,
            'tracking_url': tracking_url,
            'email_sent': order.tracking_email_sent,
        })

    def _finalize_paid_order(self, order_id, request):
        if not order_id:
            return None, None, False
        try:
            order = Order.objects.get(id=order_id)
            order.status = 'processing'
            order.save(update_fields=['status'])
            tracking_url = build_guest_tracking_url(order, request)
            if order.is_guest and not order.tracking_email_sent:
                try:
                    _, tracking_url, _ = send_guest_order_tracking_email(order, request)
                except Exception as e:
                    print(f"Guest tracking email error after payment: {e}")
            return order.tracking_id, tracking_url, order.tracking_email_sent
        except Order.DoesNotExist:
            return None, None, False

    @action(detail=False, methods=['post'])
    def verify_payment(self, request):
        order_id = request.data.get('order_id')
        if settings.RAZORPAY_KEY_ID.startswith('rzp_test_dummy'):
            tracking_id, tracking_url, email_sent = self._finalize_paid_order(order_id, request)
            return Response({
                'status': 'Payment Verified (Demo)',
                'tracking_id': tracking_id,
                'tracking_url': tracking_url,
                'email_sent': email_sent,
            })
            
        try:
            client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
            payment_id = request.data.get('razorpay_payment_id')
            razorpay_order_id = request.data.get('razorpay_order_id')
            signature = request.data.get('razorpay_signature')

            # Verify the signature
            client.utility.verify_payment_signature({
                'razorpay_order_id': razorpay_order_id,
                'razorpay_payment_id': payment_id,
                'razorpay_signature': signature
            })
            
            # If successful, mark database order as 'processing' and send guest tracking email
            tracking_id, tracking_url, email_sent = self._finalize_paid_order(order_id, request)
            
            return Response({
                'status': 'Payment Verified',
                'tracking_id': tracking_id,
                'tracking_url': tracking_url,
                'email_sent': email_sent,
            })
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

class OrderTrackView(APIView):
    """
    POST /api/orders/track/
    Body: { "email": "customer@example.com" } OR { "tracking_id": "PRK-..." }
    Returns matching orders with items.
    """
    def post(self, request):
        tracking_id = (request.data.get('tracking_id') or '').strip()
        email = (request.data.get('email') or '').strip()

        if tracking_id:
            orders = Order.objects.filter(
                tracking_id__iexact=tracking_id
            ).prefetch_related('items', 'items__product').order_by('-created_at')
            serializer = OrderSerializer(orders, many=True)
            return Response(serializer.data)

        if not email:
            return Response({'error': 'Email or tracking ID is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        orders = Order.objects.filter(
            customer_email__iexact=email
        ).prefetch_related('items', 'items__product').order_by('-created_at')
        
        serializer = OrderSerializer(orders, many=True)
        return Response(serializer.data)


class OrderTrackByIdView(APIView):
    """
    GET /api/orders/track/<tracking_id>/
    Returns the single order matching the guest tracking ID.
    """
    def get(self, request, tracking_id):
        cleaned_id = (tracking_id or '').strip()
        if not cleaned_id:
            return Response({'error': 'Tracking ID is required'}, status=status.HTTP_400_BAD_REQUEST)

        order = Order.objects.filter(
            tracking_id__iexact=cleaned_id
        ).prefetch_related('items', 'items__product').first()

        if not order:
            return Response({'error': 'No order found with this tracking ID.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = OrderSerializer(order)
        return Response(serializer.data)


class ReviewViewSet(viewsets.ModelViewSet):
    queryset = Review.objects.all().order_by('-created_at')
    serializer_class = ReviewSerializer

    def get_queryset(self):
        qs = Review.objects.all().order_by('-created_at')
        product_id = self.request.query_params.get('product')
        if product_id:
            try:
                qs = qs.filter(product_id=int(product_id))
            except (ValueError, TypeError):
                pass
        return qs

    def perform_create(self, serializer):
        product = serializer.validated_data.get('product')
        product_name = serializer.validated_data.get('product_name')
        if product and not product_name:
            product_name = product.name
        review = serializer.save(product_name=product_name)
        return review

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        if 'admin_reply' in request.data:
            reply_text = (request.data.get('admin_reply') or '').strip()
            instance.admin_reply = reply_text if reply_text else None
            instance.replied_at = timezone.now() if reply_text else None
            instance.save(update_fields=['admin_reply', 'replied_at'])
            serializer = self.get_serializer(instance)
            return Response(serializer.data)
        return super().partial_update(request, *args, **kwargs)

    @action(detail=True, methods=['post', 'patch'])
    def reply(self, request, pk=None):
        review = self.get_object()
        reply_text = (request.data.get('admin_reply') or '').strip()
        review.admin_reply = reply_text if reply_text else None
        review.replied_at = timezone.now() if reply_text else None
        review.save(update_fields=['admin_reply', 'replied_at'])
        serializer = self.get_serializer(review)
        return Response(serializer.data)


class OfferCodeViewSet(viewsets.ModelViewSet):
    queryset = OfferCode.objects.all().order_by('-created_at')
    serializer_class = OfferCodeSerializer

    def get_queryset(self):
        qs = OfferCode.objects.all().order_by('-created_at')
        active_only = self.request.query_params.get('active')
        if active_only and active_only.lower() in ['true', '1', 'yes']:
            qs = qs.filter(is_active=True)
        return qs

    @action(detail=False, methods=['get'])
    def active(self, request):
        """
        GET /api/offers/active/?email=user@example.com
        Returns active offer cards for the storefront.
        If email is provided, adds 'already_used: true/false' for each code.
        """
        email = request.query_params.get('email', '').strip()
        offers = OfferCode.objects.filter(is_active=True).order_by('-created_at')
        serializer = self.get_serializer(offers, many=True)
        data = serializer.data

        if email:
            used_offer_ids = set(
                OfferUsage.objects.filter(
                    user_email__iexact=email
                ).values_list('offer_id', flat=True)
            )
            for item in data:
                item['already_used'] = item['id'] in used_offer_ids
        else:
            for item in data:
                item['already_used'] = False

        return Response(data)

    @action(detail=False, methods=['post'])
    def validate(self, request):
        """
        POST /api/offers/validate/
        Body: {
            "code": "SAVE20",
            "email": "user@example.com",
            "items": [{"product": 1, "price": 500, "quantity": 1}],
            "subtotal": 500.00
        }
        """
        code = request.data.get('code', '').strip().upper()
        email = request.data.get('email', '').strip()
        items = request.data.get('items', [])
        subtotal = float(request.data.get('subtotal', 0) or 0)

        if not code:
            return Response(
                {'valid': False, 'message': 'Please enter an offer code.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        offer = OfferCode.objects.filter(code__iexact=code).first()
        if not offer:
            return Response(
                {'valid': False, 'message': f'Offer code "{code}" does not exist.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not offer.is_active:
            return Response(
                {'valid': False, 'message': f'Offer code "{offer.code}" is no longer active.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Single-use check per user email
        if email:
            already_used = OfferUsage.objects.filter(
                offer=offer,
                user_email__iexact=email
            ).exists()
            if already_used:
                return Response(
                    {
                        'valid': False,
                        'message': f'You have already used offer code "{offer.code}". Each offer code can only be used once per user.'
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

        # Check minimum order amount
        if offer.min_order_amount and subtotal < float(offer.min_order_amount):
            return Response(
                {
                    'valid': False,
                    'message': f'Offer code "{offer.code}" requires a minimum order of ₹{float(offer.min_order_amount):.2f}.'
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # Check product restriction & calculate discount
        pct = float(offer.discount_percentage)
        discount_amount = 0.0
        target_product_ids = offer.get_target_product_ids()

        if target_product_ids:
            # Code applies to specific products
            target_id_strs = [str(pid) for pid in target_product_ids]
            matching_items = [
                i for i in items
                if str(i.get('product') or i.get('id') or '') in target_id_strs
            ]
            if not matching_items:
                product_names_list = list(offer.products.values_list('name', flat=True))
                if not product_names_list and offer.product:
                    product_names_list = [offer.product.name]
                product_names_str = ", ".join(product_names_list) if product_names_list else "selected products"
                return Response(
                    {
                        'valid': False,
                        'message': f'Offer code "{offer.code}" is only applicable to: {product_names_str}.'
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

            eligible_total = sum(
                float(i.get('price', 0)) * int(i.get('quantity', 1))
                for i in matching_items
            )
            discount_amount = round(eligible_total * (pct / 100.0), 2)
        else:
            # Store-wide discount on all products
            discount_amount = round(subtotal * (pct / 100.0), 2)

        product_names_list = list(offer.products.values_list('name', flat=True))
        if not product_names_list and offer.product:
            product_names_list = [offer.product.name]
        product_name_display = ", ".join(product_names_list) if product_names_list else 'All Products'

        return Response({
            'valid': True,
            'code': offer.code,
            'title': offer.title,
            'description': offer.description,
            'discount_percentage': offer.discount_percentage,
            'discount_amount': discount_amount,
            'product_id': offer.product.id if offer.product else (target_product_ids[0] if len(target_product_ids) == 1 else None),
            'product_ids': target_product_ids,
            'product_name': product_name_display,
            'message': f'🎉 Code {offer.code} applied! {offer.discount_percentage}% discount (Save ₹{discount_amount:.2f})'
        })


class BlogPostViewSet(viewsets.ModelViewSet):
    queryset = BlogPost.objects.all().order_by('-is_featured', '-published_date', '-created_at')
    serializer_class = BlogPostSerializer

    def get_queryset(self):
        qs = BlogPost.objects.all().order_by('-is_featured', '-published_date', '-created_at')
        published_only = self.request.query_params.get('published')
        if published_only and published_only.lower() in ['true', '1', 'yes']:
            qs = qs.filter(is_published=True)
        return qs


