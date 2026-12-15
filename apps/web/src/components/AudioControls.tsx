import { useEffect, useRef, useState } from 'react';
import { soundFx } from '../game/audio';
import type { AudioSettings } from '../game/types';

interface AudioControlsProps {
  settings: AudioSettings;
  onChange: (next: AudioSettings) => void;
  compact?: boolean;
  mode?: 'full' | 'bar' | 'header';
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3 7.5h3.6L11.5 3.8v12.4L6.6 12.5H3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
        fill="currentColor"
      />
      {muted ? (
        <path
          d="m14.2 7.2 3.8 5.6m0-5.6-3.8 5.6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M14.3 6.8a4.8 4.8 0 0 1 0 6.4m2.2-8.4a7.6 7.6 0 0 1 0 10.4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4 6h12M4 10h12M4 14h12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="8" cy="6" r="2" fill="currentColor" />
      <circle cx="13" cy="10" r="2" fill="currentColor" />
      <circle cx="7" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}

function AudioSliders({
  settings,
  onChange,
}: {
  settings: AudioSettings;
  onChange: (next: AudioSettings) => void;
}) {
  return (
    <div className={`audio-sliders ${settings.muted ? 'is-muted' : ''}`}>
      <label className="audio-slider-row">
        <span className="audio-slider-label">Master</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(settings.masterVolume * 100)}
          onChange={(e) => onChange(soundFx.setMasterVolume(Number(e.target.value) / 100))}
        />
        <span className="audio-slider-pct">{Math.round(settings.masterVolume * 100)}%</span>
      </label>

      <label className="audio-slider-row">
        <span className="audio-slider-label">Music</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(settings.musicVolume * 100)}
          onChange={(e) => onChange(soundFx.setMusicVolume(Number(e.target.value) / 100))}
        />
        <span className="audio-slider-pct">{Math.round(settings.musicVolume * 100)}%</span>
      </label>

      <label className="audio-slider-row">
        <span className="audio-slider-label">SFX</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(settings.sfxVolume * 100)}
          onChange={(e) => onChange(soundFx.setSfxVolume(Number(e.target.value) / 100))}
        />
        <span className="audio-slider-pct">{Math.round(settings.sfxVolume * 100)}%</span>
      </label>
    </div>
  );
}

export function AudioControls({
  settings,
  onChange,
  compact = false,
  mode = 'full',
}: AudioControlsProps) {
  const [mixOpen, setMixOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mixOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMixOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMixOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mixOpen]);

  const handleToggleMute = () => {
    soundFx.setMuted(!settings.muted);
    onChange(soundFx.getSettings());
  };

  if (mode === 'header') {
    const pct = Math.round(settings.masterVolume * 100);
    return (
      <div className="audio-header-cluster" ref={popoverRef}>
        <div className="audio-master-bar audio-header-slider-bar" role="group" aria-label="Audio controls">
          <button
            type="button"
            className={`audio-mute-chip ${settings.muted ? 'is-muted' : ''}`}
            aria-pressed={!settings.muted}
            aria-label={settings.muted ? 'Unmute master audio' : 'Mute master audio'}
            title={settings.muted ? 'Click to unmute [M]' : 'Click to mute [M]'}
            onClick={handleToggleMute}
          >
            <SpeakerIcon muted={settings.muted} />
            <span>{settings.muted ? 'Muted' : 'Master'}</span>
          </button>
          <input
            type="range"
            aria-label="Master audio volume"
            className={settings.muted ? 'is-muted' : ''}
            min={0}
            max={100}
            value={pct}
            onChange={(e) => onChange(soundFx.setMasterVolume(Number(e.target.value) / 100))}
          />
          <span className="audio-slider-pct">{pct}%</span>
          <span className="audio-header-divider" aria-hidden="true" />
          <button
            type="button"
            className={`audio-balance-btn ${mixOpen ? 'is-active' : ''}`}
            aria-expanded={mixOpen}
            aria-label="Balance Music and SFX volume"
            title="Balance Music and SFX levels"
            onClick={() => setMixOpen((v) => !v)}
          >
            <SlidersIcon />
            <span>Music / SFX</span>
          </button>
        </div>

        {mixOpen && (
          <div className="header-popover audio-mix-popover" role="dialog" aria-label="Audio Balance">
            <div className="audio-header-row">
              <span className="audio-title">Audio Balance</span>
              <button
                type="button"
                className={`stats-mini-btn ${settings.muted ? '' : 'accent'}`}
                aria-pressed={!settings.muted}
                onClick={handleToggleMute}
              >
                {settings.muted ? 'Muted (Off)' : 'Sound On'}
              </button>
            </div>
            <AudioSliders settings={settings} onChange={onChange} />
          </div>
        )}
      </div>
    );
  }

  if (mode === 'bar') {
    const pct = Math.round(settings.masterVolume * 100);
    return (
      <div className="audio-master-bar">
        <button
          type="button"
          className={`audio-mute-chip ${settings.muted ? 'is-muted' : ''}`}
          aria-pressed={!settings.muted}
          aria-label={settings.muted ? 'Unmute master audio' : 'Mute master audio'}
          onClick={handleToggleMute}
        >
          {settings.muted ? 'Muted' : 'Audio'}
        </button>
        <input
          type="range"
          aria-label="Master audio volume"
          className={settings.muted ? 'is-muted' : ''}
          min={0}
          max={100}
          value={pct}
          onChange={(e) => onChange(soundFx.setMasterVolume(Number(e.target.value) / 100))}
        />
        <span className="audio-slider-pct">{pct}%</span>
      </div>
    );
  }

  return (
    <div className={`audio-controls ${compact ? 'is-compact' : ''}`}>
      <div className="audio-header-row">
        <span className="audio-title">Audio Mix</span>
        <button
          type="button"
          className={`stats-mini-btn ${settings.muted ? '' : 'accent'}`}
          aria-pressed={!settings.muted}
          onClick={handleToggleMute}
        >
          {settings.muted ? 'Muted (Off)' : 'Sound On'}
        </button>
      </div>
      <AudioSliders settings={settings} onChange={onChange} />
    </div>
  );
}
