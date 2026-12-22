"use client";
// src/components/admin/whatsapp/media/VoiceNote.tsx
// Ticket #250, rule 5: the voice note player. A play and pause button, a bar that can be moved and the time ("0:12 / 0:45").
// The sound itself is a hidden <audio>. Its link comes from useAppliedSrc (#182), so a renewed link never cuts what is
// playing: the four handlers below are the ones that hook needs. When the link is swapped while paused, the position the
// listener had reached is put back once the new link has loaded.
import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useTranslation } from "@/i18n";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";
import { fractionOf, secondsAtFraction, timeLabelOf } from "./voice-time";

interface Props {
  src: string;
  label: string;
  onPlay: () => void;
  onPause: () => void;
  onError: () => void;
}

const BAR_STEPS = 1000;

export function VoiceNote({ src, label, onPlay, onPause, onError }: Props) {
  const { t } = useTranslation();
  const texts = t.crm.whatsapp.media;
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastPosition = useRef(0);
  const resumeAt = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(Number.NaN);

  // A new link loads from zero: remember where the listener was, to return there once it is ready.
  useEffect(() => {
    resumeAt.current = lastPosition.current;
  }, [src]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, []);

  const handlePlay = () => {
    setPlaying(true);
    onPlay();
  };
  const handlePause = () => {
    setPlaying(false);
    onPause();
  };
  const handleEnded = () => {
    lastPosition.current = 0;
    setPosition(0);
    handlePause();
  };
  const handleError = () => {
    setPlaying(false);
    onError();
  };
  const handleMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setDuration(audio.duration);
    if (resumeAt.current > 0) {
      audio.currentTime = resumeAt.current;
      resumeAt.current = 0;
    }
  };
  const handleTime = () => {
    const audio = audioRef.current;
    if (!audio) return;
    lastPosition.current = audio.currentTime;
    setPosition(audio.currentTime);
    // Some recordings report their length only after they have played through.
    if (audio.duration !== duration && Number.isFinite(audio.duration)) setDuration(audio.duration);
  };
  const handleSeek = (value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const seconds = secondsAtFraction(value / BAR_STEPS, duration);
    audio.currentTime = seconds;
    lastPosition.current = seconds;
    setPosition(seconds);
  };

  const hasLength = Number.isFinite(duration) && duration > 0;

  return (
    <div className="flex items-center gap-2 w-64 max-w-full">
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        aria-label={label}
        onPlay={handlePlay}
        onPause={handlePause}
        onEnded={handleEnded}
        onError={handleError}
        onLoadedMetadata={handleMetadata}
        onDurationChange={handleMetadata}
        onTimeUpdate={handleTime}
        className="hidden"
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? texts.voicePause : texts.voicePlay}
        title={playing ? texts.voicePause : texts.voicePlay}
        className={`shrink-0 min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 flex items-center justify-center rounded-full bg-primary text-[color:var(--on-primary)] hover:opacity-90 transition-opacity ${PRIMARY_EDGE}`}
      >
        {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
      </button>
      <div className="flex-1 min-w-0 flex flex-col justify-center min-h-11 sm:min-h-0">
        <input
          type="range"
          min={0}
          max={BAR_STEPS}
          step={1}
          value={Math.round(fractionOf(position, duration) * BAR_STEPS)}
          onChange={(event) => handleSeek(Number(event.target.value))}
          disabled={!hasLength}
          aria-label={texts.voicePosition}
          className="w-full h-1.5 accent-gray-900 dark:accent-white disabled:opacity-60"
        />
        <span className="text-[11px] leading-none mt-1.5 text-gray-700 dark:text-gray-200 tabular-nums">
          {timeLabelOf(position, duration)}
        </span>
      </div>
    </div>
  );
}
