import { unpackSfxBundle } from './sfxBundle';
import {
  getSfxVariantFilenames,
  pickNextVariantIndex,
  SFX_ASSET_IDS,
  SFX_CATALOG,
  type SfxId,
} from './sfxCatalog';

export class SoundEffects {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<SfxId, AudioBuffer[]>();
  private lastVariant = new Map<SfxId, number>();
  private rawBundlePromise: Promise<ArrayBuffer | null> | null = null;
  private decodeStarted = false;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  /** Starts fetching the compact SFX bundle eagerly in the background. */
  preload(): void {
    if (!this.rawBundlePromise) {
      this.rawBundlePromise = fetch('./assets/sfx-bundle.bin')
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.015);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a user gesture so Web Audio unlocks cleanly on iOS/mobile Safari. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.decodeStarted) {
      this.decodeStarted = true;
      void this.decodeAll();
    }
  }

  private async decodeAll(): Promise<void> {
    this.preload();
    const raw = await this.rawBundlePromise;
    if (!raw || !this.ctx) return;
    try {
      const files = unpackSfxBundle(raw);
      for (const id of SFX_ASSET_IDS) {
        const names = getSfxVariantFilenames(id);
        const decoded: AudioBuffer[] = [];
        for (const name of names) {
          const slice = files.get(name);
          if (!slice) continue;
          try {
            const buf = await this.ctx.decodeAudioData(slice.slice(0));
            decoded.push(buf);
          } catch {
            // Skip malformed clip gracefully
          }
        }
        if (decoded.length > 0) {
          this.buffers.set(id, decoded);
        }
      }
    } catch {
      // Bundle unavailable or empty — silent fallback
    }
  }

  play(id: SfxId, gainScale = 1): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const list = this.buffers.get(id);
    if (!list || list.length === 0) return;

    const entry = SFX_CATALOG[id];
    const idx = pickNextVariantIndex(list.length, this.lastVariant.get(id));
    this.lastVariant.set(id, idx);
    const buffer = list[idx]!;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    if (entry.pitchJitter > 0) {
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * entry.pitchJitter;
    }

    const gain = this.ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, entry.defaultGain * gainScale));

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }
}
