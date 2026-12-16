import './CheckoutChoiceModal.css';

export default function CheckoutChoiceModal({
  isOpen,
  onClose,
  onGuestCheckout,
  onLoginCheckout,
  primaryColor = '#004E38',
  variant = 'modal', // 'drawer' (bottom-docked in cart) | 'modal' (centered on page)
}) {
  if (!isOpen) return null;

  return (
    <div
      className={`checkout-choice-backdrop checkout-choice-backdrop--${variant}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`checkout-choice-dialog checkout-choice-dialog--${variant}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-choice-title"
      >
        <button
          type="button"
          className="checkout-choice-close"
          onClick={onClose}
          aria-label="Close checkout options"
        >
          &times;
        </button>
        <h3 id="checkout-choice-title" className="checkout-choice-title" style={{ color: primaryColor }}>
          Choose how to checkout
        </h3>
        <p className="checkout-choice-subtitle">
          Continue as a guest for quick checkout, or login to your account.
        </p>
        <div className="checkout-choice-actions">
          <button
            type="button"
            className="checkout-choice-btn checkout-choice-btn--primary"
            style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
            onClick={onGuestCheckout}
          >
            Continue as Guest
          </button>
          <button
            type="button"
            className="checkout-choice-btn checkout-choice-btn--outline"
            style={{ color: primaryColor, borderColor: primaryColor }}
            onClick={onLoginCheckout}
          >
            Login
          </button>
        </div>
      </div>
    </div>
  );
}
