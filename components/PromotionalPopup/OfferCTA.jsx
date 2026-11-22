import React from 'react';

/**
 * Clean Booking CTA & Contact Footer
 */
const WHATSAPP_NUMBER = '917006134729';
const WHATSAPP_MESSAGE =
  'Hi The Drive Clinic, I am interested in your First 5 Cars Only PPF offer. I would like to know more about the package and booking process.';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

const OfferCTA = ({ onBookClick }) => {
  return (
    <footer className="tdc-promo-footer">
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="tdc-promo-cta-btn"
        onClick={onBookClick}
        aria-label="Book Now on WhatsApp for the First 5 Cars Only PPF Offer"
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
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
        <span>BOOK NOW</span>
        <span className="tdc-promo-cta-arrow" aria-hidden="true">→</span>
      </a>

      <div className="tdc-promo-contact-row">
        <a href="tel:+917006134729" className="tdc-promo-tel">
          70061 34729
        </a>
        <span className="tdc-promo-sep" aria-hidden="true">•</span>
        <a href="tel:+917006813922" className="tdc-promo-tel">
          70068 13922
        </a>
        <span className="tdc-promo-sep" aria-hidden="true">•</span>
        <span className="tdc-promo-loc">Nanak Nagar, Jammu</span>
      </div>

      <p className="tdc-promo-fineprint">
        *Valid for the first 5 full-car PPF bookings only. Cannot be combined with other offers.
      </p>
    </footer>
  );
};

export default React.memo(OfferCTA);
