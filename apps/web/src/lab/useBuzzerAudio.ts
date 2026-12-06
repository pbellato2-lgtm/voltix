import { useEffect, useRef } from 'react';
import type { ComponentRuntimeState } from '../lib/types';

/**
 * Síntese de áudio dos buzzers via WebAudio.
 *
 * O navegador exige um gesto do usuário para iniciar o AudioContext; o hook
 * cria o contexto suspenso e o retoma no primeiro clique/tecla da página.
 * O ganho é fixo e baixo (0.025) para limitar o volume. Buzzer ativo usa a
 * frequência configurada; o passivo usa a frequência medida nas transições.
 */

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
  frequency: number;
}

const MAX_GAIN = 0.025;
const MIN_HZ = 40;
const MAX_HZ = 12_000;

function clampFrequency(value: number): number {
  if (!Number.isFinite(value)) return 2300;
  return Math.max(MIN_HZ, Math.min(MAX_HZ, value));
}

export function useBuzzerAudio(components: ComponentRuntimeState[]): void {
  const contextRef = useRef<AudioContext | null>(null);
  const voicesRef = useRef(new Map<string, Voice>());
  const mutedRef = useRef(false);

  useEffect(() => {
    const AudioCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    contextRef.current = context;

    const unlock = () => {
      if (context.state === 'suspended') void context.resume();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    const voices = voicesRef.current;
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      for (const voice of voices.values()) {
        try {
          voice.osc.stop();
        } catch {
          /* já parado */
        }
      }
      voices.clear();
      contextRef.current = null;
      void context.close();
    };
  }, []);

  useEffect(() => {
    const context = contextRef.current;
    if (!context) return;

    const alive = new Set<string>();
    for (const state of components) {
      if (state.type !== 'buzzer') continue;
      alive.add(state.instanceId);

      if (!state.on || !state.frequencyHz || state.frequencyHz <= MIN_HZ) {
        const voice = voicesRef.current.get(state.instanceId);
        if (voice) {
          voice.gain.gain.setTargetAtTime(0, context.currentTime, 0.02);
          try {
            voice.osc.stop(context.currentTime + 0.08);
          } catch {
            /* já parado */
          }
          voicesRef.current.delete(state.instanceId);
        }
        continue;
      }

      const frequency = clampFrequency(state.frequencyHz);
      const existing = voicesRef.current.get(state.instanceId);
      if (existing) {
        if (Math.abs(existing.frequency - frequency) > 1) {
          existing.osc.frequency.setTargetAtTime(frequency, context.currentTime, 0.01);
          existing.frequency = frequency;
        }
        if (!mutedRef.current) existing.gain.gain.setTargetAtTime(MAX_GAIN, context.currentTime, 0.01);
        continue;
      }

      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(frequency, context.currentTime);
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.setTargetAtTime(MAX_GAIN, context.currentTime, 0.01);
      osc.connect(gain).connect(context.destination);
      osc.start();
      voicesRef.current.set(state.instanceId, { osc, gain, frequency });
    }

    for (const [instanceId, voice] of voicesRef.current) {
      if (alive.has(instanceId)) continue;
      voice.gain.gain.setTargetAtTime(0, context.currentTime, 0.02);
      try {
        voice.osc.stop(context.currentTime + 0.08);
      } catch {
        /* já parado */
      }
      voicesRef.current.delete(instanceId);
    }
  }, [components]);
}
