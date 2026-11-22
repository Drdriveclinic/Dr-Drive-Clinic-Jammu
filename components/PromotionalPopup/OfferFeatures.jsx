import React from 'react';

/**
 * SECTION E: BENEFIT STRIP & SECTION F: TERMS & CONDITIONS
 * Displays the 4 minimalist red-line icon features in a horizontal strip
 * (adapting to a 2x2 grid on mobile) followed by the compact Terms & Conditions.
 */
const FEATURES = [
  {
    id: 'long-lasting',
    title: 'Long Lasting Protection',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    )
  },
  {
    id: 'enhanced-gloss',
    title: 'Enhanced Gloss & Shine',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="12 2 14.8 8.5 22 9.3 16.5 14 18.2 21 12 17.3 5.8 21 7.5 14 2 9.3 9.2 8.5 12 2" />
      </svg>
    )
  },
  {
    id: 'hydrophobic',
    title: 'Hydrophobic Surface',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
      </svg>
    )
  },
  {
    id: 'uv-scratch',
    title: 'UV & Scratch Resistant',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="m4.93 4.93 1.41 1.41" />
        <path d="m17.66 17.66 1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="m6.34 17.66-1.41 1.41" />
        <path d="m19.07 4.93-1.41 1.41" />
      </svg>
    )
  }
];

const TERMS = [
  'Offer valid only for the first 5 PPF bookings.',
  'Applicable on full car PPF packages only.',
  'Cannot be combined with any other offer.',
  'Management reserves the right to modify or withdraw the offer anytime.'
];

const OfferFeatures = () => {
  return (
    <div className="tdc-promo-mid-stack">
      {/* Section E: 4-Benefit Horizontal Strip (2x2 Grid on Mobile) */}
      <section className="tdc-promo-feature-strip" aria-label="Key Protection Features">
        {FEATURES.map((item) => (
          <div key={item.id} className="tdc-promo-feature-item">
            <span className="tdc-promo-feature-icon">{item.icon}</span>
            <span className="tdc-promo-feature-text">{item.title}</span>
          </div>
        ))}
      </section>

      {/* Section F: Compact Terms & Conditions */}
      <section className="tdc-promo-terms-box" aria-label="Offer Terms and Conditions">
        <span className="tdc-promo-terms-title">Terms &amp; Conditions:</span>
        <ul className="tdc-promo-terms-list">
          {TERMS.map((term, idx) => (
            <li key={idx} className="tdc-promo-terms-item">
              {term}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default React.memo(OfferFeatures);
