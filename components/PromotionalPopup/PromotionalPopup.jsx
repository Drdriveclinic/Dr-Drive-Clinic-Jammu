import React, { useState, useEffect, useRef, useCallback } from 'react';
import OfferHeader from './OfferHeader';
import OfferBenefits from './OfferBenefits';
import OfferFeatures from './OfferFeatures';
import OfferCTA from './OfferCTA';
import './PromotionalPopup.css';

const SESSION_STORAGE_KEY = 'tdc_ppf_first5_promo_v2';
const DEFAULT_DELAY_MS = 3000;

/**
 * THE DRIVE CLINIC — Clean & Simple Promotional Popup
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
    } catch (e) {}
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
        } catch (e) {}
      }
      if (typeof onCloseCallback === 'function') {
        onCloseCallback();
      }
    }, 280);

    return () => clearTimeout(exitTimer);
  }, [markSessionSeen, onCloseCallback]);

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

  useEffect(() => {
    if (!isRendered) return undefined;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.classList.add('tdc-promo-modal-open');

    const focusTimer = window.setTimeout(() => {
      if (closeButtonRef.current) {
        closeButtonRef.current.focus({ preventScroll: true });
      }
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = originalOverflow;
      document.documentElement.classList.remove('tdc-promo-modal-open');
    };
  }, [isRendered]);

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
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
        <OfferHeader onClose={handleClose} closeButtonRef={closeButtonRef} />
        <OfferBenefits />
        <OfferFeatures />
        <OfferCTA onBookClick={markSessionSeen} />
      </div>
    </div>
  );
};

export default PromotionalPopup;
