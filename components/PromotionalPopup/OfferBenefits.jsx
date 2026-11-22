import React from 'react';

/**
 * SECTION C: FREE BENEFITS & SECTION D: MAIN AUTOMOTIVE VISUAL
 * Two side-by-side luxury benefit cards (Interior PPF FREE + Glass Coating FREE)
 * joined by a metallic '+' badge, paired with the cinematic black performance
 * sedan studio showcase and the ₹20,000+ FREE protection callout banner.
 */
const OfferBenefits = ({
  interiorImage = '/assets/img/promo/interior-ppf.jpg',
  interiorFallback = '/assets/img/studio/interior-clean.png',
  glassImage = '/assets/img/promo/glass-coating.jpg',
  glassFallback = '/assets/img/studio/ceramic-coating.png',
  heroCarImage = '/assets/img/promo/black-sedan-studio.jpg',
  heroCarFallback = '/assets/img/studio/studio-showcase.png'
}) => {
  const handleImageError = (fallbackSrc) => (e) => {
    if (e.currentTarget.src && !e.currentTarget.src.endsWith(fallbackSrc)) {
      e.currentTarget.src = fallbackSrc;
    }
  };

  return (
    <div className="tdc-promo-visual-stage">
      {/* Left / Top Column: Section C — Dual Complimentary Benefit Cards */}
      <section className="tdc-promo-benefits-section" aria-label="Complimentary PPF Package Benefits">
        <div className="tdc-promo-section-label">
          <span className="tdc-promo-label-line" aria-hidden="true" />
          <span>COMPLIMENTARY UPGRADES INCLUDED</span>
          <span className="tdc-promo-label-line" aria-hidden="true" />
        </div>

        <div className="tdc-promo-cards-row">
          {/* CARD 1: INTERIOR PPF */}
          <article className="tdc-promo-benefit-card">
            <div className="tdc-promo-card-media">
              <img
                src={interiorImage}
                alt="Transparent Interior PPF protective film applied to a luxury car dashboard console"
                loading="lazy"
                decoding="async"
                width="360"
                height="210"
                onError={handleImageError(interiorFallback)}
              />
              <div className="tdc-promo-card-media-overlay" />
              <span className="tdc-promo-card-tag">CABIN ARMOR</span>
              <span className="tdc-promo-free-pill" aria-label="Free Benefit">
                FREE
              </span>
            </div>
            <div className="tdc-promo-card-body">
              <div className="tdc-promo-card-header">
                <h3 className="tdc-promo-card-title">INTERIOR PPF</h3>
                <span className="tdc-promo-card-free-text">FREE</span>
              </div>
              <p className="tdc-promo-card-desc">
                Optical-grade self-healing film guarding piano-black consoles, touchscreens &amp; trim.
              </p>
              <div className="tdc-promo-card-value">
                <span className="tdc-promo-value-label">Market Value:</span>
                <span className="tdc-promo-value-price">₹15,000</span>
              </div>
            </div>
          </article>

          {/* Subtle Plus (+) Connector Symbol */}
          <div className="tdc-promo-plus-connector" aria-hidden="true">
            <div className="tdc-promo-plus-circle">
              <span>+</span>
            </div>
          </div>

          {/* CARD 2: GLASS COATING */}
          <article className="tdc-promo-benefit-card">
            <div className="tdc-promo-card-media">
              <img
                src={glassImage}
                alt="Hydrophobic water droplets beading on a professionally coated luxury car windshield"
                loading="lazy"
                decoding="async"
                width="360"
                height="210"
                onError={handleImageError(glassFallback)}
              />
              <div className="tdc-promo-card-media-overlay" />
              <span className="tdc-promo-card-tag">HYDRO-SHIELD</span>
              <span className="tdc-promo-free-pill" aria-label="Free Benefit">
                FREE
              </span>
            </div>
            <div className="tdc-promo-card-body">
              <div className="tdc-promo-card-header">
                <h3 className="tdc-promo-card-title">GLASS COATING</h3>
                <span className="tdc-promo-card-free-text">FREE</span>
              </div>
              <p className="tdc-promo-card-desc">
                Nano-fluoropolymer windshield &amp; glass barrier for extreme monsoon water repellency.
              </p>
              <div className="tdc-promo-card-value">
                <span className="tdc-promo-value-label">Market Value:</span>
                <span className="tdc-promo-value-price">₹5,000 – ₹6,000</span>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Right / Bottom Column: Section D — Main Automotive Studio Visual */}
      <section className="tdc-promo-showcase-section" aria-label="Total Protection Value Highlight">
        <div className="tdc-promo-showcase-frame">
          <img
            src={heroCarImage}
            alt="Glossy black luxury performance sedan inside The Drive Clinic detailing studio with red accent lighting"
            className="tdc-promo-showcase-img"
            loading="eager"
            decoding="async"
            width="520"
            height="340"
            onError={handleImageError(heroCarFallback)}
          />
          <div className="tdc-promo-showcase-reflection" aria-hidden="true" />
          <div className="tdc-promo-showcase-redglow" aria-hidden="true" />

          <div className="tdc-promo-showcase-topbadge">
            <span className="tdc-promo-topbadge-dot" aria-hidden="true" />
            <span>10-YEAR SELF-HEALING TPU ARMOR</span>
          </div>

          {/* Promotional Red Graphic Banner inside Main Automotive Visual */}
          <div className="tdc-promo-worth-banner">
            <div className="tdc-promo-worth-accent" aria-hidden="true" />
            <p className="tdc-promo-worth-text">
              A Premium Protection Worth{' '}
              <strong className="tdc-promo-worth-amount">₹20,000+</strong>{' '}
              <span className="tdc-promo-worth-free">Absolutely FREE!</span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default React.memo(OfferBenefits);
