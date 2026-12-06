import { soundFx } from '../game/audio';
import type { AudioSettings } from '../game/types';

interface AudioControlsProps {
  settings: AudioSettings;
  onChange: (next: AudioSettings) => void;
  compact?: boolean;
  mode?: 'full' | 'bar';
}

export function AudioControls({
  settings,
  onChange,
  compact = false,
  mode = 'full',
}: AudioControlsProps) {
  const handleToggleMute = () => {
    soundFx.setMuted(!settings.muted);
    onChange(soundFx.getSettings());
  };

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
    </div>
  );
}
