import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export const ImageLightbox: React.FC = () => {
  const { lightboxState, closeLightbox, updateLightboxImages } = useApp();
  const [zoom, setZoom] = useState(1);
  const [isInteracting, setIsInteracting] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const zoomRef = useRef(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const pinchStartDistRef = useRef(0);
  const pinchStartZoomRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closingViaPopstateRef = useRef(false);

  const images = lightboxState?.images ?? [];
  const rawIndex = lightboxState?.index ?? 0;
  const safeIdx =
    images.length > 0
      ? ((rawIndex % images.length) + images.length) % images.length
      : 0;

  const clampPan = useCallback((x: number, y: number, currentZoom: number) => {
    if (currentZoom <= 1.01) return { x: 0, y: 0 };
    const stage = stageRef.current;
    const maxOffsetX = stage ? (stage.clientWidth * (currentZoom - 1)) / 2 : 240;
    const maxOffsetY = stage ? (stage.clientHeight * (currentZoom - 1)) / 2 : 240;
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, x)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, y)),
    };
  }, []);

  const applyTransformNow = useCallback(
    (nextZoom: number, nextX: number, nextY: number) => {
      const clamped = clampPan(nextX, nextY, nextZoom);
      panRef.current = clamped;
      zoomRef.current = nextZoom;

      const imgEl = imgRef.current;
      if (!imgEl) return;

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (!imgRef.current) return;
        if (nextZoom <= 1.005 && clamped.x === 0 && clamped.y === 0) {
          imgRef.current.style.transform = 'none';
        } else {
          imgRef.current.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0) scale(${nextZoom})`;
        }
      });
    },
    [clampPan]
  );

  const resetZoomAndPan = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    if (imgRef.current) {
      imgRef.current.style.transform = 'none';
    }
  }, []);

  const handleClose = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    resetZoomAndPan();
    closeLightbox();
  }, [closeLightbox, resetZoomAndPan]);

  // Reset zoom/pan cleanly when switching images or opening
  useEffect(() => {
    resetZoomAndPan();
  }, [lightboxState?.index, lightboxState?.images.length, resetZoomAndPan]);

  // Support Android/Browser Back button to close lightbox instead of navigating away
  useEffect(() => {
    if (!lightboxState) {
      if (pushedHistoryRef.current && !closingViaPopstateRef.current) {
        pushedHistoryRef.current = false;
        try {
          if (window.history.state && window.history.state.aeLightbox) {
            window.history.back();
          }
        } catch {
          // ignore
        }
      }
      closingViaPopstateRef.current = false;
      return;
    }

    try {
      window.history.pushState(
        { ...(window.history.state || {}), aeLightbox: true },
        ''
      );
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    const onPopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        closingViaPopstateRef.current = true;
        handleClose();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [Boolean(lightboxState), handleClose]);

  const step = useCallback(
    (direction: number) => {
      if (images.length < 2) return;
      const next = (safeIdx + direction + images.length) % images.length;
      resetZoomAndPan();
      updateLightboxImages(images, next);
    },
    [images, resetZoomAndPan, safeIdx, updateLightboxImages]
  );

  const changeZoom = useCallback(
    (delta: number) => {
      const next = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round((zoomRef.current + delta) * 100) / 100)
      );
      setZoom(next);
      applyTransformNow(
        next,
        next <= 1.01 ? 0 : panRef.current.x,
        next <= 1.01 ? 0 : panRef.current.y
      );
    },
    [applyTransformNow]
  );

  useEffect(() => {
    if (!lightboxState) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
      else if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowRight') step(1);
      else if (event.key === '+' || event.key === '=') changeZoom(0.25);
      else if (event.key === '-' || event.key === '_') changeZoom(-0.25);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxState, handleClose, step, changeZoom]);

  // Smooth pinch & pan via native non-passive touchmove + rAF (no React re-render storm)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !lightboxState) return;

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length === 2 && pinchStartDistRef.current > 0) {
        const dx = event.touches[0].clientX - event.touches[1].clientX;
        const dy = event.touches[0].clientY - event.touches[1].clientY;
        const distance = Math.hypot(dx, dy);
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(
            MAX_ZOOM,
            (pinchStartZoomRef.current * distance) / pinchStartDistRef.current
          )
        );
        applyTransformNow(nextZoom, panRef.current.x, panRef.current.y);
        event.preventDefault();
      } else if (
        event.touches.length === 1 &&
        isPanningRef.current &&
        zoomRef.current > 1.02
      ) {
        const dx = event.touches[0].clientX - touchStartRef.current.x;
        const dy = event.touches[0].clientY - touchStartRef.current.y;
        applyTransformNow(
          zoomRef.current,
          panStartRef.current.x + dx,
          panStartRef.current.y + dy
        );
        event.preventDefault();
      }
    };

    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', handleTouchMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [lightboxState, applyTransformNow]);

  if (!lightboxState || images.length === 0) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
      panStartRef.current = { ...panRef.current };
      isPanningRef.current = zoomRef.current > 1.02;
      if (isPanningRef.current) setIsInteracting(true);
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoomRef.current;
      isPanningRef.current = false;
      setIsInteracting(true);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    setIsInteracting(false);
    isPanningRef.current = false;

    if (pinchStartDistRef.current > 0) {
      pinchStartDistRef.current = 0;
      const committed = Math.round(zoomRef.current * 100) / 100;
      setZoom(committed);
      if (committed <= 1.01) {
        resetZoomAndPan();
      }
      return;
    }

    if (!e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    if (
      Math.abs(dx) > 55 &&
      Math.abs(dx) > Math.abs(dy) &&
      zoomRef.current <= 1.05
    ) {
      step(dx < 0 ? 1 : -1);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      changeZoom(e.deltaY < 0 ? 0.2 : -0.2);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && zoomRef.current <= 1.02) {
      handleClose();
    }
  };

  return (
    <div
      id="site-image-viewer"
      className="fixed inset-0 z-[70] bg-zinc-950 flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Site photo viewer"
    >
      <div className="relative z-30 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] bg-zinc-950 border-b border-white/10">
        <div className="text-sm font-semibold text-white flex items-center gap-2 min-w-0">
          <i className="fa-solid fa-images text-[var(--ae-coral)] ae-icon-polished" />
          <span id="site-image-viewer-counter" className="truncate">
            Photo {safeIdx + 1} of {images.length}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            className="image-viewer-control"
            onClick={(e) => {
              e.stopPropagation();
              changeZoom(-0.25);
            }}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <i className="fa-solid fa-minus ae-icon-polished" />
          </button>
          <button
            type="button"
            className="image-viewer-control"
            onClick={(e) => {
              e.stopPropagation();
              resetZoomAndPan();
            }}
            title="Reset zoom"
            aria-label="Reset zoom"
          >
            <i className="fa-solid fa-magnifying-glass ae-icon-polished" />
          </button>
          <button
            type="button"
            className="image-viewer-control"
            onClick={(e) => {
              e.stopPropagation();
              changeZoom(0.25);
            }}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <i className="fa-solid fa-plus ae-icon-polished" />
          </button>
          <button
            type="button"
            id="site-image-viewer-close"
            className="image-viewer-control image-viewer-close-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleClose();
            }}
            title="Close"
            aria-label="Close photo viewer"
          >
            <i className="fa-solid fa-xmark ae-icon-polished" />
          </button>
        </div>
      </div>

      <div
        id="site-image-viewer-stage"
        ref={stageRef}
        className="relative z-10 flex-1 min-h-0 flex items-center justify-center overflow-hidden p-3 sm:p-6"
        onClick={handleStageClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
        onDoubleClick={() => {
          if (zoomRef.current > 1.05) {
            resetZoomAndPan();
          } else {
            changeZoom(1);
          }
        }}
      >
        {images.length > 1 && (
          <button
            type="button"
            className="image-viewer-control absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            title="Previous photo"
            aria-label="Previous photo"
          >
            <i className="fa-solid fa-chevron-left ae-icon-polished" />
          </button>
        )}

        <img
          ref={imgRef}
          id="site-image-viewer-image"
          src={images[safeIdx]}
          alt={`Site progress photo ${safeIdx + 1}`}
          decoding="async"
          draggable={false}
          className="max-w-full max-h-full rounded-lg"
          style={{
            transition: isInteracting ? 'none' : 'transform 0.12s ease-out',
            transform:
              zoom <= 1.005 && panRef.current.x === 0 && panRef.current.y === 0
                ? 'none'
                : `translate3d(${panRef.current.x}px, ${panRef.current.y}px, 0) scale(${zoom})`,
          }}
        />

        {images.length > 1 && (
          <button
            type="button"
            className="image-viewer-control absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            title="Next photo"
            aria-label="Next photo"
          >
            <i className="fa-solid fa-chevron-right ae-icon-polished" />
          </button>
        )}

        <p className="absolute bottom-3 left-0 right-0 px-4 text-center text-xs text-zinc-400 pointer-events-none">
          {zoom > 1.05
            ? 'Drag to pan · Pinch or use +/− to zoom · Double-tap to reset'
            : 'Tap outside or X to close · Pinch or +/− to zoom · Double-tap to zoom'}
        </p>
      </div>
    </div>
  );
};
