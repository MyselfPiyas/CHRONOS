import {
  Clock,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { formatUtcDate } from '../../utils/eventHelpers';

export const PLAYBACK_SPEEDS = [0.5, 1, 2, 5] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

interface ReplayControlsProps {
  total: number;
  currentIndex: number;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  currentTimestamp: string | null | undefined;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (index: number) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
}

export function ReplayControls({
  total,
  currentIndex,
  isPlaying,
  speed,
  currentTimestamp,
  onPlay,
  onPause,
  onStop,
  onPrev,
  onNext,
  onSeek,
  onSpeedChange,
}: ReplayControlsProps) {
  const disabled = total === 0;
  const displayIndex = total === 0 ? 0 : currentIndex + 1;
  const progressPct = total <= 1 ? (total === 1 ? 100 : 0) : Math.round((currentIndex / (total - 1)) * 100);

  return (
    <div className="panel space-y-3 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Playback Transport Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onPrev}
            disabled={disabled || currentIndex <= 0}
            className="btn-secondary h-9 w-9 p-0"
            title="Previous event (Left Arrow)"
            aria-label="Previous event"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          {isPlaying ? (
            <button
              onClick={onPause}
              disabled={disabled}
              className="btn-primary h-9 min-w-[96px] px-4 text-xs font-semibold"
              title="Pause replay (Space)"
              aria-label="Pause"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          ) : (
            <button
              onClick={onPlay}
              disabled={disabled}
              className="btn-primary h-9 min-w-[96px] px-4 text-xs font-semibold"
              title="Play replay (Space)"
              aria-label="Play"
            >
              <Play className="h-4 w-4" />
              Play
            </button>
          )}

          <button
            onClick={onStop}
            disabled={disabled}
            className="btn-secondary h-9 px-3 text-xs"
            title="Stop & reset to start"
            aria-label="Stop"
          >
            <Square className="h-3.5 w-3.5" />
            Stop
          </button>

          <button
            onClick={onNext}
            disabled={disabled || currentIndex >= total - 1}
            className="btn-secondary h-9 w-9 p-0"
            title="Next event (Right Arrow)"
            aria-label="Next event"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          {/* Speed Selector */}
          <div className="ml-1 inline-flex items-center rounded-lg border border-slate-800 bg-[#0b1120] p-0.5">
            {PLAYBACK_SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => onSpeedChange(s)}
                aria-label={`Set playback speed to ${s}x`}
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium transition ${
                  speed === s
                    ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/25 text-cyan-200 ring-1 ring-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {/* Counter & Simulated Investigation Time */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-1.5">
            <span className="label-caps">Event</span>
            <span className="font-mono text-sm font-semibold text-white">
              {displayIndex}
              <span className="text-slate-500"> / {total}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-cyan-500/25 bg-cyan-500/5 px-3 py-1.5">
            <Clock className="h-3.5 w-3.5 text-cyan-400" />
            <div>
              <span className="sr-only">Current simulated investigation time</span>
              <span className="font-mono text-xs font-semibold text-cyan-200">
                {formatUtcDate(currentTimestamp)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Scrubbable Progress Bar */}
      <div className="flex items-center gap-3">
        <span className="w-9 font-mono text-[11px] text-slate-400">{progressPct}%</span>
        <input
          type="range"
          min={0}
          max={Math.max(0, total - 1)}
          value={total === 0 ? 0 : currentIndex}
          disabled={disabled}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Replay progress"
          className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-slate-800 accent-cyan-400 disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );
}
