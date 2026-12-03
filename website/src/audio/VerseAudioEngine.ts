import { AudioTelemetry, TrackSourceType } from '../types/verse';

export class VerseAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private synthBus: GainNode | null = null;

  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private timeData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(2048));

  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private localObjectUrl: string | null = null;

  private sourceType: TrackSourceType = 'synth_1';
  private isPlaying = false;
  private bpm = 92;
  private durationSec = 48;
  private currentTimeSec = 0;
  private lastTickMs = 0;
  private lastScheduledStep = -1;

  private beatPulse = 0;
  private prevBass = 0;
  private lastBeatTimeMs = 0;
  private manualBeatBoost = 0;

  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    this.analyser = analyser;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;
    this.masterGain = masterGain;

    const synthBus = ctx.createGain();
    synthBus.gain.value = 0.9;
    this.synthBus = synthBus;

    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.32;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;

    this.delayNode = delay;

    synthBus.connect(compressor);
    synthBus.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(compressor);

    compressor.connect(analyser);
    analyser.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    this.noiseBuffer = this.createNoiseBuffer(ctx);

    return ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }
    return buffer;
  }

  public setTrack(sourceType: TrackSourceType, bpm: number, durationSec: number): void {
    const wasPlaying = this.isPlaying;
    if (this.audioEl && sourceType !== 'local') {
      this.audioEl.pause();
    }
    this.sourceType = sourceType;
    this.bpm = bpm;
    this.durationSec = durationSec;
    this.currentTimeSec = 0;
    this.lastScheduledStep = -1;

    if (this.delayNode && this.ctx) {
      const sixteenth = 60 / Math.max(40, bpm) / 4;
      this.delayNode.delayTime.setTargetAtTime(sixteenth * 3, this.ctx.currentTime, 0.05);
    }

    if (wasPlaying) {
      if (sourceType === 'local' && this.audioEl) {
        this.audioEl.currentTime = 0;
        void this.audioEl.play();
      }
      this.lastTickMs = performance.now();
    }
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(45, Math.min(180, bpm));
    if (this.delayNode && this.ctx) {
      const sixteenth = 60 / this.bpm / 4;
      this.delayNode.delayTime.setTargetAtTime(sixteenth * 3, this.ctx.currentTime, 0.05);
    }
  }

  public async loadLocalFile(file: File): Promise<{ durationSec: number; title: string }> {
    const ctx = this.ensureContext();
    if (this.localObjectUrl) {
      URL.revokeObjectURL(this.localObjectUrl);
      this.localObjectUrl = null;
    }

    const url = URL.createObjectURL(file);
    this.localObjectUrl = url;

    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.loop = true;
      this.audioEl = el;
      this.mediaSource = ctx.createMediaElementSource(el);
      if (this.analyser) {
        this.mediaSource.connect(this.analyser);
      }
    }

    this.audioEl.src = url;
    this.sourceType = 'local';

    const durationSec = await new Promise<number>((resolve) => {
      if (!this.audioEl) return resolve(180);
      const onMeta = () => {
        const d = Number.isFinite(this.audioEl?.duration) && (this.audioEl?.duration ?? 0) > 0
          ? this.audioEl!.duration
          : 180;
        cleanup();
        resolve(d);
      };
      const onErr = () => {
        cleanup();
        resolve(180);
      };
      const cleanup = () => {
        this.audioEl?.removeEventListener('loadedmetadata', onMeta);
        this.audioEl?.removeEventListener('error', onErr);
      };
      this.audioEl.addEventListener('loadedmetadata', onMeta);
      this.audioEl.addEventListener('error', onErr);
      this.audioEl.load();
    });

    this.durationSec = durationSec;
    this.currentTimeSec = 0;
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
    return { durationSec, title: cleanTitle };
  }

  public async play(): Promise<void> {
    this.ensureContext();
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.lastScheduledStep = -1;

    if (this.sourceType === 'local' && this.audioEl) {
      try {
        await this.audioEl.play();
      } catch {
        // Ignore autoplay promise rejection if interrupted
      }
    }
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.audioEl) {
      this.audioEl.pause();
    }
  }

  public async togglePlay(): Promise<boolean> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
    return this.isPlaying;
  }

  public seekTo(timeSec: number): void {
    const clamped = Math.max(0, Math.min(this.durationSec || 48, timeSec));
    this.currentTimeSec = clamped;
    this.lastScheduledStep = -1;
    if (this.sourceType === 'local' && this.audioEl) {
      this.audioEl.currentTime = clamped;
    }
  }

  public triggerManualBeat(): void {
    this.manualBeatBoost = 1.0;
    this.beatPulse = 1.0;
    this.playKeycapSound('thock');
  }

  public playKeycapSound(variant: 'thock' | 'click' | 'burst' | 'chime' = 'thock'): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    // Housing thock body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = variant === 'chime' ? 'triangle' : 'sine';

    const startFreq =
      variant === 'burst' ? 280 : variant === 'click' ? 220 : variant === 'chime' ? 520 : 175;
    const endFreq = variant === 'chime' ? 390 : 68;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.055);

    oscGain.gain.setValueAtTime(0.22, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Crisp switch stem transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = variant === 'click' ? 3200 : 1900;
      filter.Q.value = 1.8;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain ?? ctx.destination);
      noise.start(now);
      noise.stop(now + 0.024);
    }
  }

  public tick(nowMs: number): AudioTelemetry {
    if (this.isPlaying) {
      if (this.sourceType === 'local' && this.audioEl) {
        this.currentTimeSec = this.audioEl.currentTime || 0;
        if (Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
          this.durationSec = this.audioEl.duration;
        }
      } else {
        const dt = this.lastTickMs > 0 ? Math.min(0.1, (nowMs - this.lastTickMs) / 1000) : 0;
        this.lastTickMs = nowMs;
        this.currentTimeSec = (this.currentTimeSec + dt) % Math.max(1, this.durationSec);
        this.scheduleProceduralStep();
      }
    } else {
      this.lastTickMs = nowMs;
    }

    let bass = 0;
    let mid = 0;
    let high = 0;
    let rms = 0;
    let activeBins = 0;
    let peakFreqHz = 0;

    if (this.analyser && this.ctx && (this.isPlaying || this.manualBeatBoost > 0.02)) {
      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);

      const nyquist = this.ctx.sampleRate / 2;
      const binHz = nyquist / this.freqData.length;

      let bassSum = 0;
      let bassCount = 0;
      let midSum = 0;
      let midCount = 0;
      let highSum = 0;
      let highCount = 0;
      let maxBinVal = 0;
      let maxBinIdx = 0;

      for (let i = 0; i < this.freqData.length; i++) {
        const v = this.freqData[i];
        const hz = i * binHz;
        if (v > 18) activeBins++;
        if (v > maxBinVal) {
          maxBinVal = v;
          maxBinIdx = i;
        }
        if (hz >= 20 && hz < 180) {
          bassSum += v;
          bassCount++;
        } else if (hz >= 180 && hz < 2200) {
          midSum += v;
          midCount++;
        } else if (hz >= 2200 && hz <= 12000) {
          highSum += v;
          highCount++;
        }
      }

      bass = bassCount > 0 ? bassSum / (bassCount * 255) : 0;
      mid = midCount > 0 ? midSum / (midCount * 255) : 0;
      high = highCount > 0 ? highSum / (highCount * 255) : 0;
      peakFreqHz = Math.round(maxBinIdx * binHz);

      let sqSum = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const centered = (this.timeData[i] - 128) / 128;
        sqSum += centered * centered;
      }
      rms = Math.min(1, Math.sqrt(sqSum / this.timeData.length) * 2.2);

      // Beat onset detection
      const deltaBass = bass - this.prevBass;
      if (deltaBass > 0.085 && bass > 0.32 && nowMs - this.lastBeatTimeMs > 220) {
        this.beatPulse = 1.0;
        this.lastBeatTimeMs = nowMs;
      }
      this.prevBass = bass;
    } else {
      // Clear buffers cleanly when stopped
      this.freqData.fill(0);
      this.timeData.fill(128);
    }

    this.beatPulse = Math.max(0, this.beatPulse * 0.88 - 0.004);
    this.manualBeatBoost = Math.max(0, this.manualBeatBoost * 0.9 - 0.006);

    return {
      bass: Math.min(1, bass + this.manualBeatBoost * 0.5),
      mid,
      high,
      rms,
      beatPulse: Math.min(1, Math.max(this.beatPulse, this.manualBeatBoost)),
      peakFreqHz,
      sampleRate: this.ctx?.sampleRate ?? 48000,
      fftSize: this.analyser?.fftSize ?? 2048,
      activeBins,
      isPlaying: this.isPlaying,
      currentTimeSec: this.currentTimeSec,
      durationSec: this.durationSec,
    };
  }

  public getFrequencyData(): Uint8Array {
    return this.freqData;
  }

  public getTimeDomainData(): Uint8Array {
    return this.timeData;
  }

  private scheduleProceduralStep(): void {
    if (!this.ctx || !this.synthBus) return;
    const stepDur = 60 / Math.max(40, this.bpm) / 4; // 16th note
    const stepIdx = Math.floor(this.currentTimeSec / stepDur);
    if (stepIdx === this.lastScheduledStep) return;
    this.lastScheduledStep = stepIdx;

    const now = this.ctx.currentTime;

    if (this.sourceType === 'synth_1') {
      // D Dorian ambient groove
      const bassNotes = [73.42, 73.42, 87.31, 65.41]; // D2, D2, F2, C2
      const chordPool = [
        [293.66, 349.23, 440.0, 523.25], // Dm7
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [220.0, 261.63, 329.63, 392.0], // Am7
        [293.66, 349.23, 440.0, 587.33], // Dm9
      ];
      const bar = Math.floor(stepIdx / 16) % 4;
      const stepInBar = stepIdx % 16;

      if (stepInBar === 0 || stepInBar === 10) {
        this.triggerSubKick(now, bassNotes[bar], 0.42);
      }
      if (stepInBar === 0 || stepInBar === 6) {
        this.triggerWarmPadChord(now, chordPool[bar], 1.4, 0.08);
      }
      if (stepInBar % 4 === 2) {
        this.triggerHatTick(now, 0.035);
      }
      if (stepInBar === 4 || stepInBar === 12) {
        this.triggerGlassPluck(now, chordPool[bar][(stepInBar / 4) % 4] * 2, 0.06);
      }
    } else if (this.sourceType === 'synth_2') {
      // F# Minor driving modular pulse
      const arp = [92.5, 138.59, 110.0, 146.83, 92.5, 164.81, 138.59, 110.0];
      const stepInBar = stepIdx % 16;

      if (stepInBar % 4 === 0) {
        this.triggerSubKick(now, 46.25, 0.5);
      }
      if (stepInBar === 4 || stepInBar === 12) {
        this.triggerSnareBurst(now, 0.09);
      }
      this.triggerAcidBassNote(now, arp[stepIdx % arp.length], stepInBar % 2 === 0 ? 0.14 : 0.08);
      if (stepInBar % 2 === 1) {
        this.triggerHatTick(now, 0.045);
      }
    } else if (this.sourceType === 'synth_3') {
      // C Lydian slow amber drift
      const chords = [
        [130.81, 196.0, 246.94, 329.63], // Cmaj7
        [146.83, 220.0, 293.66, 369.99], // D/C shimmer
        [164.81, 246.94, 329.63, 392.0], // Em7
        [130.81, 196.0, 293.66, 369.99], // Cmaj9#11
      ];
      const bar = Math.floor(stepIdx / 16) % 4;
      const stepInBar = stepIdx % 16;

      if (stepInBar === 0) {
        this.triggerSubKick(now, 65.41, 0.34);
        this.triggerWarmPadChord(now, chords[bar], 2.6, 0.1);
      }
      if (stepInBar === 3 || stepInBar === 9 || stepInBar === 14) {
        const note = chords[bar][stepInBar % chords[bar].length] * 2;
        this.triggerGlassPluck(now, note, 0.08);
      }
    }
  }

  private triggerSubKick(now: number, baseHz: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 2.1, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, baseHz * 0.72), now + 0.16);
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.synthBus);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private triggerAcidBassNote(now: number, freq: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.synthBus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private triggerWarmPadChord(now: number, freqs: number[], dur: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus) return;
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(gainAmt / freqs.length, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.synthBus);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    }
  }

  private triggerGlassPluck(now: number, freq: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(g);
    g.connect(this.synthBus);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  private triggerHatTick(now: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.synthBus);
    noise.start(now);
    noise.stop(now + 0.045);
  }

  private triggerSnareBurst(now: number, gainAmt: number): void {
    if (!this.ctx || !this.synthBus || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.synthBus);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  public dispose(): void {
    this.pause();
    if (this.localObjectUrl) {
      URL.revokeObjectURL(this.localObjectUrl);
      this.localObjectUrl = null;
    }
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // ignore
      }
      this.mediaSource = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.masterGain = null;
    this.synthBus = null;
  }
}
