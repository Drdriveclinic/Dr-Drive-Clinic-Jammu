import React from 'react';

/**
 * SECTION A: HEADER & SECTION B: MAIN OFFER BANNER
 * Recreates the black-and-red motorsport showroom header and the dominant
 * "FIRST 5 CARS ONLY" promotional campaign hero banner.
 */
const OfferHeader = ({ onClose, closeButtonRef }) => {
  return (
    <header className="tdc-promo-header-wrap">
      {/* Top Studio Brand Bar (Section A) */}
      <div className="tdc-promo-brandbar">
        <div className="tdc-promo-brand-left">
          <div className="tdc-promo-crest" aria-hidden="true">
            <span className="tdc-promo-crest-ring" />
            <span className="tdc-promo-crest-monogram">TDC</span>
          </div>
          <div className="tdc-promo-brand-copy">
            <div className="tdc-promo-brand-title-row">
              <span className="tdc-promo-brand-name">THE DRIVE CLINIC</span>
              <span className="tdc-promo-brand-badge">JAMMU STUDIO</span>
            </div>
            <p className="tdc-promo-brand-sub">DETAILING STUDIO &amp; CAR WASH</p>
          </div>
        </div>

        <div className="tdc-promo-brand-right">
          <p className="tdc-promo-tagline">&ldquo;Where Car Gets Their Shine Back&rdquo;</p>
          <button
            ref={closeButtonRef}
            type="button"
            className="tdc-promo-close-btn"
            onClick={onClose}
            aria-label="Close promotional offer popup"
            title="Close (Esc)"
          >
            <svg
              width="20"
              height="20"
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
      </div>

      {/* Main Offer Banner (Section B) */}
      <div className="tdc-promo-offer-banner">
        <div className="tdc-promo-banner-stripes" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>

        <div className="tdc-promo-offer-grid">
          <div className="tdc-promo-offer-number-wrap" aria-hidden="true">
            <span className="tdc-promo-offer-number-glow">5</span>
            <span className="tdc-promo-offer-number">5</span>
          </div>

          <div className="tdc-promo-offer-copy">
            <div className="tdc-promo-offer-kicker">
              <span className="tdc-promo-live-dot" aria-hidden="true" />
              <span>EXCLUSIVE LAUNCH ALLOCATION • LIMITED TO 5 VEHICLES</span>
            </div>
            <h2 id="tdc-promo-modal-title" className="tdc-promo-offer-headline">
              FIRST <span className="tdc-promo-headline-num">5</span> CARS ONLY
            </h2>
            <p id="tdc-promo-modal-desc" className="tdc-promo-offer-subheadline">
              Get Premium PPF for Your Car &amp; Enjoy Exclusive Complimentary Benefits.
            </p>
          </div>

          <div className="tdc-promo-offer-stamp" aria-label="Limited to 5 Bookings">
            <span className="tdc-promo-stamp-top">LIMITED</span>
            <span className="tdc-promo-stamp-mid">05 SLOTS</span>
            <span className="tdc-promo-stamp-bot">FULL CAR PPF</span>
          </div>
        </div>
      </div>
    </header>
  );
};

export default React.memo(OfferHeader);
