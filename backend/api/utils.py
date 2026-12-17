import base64
import html
import os
import re
from io import BytesIO
from urllib.parse import urlparse
from django.conf import settings
from django.core.mail import send_mail

def compress_base64_image(base64_str, max_width=1200, max_height=1200, quality=85):
    """
    Fast base64 image compression.
    If image is already a WebP data URL under 800KB, returns immediately without re-encoding.
    """
    if not base64_str or not isinstance(base64_str, str):
        return base64_str
        
    # If it's a standard URL (http/https or relative path), return as is
    if not base64_str.startswith('data:image/'):
        return base64_str

    # Fast bypass: preserve vector SVG images without PIL rasterization
    if base64_str.startswith('data:image/svg+xml'):
        return base64_str

    # Fast bypass: if it's already WebP and < 800KB, it's already optimized by the frontend
    if base64_str.startswith('data:image/webp;base64,') and len(base64_str) < 800000:
        return base64_str

    # Check if it's a base64 data URL
    match = re.match(r'^data:image/(\w+);base64,(.+)$', base64_str, re.DOTALL)
    if not match:
        return base64_str

    try:
        from PIL import Image
    except Exception:
        return base64_str
        
    img_data_b64 = match.group(2)
    
    try:
        img_bytes = base64.b64decode(img_data_b64)
        img = Image.open(BytesIO(img_bytes))
        width, height = img.size
        
        resized = False
        if width > max_width or height > max_height:
            if width > height:
                new_height = int((height * max_width) / width)
                new_width = max_width
            else:
                new_width = int((width * max_height) / height)
                new_height = max_height
            img = img.resize((new_width, new_height), Image.BICUBIC)
            resized = True
        elif base64_str.startswith('data:image/webp;base64,'):
            return base64_str
        
        output = BytesIO()
        img.save(output, format='WEBP', quality=quality, method=3)
        compressed_bytes = output.getvalue()
        compressed_b64 = base64.b64encode(compressed_bytes).decode('utf-8')
        new_base64_str = f"data:image/webp;base64,{compressed_b64}"
        if resized or len(new_base64_str) < len(base64_str):
            return new_base64_str
        return base64_str
    except Exception:
        return base64_str


def _is_trusted_frontend_origin(url_value):
    """Validate an origin/URL candidate and return clean scheme://netloc if trusted."""
    if not url_value or not isinstance(url_value, str):
        return None
    parsed = urlparse(url_value.strip())
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return None
    host = (parsed.hostname or '').lower()
    if (
        host in ('localhost', '127.0.0.1', 'prakrithi.in', 'www.prakrithi.in')
        or host.endswith('.prakrithi.in')
        or host.endswith('.vercel.app')
        or host.endswith('.onrender.com')
    ):
        return f"{parsed.scheme}://{parsed.netloc}"
    configured = getattr(settings, 'FRONTEND_URL', '')
    if configured:
        cfg_parsed = urlparse(configured.strip())
        if cfg_parsed.netloc and cfg_parsed.netloc.lower() == parsed.netloc.lower():
            return f"{parsed.scheme}://{parsed.netloc}"
    return None


def resolve_frontend_base_url(request=None):
    """Determine the storefront base URL from request payload/headers or settings."""
    if request is not None:
        data_url = request.data.get('frontend_url') if hasattr(request, 'data') and isinstance(request.data, dict) else None
        for candidate in (
            data_url,
            request.headers.get('Origin'),
            request.headers.get('Referer'),
        ):
            trusted = _is_trusted_frontend_origin(candidate)
            if trusted:
                return trusted.rstrip('/')
    fallback = getattr(settings, 'FRONTEND_URL', None) or os.environ.get('FRONTEND_URL') or 'http://localhost:5173'
    return fallback.rstrip('/')


def build_guest_tracking_url(order, request=None):
    """Build the direct guest order tracking link containing the generated tracking ID."""
    base_url = resolve_frontend_base_url(request)
    return f"{base_url}/track-order/{order.tracking_id}"


def send_transactional_email(to_email, subject, plain_content, html_content):
    """
    Send an email via Resend HTTP API, Brevo HTTP API, or Django SMTP fallback.
    Uses Django's configured backend directly under locmem/test backends.
    Returns (email_sent: bool, error_message: str | None).
    """
    if not to_email:
        return False, 'Recipient email is missing.'

    email_backend = getattr(settings, 'EMAIL_BACKEND', '')
    if email_backend in (
        'django.core.mail.backends.locmem.EmailBackend',
        'django.core.mail.backends.console.EmailBackend',
        'django.core.mail.backends.dummy.EmailBackend',
    ):
        try:
            send_mail(
                subject=subject,
                message=plain_content,
                from_email=settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER or 'noreply@prakrithi.in',
                recipient_list=[to_email],
                html_message=html_content,
                fail_silently=False,
            )
            return True, None
        except Exception as exc:
            return False, str(exc)

    last_error = None

    # 1. Resend HTTP REST API
    resend_key = os.environ.get('RESEND_API_KEY') or getattr(settings, 'RESEND_API_KEY', None)
    if resend_key:
        try:
            import requests
            env_from = os.environ.get('RESEND_FROM_EMAIL')
            from_candidates = [env_from] if env_from else [
                'Prakrithi Naturals <noreply@prakrithi.in>',
                'Prakrithi Naturals <onboarding@resend.dev>',
            ]
            for cand_from in from_candidates:
                r = requests.post(
                    "https://api.resend.com/emails",
                    headers={
                        "Authorization": f"Bearer {resend_key.strip()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": cand_from,
                        "to": [to_email],
                        "subject": subject,
                        "html": html_content,
                    },
                    timeout=5,
                )
                if r.status_code in (200, 201):
                    return True, None
                last_error = f"Resend API error ({r.status_code}): {r.text}"
        except Exception as exc:
            last_error = f"Resend error: {exc}"

    # 2. Brevo HTTP REST API
    brevo_key = os.environ.get('BREVO_API_KEY')
    if brevo_key:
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
                    "to": [{"email": to_email}],
                    "subject": subject,
                    "htmlContent": html_content,
                },
                timeout=5,
            )
            if r.status_code in (200, 201):
                return True, None
            last_error = f"Brevo API error ({r.status_code}): {r.text}"
        except Exception as exc:
            last_error = f"Brevo error: {exc}"

    # 3. SMTP Fallback
    if getattr(settings, 'EMAIL_HOST_USER', None) and getattr(settings, 'EMAIL_HOST_PASSWORD', None):
        try:
            send_mail(
                subject=subject,
                message=plain_content,
                from_email=settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER,
                recipient_list=[to_email],
                html_message=html_content,
                fail_silently=False,
            )
            return True, None
        except Exception as exc:
            last_error = str(exc)

    return False, last_error


def send_guest_order_tracking_email(order, request=None):
    """
    Send the order confirmation and direct tracking link to a guest customer's email.
    Marks order.tracking_email_sent = True on success.
    Returns (email_sent: bool, tracking_url: str, error_message: str | None).
    """
    tracking_url = build_guest_tracking_url(order, request)
    if not order.customer_email:
        return False, tracking_url, 'Customer email is missing.'

    safe_name = html.escape(order.customer_name or 'Valued Customer')
    safe_tracking_id = html.escape(order.tracking_id or '')
    safe_tracking_url = html.escape(tracking_url)
    safe_address = html.escape(order.shipping_address or '').replace('\n', '<br>')

    items = list(order.items.select_related('product').all())
    item_rows_html = ''
    item_lines_plain = []
    for item in items:
        product_name = item.product.name if item.product else f"Product #{item.product_id}"
        safe_product_name = html.escape(product_name)
        item_rows_html += (
            f"<tr>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #edf2f7;color:#1a332a;'>{safe_product_name}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #edf2f7;text-align:center;color:#4a5568;'>&times;{item.quantity}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #edf2f7;text-align:right;font-weight:600;color:#1a332a;'>&#8377;{float(item.price):.2f}</td>"
            f"</tr>"
        )
        item_lines_plain.append(f"- {product_name} x{item.quantity} — Rs.{float(item.price):.2f}")

    payment_labels = {
        'cod': 'Cash on Delivery',
        'upi': 'UPI / Wallet',
        'credit_card': 'Credit / Debit Card',
    }
    payment_label = html.escape(payment_labels.get(order.payment_method, order.payment_method or ''))

    subject = f"Order Confirmed ({order.tracking_id}) — Track Your Order | Prakrithi Naturals"
    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body {{ font-family: 'Helvetica Neue', Arial, sans-serif; background-color: #f7faf8; color: #1a332a; margin: 0; padding: 24px; }}
        .card {{ max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 32px; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid #e5ede9; }}
        .brand {{ font-size: 20px; font-weight: 800; color: #004E38; text-transform: uppercase; letter-spacing: 1.5px; text-align: center; margin-bottom: 20px; }}
        h2 {{ font-size: 20px; color: #004E38; margin: 0 0 12px; }}
        p {{ font-size: 14px; color: #4a5568; line-height: 1.6; margin: 0 0 14px; }}
        .tracking-box {{ background: #f0f7f4; border: 2px dashed #004E38; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0; }}
        .tracking-label {{ font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #4a5568; margin-bottom: 6px; font-weight: 700; }}
        .tracking-id {{ font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #004E38; font-family: monospace; margin: 0; }}
        .cta-wrap {{ text-align: center; margin: 24px 0; }}
        .cta-btn {{ display: inline-block; background-color: #004E38; color: #ffffff !important; text-decoration: none; padding: 14px 28px; border-radius: 10px; font-weight: 700; font-size: 15px; }}
        .summary-table {{ width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; }}
        .summary-table th {{ text-align: left; padding: 8px 12px; background: #f7faf8; color: #4a5568; font-size: 11px; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; }}
        .meta-box {{ background: #f9fafb; border: 1px solid #edf2f7; border-radius: 10px; padding: 14px; font-size: 13px; color: #4a5568; margin-top: 16px; }}
        .link-fallback {{ font-size: 12px; color: #718096; word-break: break-all; margin-top: 16px; }}
        .footer {{ font-size: 12px; color: #a0aec0; text-align: center; margin-top: 24px; border-top: 1px solid #edf2f7; padding-top: 16px; }}
      </style>
    </head>
    <body>
      <div class="card">
        <div class="brand">Prakrithi Naturals</div>
        <h2>Thank You for Your Order!</h2>
        <p>Hello {safe_name},</p>
        <p>Your guest order <strong>#{order.id}</strong> has been placed successfully. Use your unique Tracking ID or click the button below anytime to track your order status.</p>

        <div class="tracking-box">
          <div class="tracking-label">Your Order Tracking ID</div>
          <div class="tracking-id">{safe_tracking_id}</div>
        </div>

        <div class="cta-wrap">
          <a href="{safe_tracking_url}" class="cta-btn">Track My Order &rarr;</a>
        </div>

        {f'<table class="summary-table"><thead><tr><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Price</th></tr></thead><tbody>{item_rows_html}</tbody></table>' if item_rows_html else ''}

        <div class="meta-box">
          <div><strong>Payment Method:</strong> {payment_label}</div>
          <div><strong>Total Amount:</strong> &#8377;{float(order.total_amount):.2f}</div>
          <div style="margin-top:6px;"><strong>Delivery Address:</strong><br>{safe_address}</div>
        </div>

        <p class="link-fallback">
          If the button doesn&apos;t work, copy and paste this link into your browser:<br>
          <a href="{safe_tracking_url}" style="color:#004E38;">{safe_tracking_url}</a>
        </p>

        <div class="footer">
          &copy; Prakrithi Naturals. All rights reserved.
        </div>
      </div>
    </body>
    </html>
    """

    plain_items_text = "\n".join(item_lines_plain)
    plain_content = (
        f"Hello {order.customer_name or 'Valued Customer'},\n\n"
        f"Thank you for your order with Prakrithi Naturals!\n"
        f"Order #: {order.id}\n"
        f"Tracking ID: {order.tracking_id}\n"
        f"Total Amount: Rs.{float(order.total_amount):.2f}\n\n"
        f"Items:\n{plain_items_text}\n\n"
        f"Click the link below to track your order anytime:\n"
        f"{tracking_url}\n\n"
        f"— Prakrithi Naturals"
    )

    email_sent, error_msg = send_transactional_email(
        to_email=order.customer_email,
        subject=subject,
        plain_content=plain_content,
        html_content=html_content,
    )
    if email_sent:
        order.tracking_email_sent = True
        order.save(update_fields=['tracking_email_sent'])
    else:
        print(f"[GUEST ORDER TRACKING EMAIL] Failed for Order #{order.id} ({order.tracking_id}): {error_msg}")
    return email_sent, tracking_url, error_msg
