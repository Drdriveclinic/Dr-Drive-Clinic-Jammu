import React, { useState, useEffect, useRef, useCallback } from 'react';
import OfferHeader from './OfferHeader';
import OfferBenefits from './OfferBenefits';
import OfferFeatures from './OfferFeatures';
import OfferCTA from './OfferCTA';
import './PromotionalPopup.css';

const SESSION_STORAGE_KEY = 'tdc_ppf_first5_promo_dismissed_v1';
const DEFAULT_DELAY_MS = 3000;

/**
 * THE DRIVE CLINIC — Premium Automotive Promotional Popup
 *
 * Behaviour:
 * - Appears ~3 seconds after homepage loads.
 * - Shows only once per browser session using sessionStorage.
 * - Closes via Close (X) button, Escape key, or clicking outside the modal.
 * - Locks background scroll (and pauses Lenis smooth scroll if present) while open.
 * - Full WAI-ARIA dialog semantics, keyboard focus trap, and reduced-motion support.
 */
const PromotionalPopup = ({
  delayMs = DEFAULT_DELAY_MS,
  storageKey = SESSION_STORAGE_KEY,
  homepageOnly = true,
  forceOpen = false,
  onCloseCallback
}) => {
  const [isRendered, setIsRendered] = useState(Boolean(forceOpen));
  const [isVisible, setIsVisible] = useState(Boolean(forceOpen));
  const modalRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousActiveElementRef = useRef(null);

  const isHomepageRoute = useCallback(() => {
    if (!homepageOnly || typeof window === 'undefined') return true;
    const path = window.location.pathname || '/';
    return path === '/' || path === '/index.html' || path === '/index.php';
  }, [homepageOnly]);

  const markSessionSeen = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(storageKey, '1');
      }
    } catch (e) {
      // Ignore storage errors in restricted private browsing contexts
    }
  }, [storageKey]);

  const hasSeenInSession = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage.getItem(storageKey) === '1';
      }
    } catch (e) {
      return false;
    }
    return false;
  }, [storageKey]);

  const handleClose = useCallback(() => {
    markSessionSeen();
    setIsVisible(false);

    const exitTimer = setTimeout(() => {
      setIsRendered(false);
      if (
        previousActiveElementRef.current &&
        typeof previousActiveElementRef.current.focus === 'function'
      ) {
        try {
          previousActiveElementRef.current.focus({ preventScroll: true });
        } catch (e) {
          // Ignore focus errors if element was unmounted
        }
      }
      if (typeof onCloseCallback === 'function') {
        onCloseCallback();
      }
    }, 320);

    return () => clearTimeout(exitTimer);
  }, [markSessionSeen, onCloseCallback]);

  // Trigger popup ~3 seconds after homepage loads (once per session)
  useEffect(() => {
    if (forceOpen) {
      setIsRendered(true);
      const frame = requestAnimationFrame(() => setIsVisible(true));
      return () => cancelAnimationFrame(frame);
    }

    if (!isHomepageRoute() || hasSeenInSession()) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      if (hasSeenInSession()) return;
      previousActiveElementRef.current = document.activeElement;
      markSessionSeen();
      setIsRendered(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [delayMs, forceOpen, hasSeenInSession, isHomepageRoute, markSessionSeen]);

  // Lock background scroll and manage initial focus when open
  useEffect(() => {
    if (!isRendered) return undefined;

    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.classList.add('tdc-promo-modal-open');

    // Focus close button for immediate keyboard accessibility
    const focusTimer = window.setTimeout(() => {
      if (closeButtonRef.current) {
        closeButtonRef.current.focus({ preventScroll: true });
      }
    }, 80);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      document.documentElement.classList.remove('tdc-promo-modal-open');
    };
  }, [isRendered]);

  // Escape key & Tab focus trap handler
  useEffect(() => {
    if (!isRendered) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (event.shiftKey && document.activeElement === firstElement) {
          event.preventDefault();
          lastElement.focus();
        } else if (!event.shiftKey && document.activeElement === lastElement) {
          event.preventDefault();
          firstElement.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRendered, handleClose]);

  const handleBackdropClick = useCallback(
    (event) => {
      if (event.target === event.currentTarget) {
        handleClose();
      }
    },
    [handleClose]
  );

  if (!isRendered) return null;

  return (
    <div
      className={`tdc-promo-overlay ${isVisible ? 'is-visible' : ''}`}
      onClick={handleBackdropClick}
      role="presentation"
    >
      <div
        ref={modalRef}
        className={`tdc-promo-modal ${isVisible ? 'is-visible' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tdc-promo-modal-title"
        aria-describedby="tdc-promo-modal-desc"
      >
        {/* Subtle Red Neon Edge Lighting & Carbon Texture Accents */}
        <div className="tdc-promo-ambient-glow" aria-hidden="true" />
        <div className="tdc-promo-topline-laser" aria-hidden="true" />

        <div className="tdc-promo-scroll-container">
          {/* SECTION A & B: Header + "FIRST 5 CARS ONLY" Main Offer Banner */}
          <OfferHeader
            onClose={handleClose}
            closeButtonRef={closeButtonRef}
          />

          {/* SECTION C & D: Free Benefit Cards + Black Luxury Sedan Showcase */}
          <OfferBenefits />

          {/* SECTION E & F: 4-Benefit Strip + Compact Terms & Conditions */}
          <OfferFeatures />

          {/* SECTION G: WhatsApp BOOK NOW CTA + Clickable Hotlines & Meta */}
          <OfferCTA onBookClick={markSessionSeen} />
        </div>
      </div>
    </div>
  );
};

export default PromotionalPopup;
