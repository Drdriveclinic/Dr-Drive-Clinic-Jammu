import React from 'react';

/**
 * Clean, Minimalist Studio Header + Main Offer Headline
 */
const OfferHeader = ({ onClose, closeButtonRef }) => {
  return (
    <header className="tdc-promo-header">
      <div className="tdc-promo-topbar">
        <div className="tdc-promo-brand">
          <span className="tdc-promo-brand-dot" aria-hidden="true" />
          <span className="tdc-promo-brand-title">THE DRIVE CLINIC</span>
          <span className="tdc-promo-brand-sep" aria-hidden="true">•</span>
          <span className="tdc-promo-brand-sub">DETAILING STUDIO &amp; CAR WASH</span>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          className="tdc-promo-close-btn"
          onClick={onClose}
          aria-label="Close promotional offer"
          title="Close (Esc)"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </header>
  );
};

export default React.memo(OfferHeader);
