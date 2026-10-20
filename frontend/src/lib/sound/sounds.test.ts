import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { playSound, setSoundsEnabled, soundsEnabled, useSoundsEnabled } from './sounds';

/** Web Audio mínimo: cuenta los osciladores creados. */
class FakeParam {
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}
class FakeNode {
  frequency = new FakeParam();
  gain = new FakeParam();
  type = 'sine';
  connect<T>(node: T): T {
    return node;
  }
  start() {}
  stop() {}
}
class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = new FakeNode();
  createOscillator() {
    FakeAudioContext.total += 1;
    return new FakeNode();
  }
  createGain() {
    return new FakeNode();
  }
  resume() {
    return Promise.resolve();
  }
  static total = 0;
}

beforeAll(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => {
  localStorage.clear();
  FakeAudioContext.total = 0;
});

describe('sonidos', () => {
  it('suenan por defecto y se pueden apagar en este dispositivo', () => {
    expect(soundsEnabled()).toBe(true);
    playSound('complete');
    expect(FakeAudioContext.total).toBe(4); // arpegio de cuatro notas

    setSoundsEnabled(false);
    expect(localStorage.getItem('tipi.sounds')).toBe('off');
    playSound('correct');
    expect(FakeAudioContext.total).toBe(4);
  });

  it('cada acción tiene su sonido', () => {
    for (const name of ['save', 'start', 'correct', 'incorrect', 'complete'] as const) {
      const before = FakeAudioContext.total;
      playSound(name);
      expect(FakeAudioContext.total).toBeGreaterThan(before);
    }
  });

  it('el hook refleja los cambios al instante', () => {
    const { result } = renderHook(() => useSoundsEnabled());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
  });
});
