import React from 'react';

/**
 * SECTION G: BOOKING CTA AND CONTACT INFORMATION
 * High-converting WhatsApp BOOK NOW button with telephone icon,
 * clickable tel: links for 70061 34729 and 70068 13922, website URL,
 * Jammu studio location badge, and "Drive Better. Shine Longer." tagline.
 */
const WHATSAPP_NUMBER = '917006134729';
const WHATSAPP_MESSAGE =
  'Hi The Drive Clinic, I am interested in your First 5 Cars Only PPF offer. I would like to know more about the package and booking process.';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

const OfferCTA = ({ onBookClick }) => {
  return (
    <footer className="tdc-promo-cta-footer">
      <div className="tdc-promo-cta-main">
        {/* Primary Red Booking Button -> Opens WhatsApp with pre-populated message */}
        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tdc-promo-book-btn"
          onClick={onBookClick}
          aria-label="Book Now on WhatsApp for the First 5 Cars Only PPF Offer"
        >
          <span className="tdc-promo-book-icon" aria-hidden="true">
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </span>
          <span className="tdc-promo-book-label">BOOK NOW</span>
          <span className="tdc-promo-book-arrow" aria-hidden="true">→</span>
        </a>

        {/* Direct Clickable Contact Numbers */}
        <div className="tdc-promo-contact-group">
          <span className="tdc-promo-contact-eyebrow">DIRECT STUDIO HOTLINE</span>
          <div className="tdc-promo-phone-links">
            <a href="tel:+917006134729" className="tdc-promo-phone-link">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>70061 34729</span>
            </a>
            <span className="tdc-promo-phone-divider" aria-hidden="true">|</span>
            <a href="tel:+917006813922" className="tdc-promo-phone-link">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>70068 13922</span>
            </a>
          </div>
        </div>
      </div>

      {/* Meta Bar: Website, Location (Jammu), and Signature Tagline */}
      <div className="tdc-promo-meta-bar">
        <div className="tdc-promo-meta-links">
          <a
            href="https://www.thedriveclinic.com"
            target="_blank"
            rel="noopener noreferrer"
            className="tdc-promo-website-link"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span>www.thedriveclinic.com</span>
          </a>

          <span className="tdc-promo-meta-sep" aria-hidden="true">•</span>

          <span className="tdc-promo-location">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>Jammu</span>
          </span>
        </div>

        <p className="tdc-promo-footer-tagline">&ldquo;Drive Better. Shine Longer.&rdquo;</p>
      </div>
    </footer>
  );
};

export default React.memo(OfferCTA);
