"use client";
// src/components/admin/whatsapp/useNewMessageSound.ts
// The new-message sound of the WhatsApp panel (plan importadas-mover-google §D). A short tone made by the browser (Web
// Audio): no package and no sound file. Browsers keep audio asleep until the person clicks or types on the page, so the
// player is woken on the first click or key and only plays while running; until then the bell says it is waiting.
// Muted per computer (localStorage). Every failure is silent: the chat list poll never breaks because of the sound.
import { useCallback, useEffect, useRef, useState } from "react";
import { ringAllowed, shouldRing, unreadSnapshotOf, type UnreadSnapshot } from "@/lib/chat-ring";

const MUTED_KEY = "newaigent.whatsapp.sound.muted";
const LAST_RING_KEY = "newaigent.whatsapp.sound.lastRingAt";
const TONE_HZ = 880;
const TONE_END_HZ = 660;
const TONE_SECONDS = 0.25;
const TONE_VOLUME = 0.15;

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextClass; webkitAudioContext?: AudioContextClass };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the sound still works in this tab.
  }
}

function playTone(context: AudioContext): void {
  const start = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(TONE_HZ, start);
  oscillator.frequency.exponentialRampToValueAtTime(TONE_END_HZ, start + TONE_SECONDS);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(TONE_VOLUME, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + TONE_SECONDS);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + TONE_SECONDS);
}

export interface NewMessageSound {
  readonly muted: boolean;
  /** True until the browser lets the page play sound (the first click or key). */
  readonly waiting: boolean;
  toggleMuted(): void;
  /** Give it every chats answer from the server: it rings when a count rose since the previous one. */
  onChats(chats: readonly { id: string; unreadCount?: number | null }[]): void;
}

export function useNewMessageSound(): NewMessageSound {
  const [muted, setMuted] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const context = useRef<AudioContext | null>(null);
  const previous = useRef<UnreadSnapshot | null>(null);
  const mutedRef = useRef(false);

  useEffect(() => {
    const stored = readStorage(MUTED_KEY) === "1";
    mutedRef.current = stored;
    setMuted(stored);
  }, []);

  // Woken by the person's first click or key on the page (the browser's rule for sound).
  useEffect(() => {
    const AudioCtor = audioContextClass();
    if (!AudioCtor) return;
    const wake = () => {
      try {
        if (!context.current) {
          const created = new AudioCtor();
          // Safari can put a running player to sleep later (an interruption, a long time in the background): the bell
          // shows "waiting" again and the next click wakes it.
          created.onstatechange = () => setWaiting(created.state !== "running");
          context.current = created;
        }
        const ctx = context.current;
        void ctx.resume().then(() => setWaiting(ctx.state !== "running")).catch(() => undefined);
      } catch {
        // No sound on this browser: the panel works as before.
      }
    };
    document.addEventListener("pointerdown", wake, { passive: true });
    document.addEventListener("keydown", wake);
    return () => {
      document.removeEventListener("pointerdown", wake);
      document.removeEventListener("keydown", wake);
      // Browsers cap the live players (Safari, a handful): each visit to the screen closes its own.
      void context.current?.close().catch(() => undefined);
      context.current = null;
    };
  }, []);

  const ring = useCallback(() => {
    const now = Date.now();
    const lastRaw = Number(readStorage(LAST_RING_KEY));
    const lastRingAt = Number.isFinite(lastRaw) && lastRaw > 0 ? lastRaw : null;
    if (!ringAllowed({ muted: mutedRef.current, lastRingAt, now })) return;
    const ctx = context.current;
    if (!ctx || ctx.state !== "running") return;
    try {
      writeStorage(LAST_RING_KEY, String(now));
      playTone(ctx);
    } catch {
      // A blocked or broken player never stops the poll.
    }
  }, []);

  const onChats = useCallback(
    (chats: readonly { id: string; unreadCount?: number | null }[]) => {
      const current = unreadSnapshotOf(chats);
      const rose = shouldRing(previous.current, current);
      previous.current = current;
      if (rose) ring();
    },
    [ring],
  );

  const toggleMuted = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    writeStorage(MUTED_KEY, next ? "1" : null);
  }, []);

  return { muted, waiting, toggleMuted, onChats };
}
