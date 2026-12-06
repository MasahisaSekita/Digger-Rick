import { useEffect, useRef, useState } from 'react';
import { INTRO_SLIDES, drawIntroSlideFrame } from './introSlides';

interface IntroSlideshowProps {
  beat: number;
  isMobile?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
  onSkip: () => void;
}

const SLIDE_AUTO_SECONDS = 5.5;

export function IntroSlideshow({
  beat,
  isMobile = false,
  onPrev,
  onNext,
  onSelect,
  onSkip,
}: IntroSlideshowProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [autoPlay, setAutoPlay] = useState(true);
  const clampedBeat = Math.max(0, Math.min(INTRO_SLIDES.length - 1, beat));
  const slide = INTRO_SLIDES[clampedBeat];
  const isLast = clampedBeat >= INTRO_SLIDES.length - 1;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startMs = performance.now();

    const renderFrame = (nowMs: number) => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = 480;
      const cssH = 248;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawIntroSlideFrame(ctx, cssW, cssH, clampedBeat, (nowMs - startMs) / 1000);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [clampedBeat]);

  useEffect(() => {
    if (!autoPlay || isLast) return;
    const timer = window.setTimeout(() => {
      onNext();
    }, SLIDE_AUTO_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [autoPlay, clampedBeat, isLast, onNext]);

  return (
    <div className="overlay-backdrop">
      <div className="noir-card noir-slideshow-card">
        <div className="slideshow-top-row">
          <span className="title-badge">{slide.stamp}</span>
          <div className="slideshow-meta-controls">
            <span className="slideshow-counter">
              {clampedBeat + 1} / {INTRO_SLIDES.length}
            </span>
            <button
              type="button"
              className={`slideshow-auto-btn ${autoPlay ? 'active' : ''}`}
              onClick={() => setAutoPlay((prev) => !prev)}
              title="Toggle auto-advance"
            >
              {autoPlay ? 'Auto On' : 'Manual'}
            </button>
          </div>
        </div>

        <div className="slideshow-stage">
          <canvas ref={canvasRef} className="slideshow-canvas" />
        </div>

        <div className="speech-box slideshow-caption">
          <span className="speech-speaker">{slide.speaker}</span>
          <span>{slide.quote}</span>
        </div>

        <div className="slideshow-dots" role="tablist" aria-label="Intro slides">
          {INTRO_SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === clampedBeat}
              aria-label={`Slide ${idx + 1}: ${s.stamp}`}
              className={`slideshow-dot ${idx === clampedBeat ? 'active' : ''}`}
              onClick={() => {
                setAutoPlay(false);
                onSelect(idx);
              }}
            />
          ))}
        </div>

        <div className="btn-row">
          {clampedBeat > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setAutoPlay(false);
                onPrev();
              }}
            >
              Back
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNext}
          >
            {isMobile ? (isLast ? 'Drop In!' : 'Next') : isLast ? 'Drop In! [Space]' : 'Next [Space]'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onSkip}
          >
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
