/**
 * THE DRIVE CLINIC — Promotional Popup Controller (ES Module Bridge)
 * Mounts and manages the "First 5 Cars Only" PPF Promotional Campaign Modal
 * on the live website homepage with 3-second entrance delay, sessionStorage
 * persistence, keyboard accessibility (Esc + Tab focus trap), and scroll locking.
 */

const SESSION_STORAGE_KEY = 'tdc_ppf_first5_promo_dismissed_v1';
const POPUP_DELAY_MS = 3000;

const WHATSAPP_NUMBER = '917006134729';
const WHATSAPP_MESSAGE =
  'Hi The Drive Clinic, I am interested in your First 5 Cars Only PPF offer. I would like to know more about the package and booking process.';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

function buildPromotionalPopupMarkup() {
  return `
    <div class="tdc-promo-overlay" id="tdcPromoOverlay" role="presentation" aria-hidden="true">
      <div
        class="tdc-promo-modal"
        id="tdcPromoModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tdc-promo-modal-title"
        aria-describedby="tdc-promo-modal-desc"
      >
        <div class="tdc-promo-ambient-glow" aria-hidden="true"></div>
        <div class="tdc-promo-topline-laser" aria-hidden="true"></div>

        <div class="tdc-promo-scroll-container">
          <!-- SECTION A & B: HEADER + MAIN OFFER BANNER -->
          <header class="tdc-promo-header-wrap">
            <div class="tdc-promo-brandbar">
              <div class="tdc-promo-brand-left">
                <div class="tdc-promo-crest" aria-hidden="true">
                  <span class="tdc-promo-crest-monogram">TDC</span>
                </div>
                <div class="tdc-promo-brand-copy">
                  <div class="tdc-promo-brand-title-row">
                    <span class="tdc-promo-brand-name">THE DRIVE CLINIC</span>
                    <span class="tdc-promo-brand-badge">JAMMU STUDIO</span>
                  </div>
                  <p class="tdc-promo-brand-sub">DETAILING STUDIO &amp; CAR WASH</p>
                </div>
              </div>

              <div class="tdc-promo-brand-right">
                <p class="tdc-promo-tagline">&ldquo;Where Car Gets Their Shine Back&rdquo;</p>
                <button
                  type="button"
                  class="tdc-promo-close-btn"
                  id="tdcPromoCloseBtn"
                  aria-label="Close promotional offer popup"
                  title="Close (Esc)"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </div>
            </div>

            <div class="tdc-promo-offer-banner">
              <div class="tdc-promo-banner-stripes" aria-hidden="true">
                <span></span><span></span><span></span>
              </div>
              <div class="tdc-promo-offer-grid">
                <div class="tdc-promo-offer-number-wrap" aria-hidden="true">
                  <span class="tdc-promo-offer-number-glow">5</span>
                  <span class="tdc-promo-offer-number">5</span>
                </div>

                <div class="tdc-promo-offer-copy">
                  <div class="tdc-promo-offer-kicker">
                    <span class="tdc-promo-live-dot" aria-hidden="true"></span>
                    <span>EXCLUSIVE LAUNCH ALLOCATION • LIMITED TO 5 VEHICLES</span>
                  </div>
                  <h2 id="tdc-promo-modal-title" class="tdc-promo-offer-headline">
                    FIRST <span class="tdc-promo-headline-num">5</span> CARS ONLY
                  </h2>
                  <p id="tdc-promo-modal-desc" class="tdc-promo-offer-subheadline">
                    Get Premium PPF for Your Car &amp; Enjoy Exclusive Complimentary Benefits.
                  </p>
                </div>

                <div class="tdc-promo-offer-stamp" aria-label="Limited to 5 Bookings">
                  <span class="tdc-promo-stamp-top">LIMITED</span>
                  <span class="tdc-promo-stamp-mid">05 SLOTS</span>
                  <span class="tdc-promo-stamp-bot">FULL CAR PPF</span>
                </div>
              </div>
            </div>
          </header>

          <!-- SECTION C & D: FREE BENEFIT CARDS + MAIN AUTOMOTIVE VISUAL -->
          <div class="tdc-promo-visual-stage">
            <section class="tdc-promo-benefits-section" aria-label="Complimentary PPF Package Benefits">
              <div class="tdc-promo-section-label">
                <span class="tdc-promo-label-line" aria-hidden="true"></span>
                <span>COMPLIMENTARY UPGRADES INCLUDED</span>
                <span class="tdc-promo-label-line" aria-hidden="true"></span>
              </div>

              <div class="tdc-promo-cards-row">
                <!-- CARD 1: INTERIOR PPF -->
                <article class="tdc-promo-benefit-card">
                  <div class="tdc-promo-card-media">
                    <img
                      src="/assets/img/promo/interior-ppf.jpg"
                      alt="Transparent Interior PPF protective film applied to a luxury car dashboard console"
                      loading="lazy"
                      decoding="async"
                      width="360"
                      height="210"
                      onerror="this.onerror=null;this.src='/assets/img/studio/interior-clean.png';"
                    />
                    <div class="tdc-promo-card-media-overlay"></div>
                    <span class="tdc-promo-card-tag">CABIN ARMOR</span>
                    <span class="tdc-promo-free-pill">FREE</span>
                  </div>
                  <div class="tdc-promo-card-body">
                    <div class="tdc-promo-card-header">
                      <h3 class="tdc-promo-card-title">INTERIOR PPF</h3>
                      <span class="tdc-promo-card-free-text">FREE</span>
                    </div>
                    <p class="tdc-promo-card-desc">
                      Optical-grade self-healing film guarding piano-black consoles, touchscreens &amp; trim.
                    </p>
                    <div class="tdc-promo-card-value">
                      <span class="tdc-promo-value-label">Market Value:</span>
                      <span class="tdc-promo-value-price">₹15,000</span>
                    </div>
                  </div>
                </article>

                <!-- PLUS (+) CONNECTOR -->
                <div class="tdc-promo-plus-connector" aria-hidden="true">
                  <div class="tdc-promo-plus-circle"><span>+</span></div>
                </div>

                <!-- CARD 2: GLASS COATING -->
                <article class="tdc-promo-benefit-card">
                  <div class="tdc-promo-card-media">
                    <img
                      src="/assets/img/promo/glass-coating.jpg"
                      alt="Hydrophobic water droplets beading on a professionally coated luxury car windshield"
                      loading="lazy"
                      decoding="async"
                      width="360"
                      height="210"
                      onerror="this.onerror=null;this.src='/assets/img/studio/ceramic-coating.png';"
                    />
                    <div class="tdc-promo-card-media-overlay"></div>
                    <span class="tdc-promo-card-tag">HYDRO-SHIELD</span>
                    <span class="tdc-promo-free-pill">FREE</span>
                  </div>
                  <div class="tdc-promo-card-body">
                    <div class="tdc-promo-card-header">
                      <h3 class="tdc-promo-card-title">GLASS COATING</h3>
                      <span class="tdc-promo-card-free-text">FREE</span>
                    </div>
                    <p class="tdc-promo-card-desc">
                      Nano-fluoropolymer windshield &amp; glass barrier for extreme monsoon water repellency.
                    </p>
                    <div class="tdc-promo-card-value">
                      <span class="tdc-promo-value-label">Market Value:</span>
                      <span class="tdc-promo-value-price">₹5,000 – ₹6,000</span>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SECTION D: MAIN AUTOMOTIVE VISUAL -->
            <section class="tdc-promo-showcase-section" aria-label="Total Protection Value Highlight">
              <div class="tdc-promo-showcase-frame">
                <img
                  src="/assets/img/promo/black-sedan-studio.jpg"
                  alt="Glossy black luxury performance sedan inside The Drive Clinic detailing studio with red accent lighting"
                  class="tdc-promo-showcase-img"
                  loading="lazy"
                  decoding="async"
                  width="520"
                  height="340"
                  onerror="this.onerror=null;this.src='/assets/img/studio/studio-showcase.png';"
                />
                <div class="tdc-promo-showcase-reflection" aria-hidden="true"></div>
                <div class="tdc-promo-showcase-redglow" aria-hidden="true"></div>

                <div class="tdc-promo-showcase-topbadge">
                  <span class="tdc-promo-topbadge-dot" aria-hidden="true"></span>
                  <span>10-YEAR SELF-HEALING TPU ARMOR</span>
                </div>

                <div class="tdc-promo-worth-banner">
                  <p class="tdc-promo-worth-text">
                    A Premium Protection Worth
                    <strong class="tdc-promo-worth-amount">₹20,000+</strong>
                    <span class="tdc-promo-worth-free">Absolutely FREE!</span>
                  </p>
                </div>
              </div>
            </section>
          </div>

          <!-- SECTION E & F: 4-BENEFIT STRIP + COMPACT TERMS & CONDITIONS -->
          <div class="tdc-promo-mid-stack">
            <section class="tdc-promo-feature-strip" aria-label="Key Protection Features">
              <div class="tdc-promo-feature-item">
                <span class="tdc-promo-feature-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                    <path d="m9 12 2 2 4-4"></path>
                  </svg>
                </span>
                <span class="tdc-promo-feature-text">Long Lasting Protection</span>
              </div>

              <div class="tdc-promo-feature-item">
                <span class="tdc-promo-feature-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="12 2 14.8 8.5 22 9.3 16.5 14 18.2 21 12 17.3 5.8 21 7.5 14 2 9.3 9.2 8.5 12 2"></polygon>
                  </svg>
                </span>
                <span class="tdc-promo-feature-text">Enhanced Gloss &amp; Shine</span>
              </div>

              <div class="tdc-promo-feature-item">
                <span class="tdc-promo-feature-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path>
                  </svg>
                </span>
                <span class="tdc-promo-feature-text">Hydrophobic Surface</span>
              </div>

              <div class="tdc-promo-feature-item">
                <span class="tdc-promo-feature-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="4"></circle>
                    <path d="M12 2v2"></path><path d="M12 20v2"></path>
                    <path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path>
                    <path d="M2 12h2"></path><path d="M20 12h2"></path>
                    <path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>
                  </svg>
                </span>
                <span class="tdc-promo-feature-text">UV &amp; Scratch Resistant</span>
              </div>
            </section>

            <section class="tdc-promo-terms-box" aria-label="Offer Terms and Conditions">
              <span class="tdc-promo-terms-title">Terms &amp; Conditions:</span>
              <ul class="tdc-promo-terms-list">
                <li class="tdc-promo-terms-item">Offer valid only for the first 5 PPF bookings.</li>
                <li class="tdc-promo-terms-item">Applicable on full car PPF packages only.</li>
                <li class="tdc-promo-terms-item">Cannot be combined with any other offer.</li>
                <li class="tdc-promo-terms-item">Management reserves the right to modify or withdraw the offer anytime.</li>
              </ul>
            </section>
          </div>

          <!-- SECTION G: BOOKING CTA AND CONTACT INFORMATION -->
          <footer class="tdc-promo-cta-footer">
            <div class="tdc-promo-cta-main">
              <a
                href="${WHATSAPP_URL}"
                target="_blank"
                rel="noopener noreferrer"
                class="tdc-promo-book-btn"
                id="tdcPromoBookBtn"
                aria-label="Book Now on WhatsApp for the First 5 Cars Only PPF Offer"
              >
                <span class="tdc-promo-book-icon" aria-hidden="true">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                  </svg>
                </span>
                <span class="tdc-promo-book-label">BOOK NOW</span>
                <span class="tdc-promo-book-arrow" aria-hidden="true">→</span>
              </a>

              <div class="tdc-promo-contact-group">
                <span class="tdc-promo-contact-eyebrow">DIRECT STUDIO HOTLINE</span>
                <div class="tdc-promo-phone-links">
                  <a href="tel:+917006134729" class="tdc-promo-phone-link">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span>70061 34729</span>
                  </a>
                  <span class="tdc-promo-phone-divider" aria-hidden="true">|</span>
                  <a href="tel:+917006813922" class="tdc-promo-phone-link">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span>70068 13922</span>
                  </a>
                </div>
              </div>
            </div>

            <div class="tdc-promo-meta-bar">
              <div class="tdc-promo-meta-links">
                <a href="https://www.thedriveclinic.com" target="_blank" rel="noopener noreferrer" class="tdc-promo-website-link">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                  </svg>
                  <span>www.thedriveclinic.com</span>
                </a>
                <span class="tdc-promo-meta-sep" aria-hidden="true">•</span>
                <span class="tdc-promo-location">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                    <circle cx="12" cy="10" r="3"></circle>
                  </svg>
                  <span>Jammu</span>
                </span>
              </div>
              <p class="tdc-promo-footer-tagline">&ldquo;Drive Better. Shine Longer.&rdquo;</p>
            </div>
          </footer>
        </div>
      </div>
    </div>
  `;
}

export function initPromotionalPopup() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const pathname = window.location.pathname || '/';
  const isHomepage =
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/index.php';

  if (!isHomepage) return;

  const hasSeen = () => {
    try {
      return window.sessionStorage.getItem(SESSION_STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  };

  const markSeen = () => {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, '1');
    } catch (e) {
      // Ignore restricted storage errors
    }
  };

  if (hasSeen()) return;

  let overlay = document.getElementById('tdcPromoOverlay');
  if (!overlay) {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = buildPromotionalPopupMarkup().trim();
    overlay = wrapper.firstElementChild;
    if (overlay) {
      document.body.appendChild(overlay);
    }
  }

  if (!overlay) return;

  const modal = overlay.querySelector('#tdcPromoModal');
  const closeBtn = overlay.querySelector('#tdcPromoCloseBtn');
  const bookBtn = overlay.querySelector('#tdcPromoBookBtn');
  let previousActiveElement = null;
  let isOpen = false;
  let originalOverflow = '';
  let originalPaddingRight = '';

  const lockScroll = () => {
    originalOverflow = document.body.style.overflow;
    originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.classList.add('tdc-promo-modal-open');
  };

  const unlockScroll = () => {
    document.body.style.overflow = originalOverflow;
    document.body.style.paddingRight = originalPaddingRight;
    document.documentElement.classList.remove('tdc-promo-modal-open');
  };

  const closePopup = () => {
    if (!isOpen) return;
    isOpen = false;
    markSeen();
    overlay.classList.remove('is-visible');
    if (modal) modal.classList.remove('is-visible');
    overlay.setAttribute('aria-hidden', 'true');
    unlockScroll();
    window.removeEventListener('keydown', handleKeyDown);

    window.setTimeout(() => {
      if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
        try {
          previousActiveElement.focus({ preventScroll: true });
        } catch (e) {
          // Ignore focus restore error
        }
      }
    }, 320);
  };

  const handleKeyDown = (event) => {
    if (!isOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closePopup();
      return;
    }

    if (event.key === 'Tab' && modal) {
      const focusable = modal.querySelectorAll(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const openPopup = () => {
    if (isOpen || hasSeen()) return;
    isOpen = true;
    previousActiveElement = document.activeElement;
    markSeen();
    lockScroll();
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.add('is-visible');
    if (modal) modal.classList.add('is-visible');
    window.addEventListener('keydown', handleKeyDown);

    window.setTimeout(() => {
      if (closeBtn) {
        closeBtn.focus({ preventScroll: true });
      }
    }, 80);
  };

  if (closeBtn) {
    closeBtn.addEventListener('click', closePopup);
  }

  if (bookBtn) {
    bookBtn.addEventListener('click', () => {
      markSeen();
    });
  }

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      closePopup();
    }
  });

  window.setTimeout(openPopup, POPUP_DELAY_MS);
}
