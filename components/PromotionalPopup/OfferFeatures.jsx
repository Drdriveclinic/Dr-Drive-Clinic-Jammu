import React from 'react';

/**
 * Clean 4-Feature Strip
 */
const FEATURES = [
  'Long Lasting Protection',
  'Enhanced Gloss & Shine',
  'Hydrophobic Surface',
  'UV & Scratch Resistant'
];

const OfferFeatures = () => {
  return (
    <div className="tdc-promo-features" aria-label="Key PPF Features">
      {FEATURES.map((label) => (
        <span key={label} className="tdc-promo-feature-chip">
          <span className="tdc-promo-chip-dot" aria-hidden="true" />
          {label}
        </span>
      ))}
    </div>
  );
};

export default React.memo(OfferFeatures);
