<?php
declare(strict_types=1);

// THE DRIVE CLINIC — Clean & Simple Promotional Popup Partial (First 5 Cars Only PPF Offer)
$whatsappMsg = rawurlencode('Hi The Drive Clinic, I am interested in your First 5 Cars Only PPF offer. I would like to know more about the package and booking process.');
$whatsappUrl = "https://wa.me/917006134729?text={$whatsappMsg}";
?>
<div class="tdc-promo-overlay" id="tdcPromoOverlay" role="presentation" aria-hidden="true">
  <div
    class="tdc-promo-modal"
    id="tdcPromoModal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="tdc-promo-modal-title"
    aria-describedby="tdc-promo-modal-desc"
  >
    <!-- Header -->
    <header class="tdc-promo-header">
      <div class="tdc-promo-topbar">
        <div class="tdc-promo-brand">
          <span class="tdc-promo-brand-dot" aria-hidden="true"></span>
          <span class="tdc-promo-brand-title">THE DRIVE CLINIC</span>
          <span class="tdc-promo-brand-sep" aria-hidden="true">•</span>
          <span class="tdc-promo-brand-sub">DETAILING STUDIO &amp; CAR WASH</span>
        </div>

        <button
          type="button"
          class="tdc-promo-close-btn"
          id="tdcPromoCloseBtn"
          aria-label="Close promotional offer"
          title="Close (Esc)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </header>

    <!-- Hero Visual & Offer Headline -->
    <div class="tdc-promo-body">
      <div class="tdc-promo-hero">
        <img
          src="/assets/img/promo/black-sedan-studio.jpg"
          alt="Glossy black luxury sedan inside The Drive Clinic detailing studio"
          class="tdc-promo-hero-img"
          loading="lazy"
          decoding="async"
          width="600"
          height="260"
          onerror="this.onerror=null;this.src='/assets/img/studio/studio-showcase.png';"
        />
        <div class="tdc-promo-hero-gradient" aria-hidden="true"></div>

        <div class="tdc-promo-hero-content">
          <span class="tdc-promo-pill-badge">FIRST 5 CARS ONLY</span>
          <h2 id="tdc-promo-modal-title" class="tdc-promo-title">
            FREE PROTECTION WORTH <span class="tdc-promo-text-red">₹20,000+</span>
          </h2>
          <p id="tdc-promo-modal-desc" class="tdc-promo-subtitle">
            Get Full Car PPF &amp; enjoy two complimentary studio upgrades:
          </p>
        </div>
      </div>

      <!-- Two Clean Side-by-Side Benefit Boxes -->
      <div class="tdc-promo-benefits-grid" aria-label="Complimentary PPF Benefits">
        <div class="tdc-promo-benefit-box">
          <div class="tdc-promo-benefit-top">
            <span class="tdc-promo-benefit-name">INTERIOR PPF</span>
            <span class="tdc-promo-benefit-free">FREE</span>
          </div>
          <span class="tdc-promo-benefit-val">Market Value: ₹15,000</span>
        </div>

        <div class="tdc-promo-benefit-plus" aria-hidden="true">+</div>

        <div class="tdc-promo-benefit-box">
          <div class="tdc-promo-benefit-top">
            <span class="tdc-promo-benefit-name">GLASS COATING</span>
            <span class="tdc-promo-benefit-free">FREE</span>
          </div>
          <span class="tdc-promo-benefit-val">Market Value: ₹5,000 – ₹6,000</span>
        </div>
      </div>
    </div>

    <!-- 4-Feature Compact Strip -->
    <div class="tdc-promo-features" aria-label="Key PPF Features">
      <span class="tdc-promo-feature-chip"><span class="tdc-promo-chip-dot"></span>Long Lasting Protection</span>
      <span class="tdc-promo-feature-chip"><span class="tdc-promo-chip-dot"></span>Enhanced Gloss &amp; Shine</span>
      <span class="tdc-promo-feature-chip"><span class="tdc-promo-chip-dot"></span>Hydrophobic Surface</span>
      <span class="tdc-promo-feature-chip"><span class="tdc-promo-chip-dot"></span>UV &amp; Scratch Resistant</span>
    </div>

    <!-- Booking CTA & Contact Row -->
    <footer class="tdc-promo-footer">
      <a
        href="<?= htmlspecialchars($whatsappUrl) ?>"
        target="_blank"
        rel="noopener noreferrer"
        class="tdc-promo-cta-btn"
        id="tdcPromoBookBtn"
        aria-label="Book Now on WhatsApp for the First 5 Cars Only PPF Offer"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
        </svg>
        <span>BOOK NOW</span>
        <span class="tdc-promo-cta-arrow" aria-hidden="true">→</span>
      </a>

      <div class="tdc-promo-contact-row">
        <a href="tel:+917006134729" class="tdc-promo-tel">70061 34729</a>
        <span class="tdc-promo-sep" aria-hidden="true">•</span>
        <a href="tel:+917006813922" class="tdc-promo-tel">70068 13922</a>
        <span class="tdc-promo-sep" aria-hidden="true">•</span>
        <span class="tdc-promo-loc">Nanak Nagar, Jammu</span>
      </div>

      <p class="tdc-promo-fineprint">
        *Valid for the first 5 full-car PPF bookings only. Cannot be combined with other offers.
      </p>
    </footer>
  </div>
</div>
