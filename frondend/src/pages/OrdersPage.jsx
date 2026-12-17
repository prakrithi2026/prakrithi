import { useState, useEffect, useCallback } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import Navbar from '../components/storefront/Navbar';
import Footer from '../components/storefront/Footer';
import AnnouncementBar from '../components/storefront/AnnouncementBar';
import { useSiteConfig } from '../context/SiteConfigContext';
import API_BASE_URL from '../utils/api';
import './OrdersPage.css';

const STATUS_COLORS = {
  pending: { bg: '#fff8e1', color: '#f57f17', label: '⏳ Pending' },
  processing: { bg: '#e3f2fd', color: '#1565c0', label: '⚙️ Processing' },
  shipped: { bg: '#e8f5e9', color: '#2e7d32', label: '🚚 Shipped' },
  delivered: { bg: '#e8f5e9', color: '#1b5e20', label: '✅ Delivered' },
  cancelled: { bg: '#fce4ec', color: '#b71c1c', label: '❌ Cancelled' },
};

const PAYMENT_LABELS = {
  cod: 'Cash on Delivery',
  upi: 'UPI / Wallet',
  credit_card: 'Credit / Debit Card',
};

export default function OrdersPage() {
  const { config } = useSiteConfig();
  const { theme } = config;
  const { trackingId: routeTrackingId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialQueryId = routeTrackingId || searchParams.get('tracking_id') || searchParams.get('id') || '';
  const [queryInput, setQueryInput] = useState(initialQueryId);
  const [orders, setOrders] = useState(null);
  const [loading, setLoading] = useState(Boolean(initialQueryId));
  const [error, setError] = useState('');

  const fetchOrderByTrackingId = useCallback(async (tid, { updateInput = false } = {}) => {
    const cleaned = (tid || '').trim();
    if (!cleaned) return;
    setLoading(true);
    setError('');
    setOrders(null);
    try {
      const res = await fetch(`${API_BASE_URL}/orders/track/${encodeURIComponent(cleaned)}/`);
      if (updateInput) setQueryInput(cleaned);
      if (res.status === 404) {
        setOrders([]);
        return;
      }
      if (!res.ok) throw new Error('Server error');
      const data = await res.json();
      setOrders(data ? [data] : []);
    } catch {
      setError('Failed to fetch order details. Please check your tracking ID and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Track My Orders — Prakrithi Naturals';
  }, []);

  useEffect(() => {
    const targetId = routeTrackingId || searchParams.get('tracking_id') || searchParams.get('id') || '';
    if (!targetId) return;
    let active = true;
    const loadFromUrl = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/orders/track/${encodeURIComponent(targetId.trim())}/`);
        if (!active) return;
        setQueryInput(targetId.trim());
        if (res.status === 404) {
          setOrders([]);
          return;
        }
        if (!res.ok) throw new Error('Server error');
        const data = await res.json();
        setOrders(data ? [data] : []);
      } catch {
        if (active) setError('Failed to fetch order details. Please check your tracking ID and try again.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadFromUrl();
    return () => { active = false; };
  }, [routeTrackingId, searchParams]);

  const handleTrack = async (e) => {
    e.preventDefault();
    const cleaned = queryInput.trim();
    if (!cleaned) return;

    const isEmail = cleaned.includes('@');
    if (!isEmail) {
      navigate(`/track-order/${encodeURIComponent(cleaned)}`);
      await fetchOrderByTrackingId(cleaned);
      return;
    }

    setLoading(true);
    setError('');
    setOrders(null);
    try {
      const res = await fetch(`${API_BASE_URL}/orders/track/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned }),
      });
      if (!res.ok) throw new Error('Server error');
      const data = await res.json();
      setOrders(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to fetch orders. Please check your email and try again.');
    } finally {
      setLoading(false);
    }
  };

  const themeStyle = { '--primary': theme.primaryColor, '--accent': theme.accentColor, fontFamily: theme.fontFamily };

  return (
    <div className="orders-page storefront" style={themeStyle}>
      <AnnouncementBar />
      <Navbar />
      <main className="orders-main">
        <div className="orders-breadcrumb">
          <Link to="/">Home</Link> <span>/</span> <span>Track Order</span>
        </div>

        <div className="orders-container">
          <div className="orders-search-card">
            <div className="orders-search-icon">📦</div>
            <h1 className="orders-title">Track Your Orders</h1>
            <p className="orders-subtitle">
              Enter your <strong>Tracking ID</strong> (e.g. PRK-...) from your confirmation email, or the <strong>email address</strong> you used during checkout.
            </p>

            <form className="orders-form" onSubmit={handleTrack}>
              <input
                type="text"
                placeholder="Enter Tracking ID (PRK-...) or Email Address"
                value={queryInput}
                onChange={e => setQueryInput(e.target.value)}
                required
                className="orders-email-input"
              />
              <button
                type="submit"
                className="orders-track-btn"
                style={{ backgroundColor: theme.primaryColor }}
                disabled={loading}
              >
                {loading ? '⏳ Searching...' : 'Track Order →'}
              </button>
            </form>
          </div>

          {error && (
            <div className="orders-error">
              <span>⚠️</span> {error}
            </div>
          )}

          {orders !== null && (
            <div className="orders-results">
              {orders.length === 0 ? (
                <div className="orders-empty">
                  <div className="orders-empty__icon">🔍</div>
                  <h3>No orders found</h3>
                  <p>No orders matched that Tracking ID or email address.</p>
                  <Link to="/shop" className="orders-shop-link" style={{ backgroundColor: theme.primaryColor }}>
                    Start Shopping →
                  </Link>
                </div>
              ) : (
                <>
                  <h2 className="orders-results__title">{orders.length} Order{orders.length !== 1 ? 's' : ''} Found</h2>
                  {orders.map(order => {
                    const statusInfo = STATUS_COLORS[order.status] || STATUS_COLORS.pending;
                    return (
                      <div key={order.id} className="order-card">
                        <div className="order-card__header">
                          <div className="order-card__meta">
                            <span className="order-card__id">Order #{order.id}</span>
                            {order.tracking_id && (
                              <span className="order-card__tracking-badge">{order.tracking_id}</span>
                            )}
                            <span className="order-card__date">
                              {new Date(order.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          </div>
                          <span
                            className="order-card__status"
                            style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}
                          >
                            {statusInfo.label}
                          </span>
                        </div>

                        <div className="order-card__body">
                          <div className="order-card__info">
                            <p><strong>Customer:</strong> {order.customer_name}</p>
                            <p><strong>Phone:</strong> {order.customer_phone}</p>
                            <p><strong>Address:</strong> {order.shipping_address}</p>
                            <p><strong>Payment:</strong> {PAYMENT_LABELS[order.payment_method] || order.payment_method}</p>
                          </div>

                          {order.items && order.items.length > 0 && (
                            <div className="order-card__items">
                              <p className="order-card__items-title">Items Ordered</p>
                              {order.items.map((item, i) => {
                                const matchedProduct = (config.products || []).find(p => String(p.id) === String(item.product));
                                const productName = item.product_name || (matchedProduct ? matchedProduct.name : `Product #${item.product}`);
                                return (
                                  <div key={i} className="order-item">
                                    <span className="order-item__qty">×{item.quantity}</span>
                                    <span className="order-item__name" title={productName}>{productName}</span>
                                    <span className="order-item__price">₹{parseFloat(item.price).toLocaleString('en-IN')}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {order.offer_code && parseFloat(order.discount_amount || 0) > 0 && (
                            <div className="order-card__discount">
                              <span>🏷️ Offer Applied ({order.offer_code})</span>
                              <span>-₹{parseFloat(order.discount_amount).toLocaleString('en-IN')}</span>
                            </div>
                          )}

                          <div className="order-card__total">
                            <span>Total Paid</span>
                            <span>₹{parseFloat(order.total_amount).toLocaleString('en-IN')}</span>
                          </div>
                        </div>

                        {/* Status tracker */}
                        {order.status !== 'cancelled' && (
                          <div className="order-tracker">
                            {['pending', 'processing', 'shipped', 'delivered'].map((step, i) => {
                              const steps = ['pending', 'processing', 'shipped', 'delivered'];
                              const currentIdx = steps.indexOf(order.status);
                              const isDone = i <= currentIdx;
                              const labels = ['Order Placed', 'Processing', 'Shipped', 'Delivered'];
                              return (
                                <div key={step} className={`order-tracker__step ${isDone ? 'done' : ''}`} style={isDone ? { '--step-color': theme.primaryColor } : {}}>
                                  <div className="order-tracker__dot" style={isDone ? { backgroundColor: theme.primaryColor } : {}} />
                                  <span>{labels[i]}</span>
                                  {i < 3 && <div className={`order-tracker__line ${isDone && i < currentIdx ? 'done' : ''}`} style={isDone && i < currentIdx ? { backgroundColor: theme.primaryColor } : {}} />}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
