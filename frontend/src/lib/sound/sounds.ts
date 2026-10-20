import { useSyncExternalStore } from 'react';

/**
 * Sonidos de las acciones (ADR-0019, "aire de juego"). Se sintetizan con Web Audio: sin archivos,
 * sin licencias y sin red. Se pueden apagar por dispositivo; sin Web Audio no suenan y no pasa nada.
 */
export type SoundName = 'save' | 'start' | 'correct' | 'incorrect' | 'complete';

const STORAGE_KEY = 'tipi.sounds';
const CHANGE_EVENT = 'tipi:sounds';
const VOLUME = 0.22;

/** Respaldo en memoria cuando no hay localStorage. */
let memory: boolean | null = null;

type Wave = OscillatorType;
interface Note {
  /** Frecuencia en Hz; con `to`, se desliza hasta esa frecuencia. */
  freq: number;
  to?: number;
  /** Inicio y duración en segundos. */
  at: number;
  dur: number;
  wave?: Wave;
  gain?: number;
}

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const C6 = 1046.5;

const SOUNDS: Record<SoundName, Note[]> = {
  // "Pop" de guardado.
  save: [
    { freq: 520, to: 880, at: 0, dur: 0.12, wave: 'sine' },
    { freq: 1320, at: 0.08, dur: 0.1, wave: 'sine', gain: 0.5 },
  ],
  // Barrido corto hacia arriba: arranca la sesión.
  start: [{ freq: 392, to: 784, at: 0, dur: 0.18, wave: 'triangle' }],
  // Ding-ding.
  correct: [
    { freq: E5, at: 0, dur: 0.1, wave: 'triangle' },
    { freq: A5, at: 0.09, dur: 0.18, wave: 'triangle' },
  ],
  // Suave y grave: avisa sin retar.
  incorrect: [{ freq: 330, to: 247, at: 0, dur: 0.26, wave: 'sine', gain: 0.7 }],
  // Arpegio final.
  complete: [
    { freq: C5, at: 0, dur: 0.12, wave: 'triangle' },
    { freq: E5, at: 0.1, dur: 0.12, wave: 'triangle' },
    { freq: G5, at: 0.2, dur: 0.12, wave: 'triangle' },
    { freq: C6, at: 0.3, dur: 0.4, wave: 'triangle' },
  ],
};

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function soundsEnabled(): boolean {
  try {
    return storage()?.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundsEnabled(enabled: boolean): void {
  try {
    const store = storage();
    if (!store) throw new Error('sin almacenamiento');
    store.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Sin almacenamiento (modo privado estricto): el cambio dura lo que la página.
    memory = enabled;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Preferencia de sonidos de este dispositivo, reactiva. */
export function useSoundsEnabled(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribe,
    () => memory ?? soundsEnabled(),
    () => true,
  );
  return [enabled, setSoundsEnabled];
}

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/** Reproduce un sonido si están activados. Nunca lanza: el sonido es un adorno. */
export function playSound(name: SoundName): void {
  if (!(memory ?? soundsEnabled()) || document.visibilityState === 'hidden') return;
  const ctx = audio();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime + 0.01;
    for (const note of SOUNDS[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.wave ?? 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.at);
      if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, now + note.at + note.dur);
      const peak = VOLUME * (note.gain ?? 1);
      // Ataque corto y caída exponencial: sin "clics" al empezar ni al cortar.
      gain.gain.setValueAtTime(0.0001, now + note.at);
      gain.gain.exponentialRampToValueAtTime(peak, now + note.at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.at + note.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + note.at);
      osc.stop(now + note.at + note.dur + 0.02);
    }
  } catch {
    // Navegadores con Web Audio a medias: silencio.
  }
}
