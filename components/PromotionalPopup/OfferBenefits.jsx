import React from 'react';

/**
 * Clean Hero Banner + Two Minimalist Free Benefit Cards
 */
const OfferBenefits = ({
  heroCarImage = '/assets/img/promo/black-sedan-studio.jpg',
  heroCarFallback = '/assets/img/studio/studio-showcase.png'
}) => {
  const handleImageError = (fallbackSrc) => (e) => {
    if (e.currentTarget.src && !e.currentTarget.src.endsWith(fallbackSrc)) {
      e.currentTarget.src = fallbackSrc;
    }
  };

  return (
    <div className="tdc-promo-body">
      {/* Clean Hero Visual with Offer Overlay */}
      <div className="tdc-promo-hero">
        <img
          src={heroCarImage}
          alt="Glossy black luxury sedan inside The Drive Clinic detailing studio"
          className="tdc-promo-hero-img"
          loading="eager"
          decoding="async"
          width="600"
          height="260"
          onError={handleImageError(heroCarFallback)}
        />
        <div className="tdc-promo-hero-gradient" aria-hidden="true" />

        <div className="tdc-promo-hero-content">
          <span className="tdc-promo-pill-badge">FIRST 5 CARS ONLY</span>
          <h2 id="tdc-promo-modal-title" className="tdc-promo-title">
            FREE PROTECTION WORTH <span className="tdc-promo-text-red">₹20,000+</span>
          </h2>
          <p id="tdc-promo-modal-desc" className="tdc-promo-subtitle">
            Get Full Car PPF &amp; enjoy two complimentary studio upgrades:
          </p>
        </div>
      </div>

      {/* Two Clean Side-by-Side Benefit Cards */}
      <div className="tdc-promo-benefits-grid" aria-label="Complimentary PPF Benefits">
        <div className="tdc-promo-benefit-box">
          <div className="tdc-promo-benefit-top">
            <span className="tdc-promo-benefit-name">INTERIOR PPF</span>
            <span className="tdc-promo-benefit-free">FREE</span>
          </div>
          <span className="tdc-promo-benefit-val">Market Value: ₹15,000</span>
        </div>

        <div className="tdc-promo-benefit-plus" aria-hidden="true">+</div>

        <div className="tdc-promo-benefit-box">
          <div className="tdc-promo-benefit-top">
            <span className="tdc-promo-benefit-name">GLASS COATING</span>
            <span className="tdc-promo-benefit-free">FREE</span>
          </div>
          <span className="tdc-promo-benefit-val">Market Value: ₹5,000 – ₹6,000</span>
        </div>
      </div>
    </div>
  );
};

export default React.memo(OfferBenefits);
