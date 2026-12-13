import { PLAYER_CAR_PRESETS, PlayerCarModel } from './types';

/**
 * Refined, Musical Procedural Web Audio Synthesizer for SHUTO NO HESI:
 * - Warm, deep, non-fatiguing JDM Engine Synth (dual-stage smooth lowpass + sub-bass exhaust + soft harmonic purr)
 *   with distinct character for RB26, 2JZ, 13B Rotary, VTEC V6, 4A-GE, and 4G63 Turbo.
 * - Clean, punchy NOS Afterburner (warm sub-whoosh + silky turbine spool shimmer + bass ignition punch — zero harsh static!)
 * - 132 BPM OutRun / Wangan Midnight Synthwave Music Sequencer
 * - Tactile SFX: Tire screech on brake-slip, PvP ram crunch, turbo BOV flutter, Doppler pass whoosh,
 *   Japanese police siren, Orbis speed-trap shutter, lightning thunder, and Bust/Evade stingers.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Authentic Multi-Cylinder Combustion Engine Synth (cylinder-order harmonic stack + muffler resonator + intake growl + turbo spool)
  private engineSubOsc: OscillatorNode | null = null;
  private engineMainOsc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineGritOsc: OscillatorNode | null = null;
  private enginePulseLfo: OscillatorNode | null = null;
  private enginePulseDepth: GainNode | null = null;
  private engineLpf1: BiquadFilterNode | null = null;
  private engineLpf2: BiquadFilterNode | null = null;
  private engineIntakeBpf: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboAirFilter: BiquadFilterNode | null = null;
  private turboAirGain: GainNode | null = null;

  // Authentic Pressurized NOS Afterburner & Exhaust Thrust (ZERO siren tones!)
  private nosSubOsc: OscillatorNode | null = null;
  private nosSubGain: GainNode | null = null;
  private nosAirGain: GainNode | null = null;
  private nosAirFilter: BiquadFilterNode | null = null;
  private nosRoarFilter: BiquadFilterNode | null = null;
  private nosRoarGain: GainNode | null = null;

  // Road/Rain ambience & Tire slip screech & Siren
  private rainGain: GainNode | null = null;
  private tireScreechGain: GainNode | null = null;
  private tireScreechFilter: BiquadFilterNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private musicMuted = false;
  private running = false;
  private drivingActive = false;
  private currentModel: PlayerCarModel = 'jdm_sport_99';
  private lastHazardTick = 0;
  private lastWhooshTime = 0;
  private lastBoostState = false;

  // 16-bit Synthwave Music Sequencer state
  private musicTimer: number | null = null;
  private musicStep = 0;
  private currentSpeedRatio = 0.5;
  private inOverdrive = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      const musicGain = ctx.createGain();
      musicGain.gain.value = this.musicMuted ? 0 : 0.44;
      musicGain.connect(master);
      this.musicGain = musicGain;

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.85;
      sfxGain.connect(master);
      this.sfxGain = sfxGain;

      // Build smooth Pink Noise (for warm rain, road rush, NOS air flow) + White Noise (for percussion/crunch)
      const bufSize = ctx.sampleRate * 2;
      const whiteBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const pinkBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const wData = whiteBuf.getChannelData(0);
      const pData = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        wData[i] = w;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
      this.whiteNoiseBuffer = whiteBuf;
      this.pinkNoiseBuffer = pinkBuf;

      // 1. REALISTIC MULTI-HARMONIC COMBUSTION ENGINE SYNTH
      // Asymmetric warm tube saturation (even + odd harmonics like a real exhaust manifold, zero harsh square buzz!)
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(512);
      for (let i = 0; i < 512; i++) {
        const x = (i * 2) / 512 - 1;
        curve[i] = Math.tanh(x * 1.95 + 0.16 * x * x);
      }
      shaper.curve = curve;
      shaper.oversample = '4x';

      // Smooth cylinder firing-order amplitude modulation (real mechanical exhaust throb)
      const pulseModGain = ctx.createGain();
      pulseModGain.gain.value = 0.88;
      const pulseLfo = ctx.createOscillator();
      pulseLfo.type = 'triangle';
      pulseLfo.frequency.value = 24;
      const pulseDepth = ctx.createGain();
      pulseDepth.gain.value = 0.16;
      pulseLfo.connect(pulseDepth);
      pulseDepth.connect(pulseModGain.gain);

      // Dual-stage warm muffler cabinet lowpass + intake resonant throat bandpass
      const lpf1 = ctx.createBiquadFilter();
      lpf1.type = 'lowpass';
      lpf1.frequency.value = 390;
      lpf1.Q.value = 0.95;

      const lpf2 = ctx.createBiquadFilter();
      lpf2.type = 'lowpass';
      lpf2.frequency.value = 780;
      lpf2.Q.value = 0.65;

      const intakeBpf = ctx.createBiquadFilter();
      intakeBpf.type = 'bandpass';
      intakeBpf.frequency.value = 560;
      intakeBpf.Q.value = 1.45;
      const intakeMix = ctx.createGain();
      intakeMix.gain.value = 0.28;

      // Deep exhaust chest warmth around 95 Hz
      const bodyBoost = ctx.createBiquadFilter();
      bodyBoost.type = 'peaking';
      bodyBoost.frequency.value = 96;
      bodyBoost.Q.value = 0.9;
      bodyBoost.gain.value = 7.2;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      // Sub-harmonic exhaust rumble (Triangle — rich clean bass foundation without fizz)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = 34;
      const subMix = ctx.createGain();
      subMix.gain.value = 0.56;

      // Primary firing order wave (Sawtooth)
      const mainOsc = ctx.createOscillator();
      mainOsc.type = 'sawtooth';
      mainOsc.frequency.value = 68;
      const mainMix = ctx.createGain();
      mainMix.gain.value = 0.36;

      // Secondary engine-order harmonic (Triangle for smooth musical upper bark)
      const harmOsc = ctx.createOscillator();
      harmOsc.type = 'triangle';
      harmOsc.frequency.value = 102;
      const harmMix = ctx.createGain();
      harmMix.gain.value = 0.32;

      // Subtle detuned manifold bank chorus (Sawtooth low-mixed — eliminates synthetic static beep!)
      const gritOsc = ctx.createOscillator();
      gritOsc.type = 'sawtooth';
      gritOsc.frequency.value = 67.3;
      const gritMix = ctx.createGain();
      gritMix.gain.value = 0.14;

      // Hot-gas muffler airflow texture
      const exhNoise = ctx.createBufferSource();
      exhNoise.buffer = pinkBuf;
      exhNoise.loop = true;
      const exhNoiseFilter = ctx.createBiquadFilter();
      exhNoiseFilter.type = 'bandpass';
      exhNoiseFilter.frequency.value = 210;
      exhNoiseFilter.Q.value = 0.85;
      const exhNoiseMix = ctx.createGain();
      exhNoiseMix.gain.value = 0.22;
      exhNoise.connect(exhNoiseFilter);
      exhNoiseFilter.connect(exhNoiseMix);
      exhNoiseMix.connect(pulseModGain);
      exhNoise.start();

      // Warm Turbocharger Intake Induction Rush (broadband low-mid airflow — ZERO high-pitched siren whine!)
      const turboAirSrc = ctx.createBufferSource();
      turboAirSrc.buffer = pinkBuf;
      turboAirSrc.loop = true;
      const turboAirFilter = ctx.createBiquadFilter();
      turboAirFilter.type = 'bandpass';
      turboAirFilter.frequency.value = 540;
      turboAirFilter.Q.value = 1.15;
      const turboAirGain = ctx.createGain();
      turboAirGain.gain.value = 0.0;
      turboAirSrc.connect(turboAirFilter);
      turboAirFilter.connect(turboAirGain);
      turboAirGain.connect(sfxGain);
      turboAirSrc.start();
      this.turboAirFilter = turboAirFilter;
      this.turboAirGain = turboAirGain;

      subOsc.connect(subMix);
      mainOsc.connect(mainMix);
      harmOsc.connect(harmMix);
      gritOsc.connect(gritMix);

      subMix.connect(pulseModGain);
      mainMix.connect(pulseModGain);
      harmMix.connect(pulseModGain);
      gritMix.connect(pulseModGain);

      pulseModGain.connect(shaper);
      shaper.connect(lpf1);
      lpf1.connect(lpf2);
      lpf2.connect(bodyBoost);
      bodyBoost.connect(engineGain);

      // Parallel intake growl path for crisp throttle roar
      shaper.connect(intakeBpf);
      intakeBpf.connect(intakeMix);
      intakeMix.connect(engineGain);

      engineGain.connect(sfxGain);

      subOsc.start();
      mainOsc.start();
      harmOsc.start();
      gritOsc.start();
      pulseLfo.start();

      this.engineSubOsc = subOsc;
      this.engineMainOsc = mainOsc;
      this.engineHarmOsc = harmOsc;
      this.engineGritOsc = gritOsc;
      this.enginePulseLfo = pulseLfo;
      this.enginePulseDepth = pulseDepth;
      this.engineLpf1 = lpf1;
      this.engineLpf2 = lpf2;
      this.engineIntakeBpf = intakeBpf;
      this.engineGain = engineGain;

      // 2. Pressurized NOS Afterburner: Deep Exhaust Bass Thrust + Broadband Nitrous Airflow Roar (ZERO SIREN!)
      const nosSubOsc = ctx.createOscillator();
      nosSubOsc.type = 'sawtooth';
      nosSubOsc.frequency.value = 54;
      const nosSubFilter = ctx.createBiquadFilter();
      nosSubFilter.type = 'lowpass';
      nosSubFilter.frequency.value = 145;
      const nosSubGain = ctx.createGain();
      nosSubGain.gain.value = 0.0;
      nosSubOsc.connect(nosSubFilter);
      nosSubFilter.connect(nosSubGain);
      nosSubGain.connect(sfxGain);
      nosSubOsc.start();
      this.nosSubOsc = nosSubOsc;
      this.nosSubGain = nosSubGain;

      // Pressurized jet-exhaust broadband rush (low-mid pink noise)
      const nosAirSrc = ctx.createBufferSource();
      nosAirSrc.buffer = pinkBuf;
      nosAirSrc.loop = true;
      const nosAirFilter = ctx.createBiquadFilter();
      nosAirFilter.type = 'bandpass';
      nosAirFilter.frequency.value = 440;
      nosAirFilter.Q.value = 0.65;
      const nosAirGain = ctx.createGain();
      nosAirGain.gain.value = 0.0;
      nosAirSrc.connect(nosAirFilter);
      nosAirFilter.connect(nosAirGain);
      nosAirGain.connect(sfxGain);
      nosAirSrc.start();
      this.nosAirFilter = nosAirFilter;
      this.nosAirGain = nosAirGain;

      // Deep flame-crackling exhaust roar layer (filtered white/pink lowpass)
      const nosRoarSrc = ctx.createBufferSource();
      nosRoarSrc.buffer = pinkBuf;
      nosRoarSrc.loop = true;
      const nosRoarFilter = ctx.createBiquadFilter();
      nosRoarFilter.type = 'lowpass';
      nosRoarFilter.frequency.value = 260;
      nosRoarFilter.Q.value = 0.9;
      const nosRoarGain = ctx.createGain();
      nosRoarGain.gain.value = 0.0;
      nosRoarSrc.connect(nosRoarFilter);
      nosRoarFilter.connect(nosRoarGain);
      nosRoarGain.connect(sfxGain);
      nosRoarSrc.start();
      this.nosRoarFilter = nosRoarFilter;
      this.nosRoarGain = nosRoarGain;

      // 4. Soft Midnight Rain + Asphalt Rush (warm pink noise)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = pinkBuf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 950;
      rainFilter.Q.value = 0.55;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.035;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(sfxGain);
      rainSrc.start();
      this.rainGain = rainGain;

      // 5. Tire Brake-Slip Screech Layer
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = whiteBuf;
      tireSrc.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1320;
      tireFilter.Q.value = 6.5;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0.0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(sfxGain);
      tireSrc.start();
      this.tireScreechFilter = tireFilter;
      this.tireScreechGain = tireGain;

      // 6. Japanese Keishicho Police Two-Tone Siren
      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'sine';
      sirenOsc.frequency.value = 720;
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0.0;
      sirenOsc.connect(sirenGain);
      sirenGain.connect(sfxGain);
      sirenOsc.start();
      this.sirenOsc = sirenOsc;
      this.sirenGain = sirenGain;

      this.running = true;
      this.startMusicSequencer();
    } catch {
      // Audio unavailable
    }
  }

  private startMusicSequencer(): void {
    if (this.musicTimer !== null) return;
    // 132 BPM Midnight Wangan Synthwave groove
    const bassNotes = [
      46.25, 46.25, 92.5, 46.25, 46.25, 46.25, 92.5, 55.0,
      36.71, 36.71, 73.42, 36.71, 41.2, 41.2, 82.41, 41.2,
    ];
    const arpNotes = [
      369.99, 440.0, 554.37, 659.25, 554.37, 440.0, 369.99, 440.0,
      293.66, 369.99, 440.0, 587.33, 329.63, 415.3, 493.88, 659.25,
    ];
    const leadMelody = [
      739.99, 0, 659.25, 0, 554.37, 659.25, 739.99, 0,
      587.33, 0, 554.37, 493.88, 493.88, 0, 659.25, 0,
    ];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || this.musicMuted || this.ctx.state !== 'running') {
        return;
      }
      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;
      const bar = Math.floor(this.musicStep / 16) % 4;
      this.musicStep++;

      const activeScale = this.drivingActive ? 1.0 : 0.45;

      // 1. Punchy 80s Kick
      if (step % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(128, now);
        kick.frequency.exponentialRampToValueAtTime(36, now + 0.09);
        kGain.gain.setValueAtTime(0.36 * activeScale, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kGain);
        kGain.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.14);
      }

      // 2. Gated Snare
      if (this.drivingActive && (step === 4 || step === 12) && this.whiteNoiseBuffer) {
        const snare = this.ctx.createBufferSource();
        snare.buffer = this.whiteNoiseBuffer;
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.value = 1450;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.16, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        snare.connect(sf);
        sf.connect(sg);
        sg.connect(this.musicGain);
        snare.start(now);
        snare.stop(now + 0.12);
      }

      // 3. Soft Off-Beat Hat
      if (step % 2 === 1 && this.whiteNoiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.whiteNoiseBuffer;
        const hf = this.ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.value = 7200;
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime(0.045 * activeScale, now);
        hg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
        hat.connect(hf);
        hf.connect(hg);
        hg.connect(this.musicGain);
        hat.start(now);
        hat.stop(now + 0.038);
      }

      // 4. Rolling Analog Bassline
      const bassFreq = bassNotes[step];
      const bass = this.ctx.createOscillator();
      const bf = this.ctx.createBiquadFilter();
      const bg = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassFreq, now);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(this.inOverdrive ? 760 : 380 + this.currentSpeedRatio * 240, now);
      bf.frequency.exponentialRampToValueAtTime(140, now + 0.095);
      bg.gain.setValueAtTime(0.20 * activeScale, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
      bass.connect(bf);
      bf.connect(bg);
      bg.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.105);

      // 5. Warm Neon Arpeggio
      const arp = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      arp.type = 'triangle';
      const arpFreq = arpNotes[step] * (this.inOverdrive ? 1.0 : 0.5);
      arp.frequency.setValueAtTime(arpFreq, now);
      ag.gain.setValueAtTime(0.06 * activeScale, now);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      arp.connect(ag);
      ag.connect(this.musicGain);
      arp.start(now);
      arp.stop(now + 0.10);

      // 6. Arcade Lead Synth Hook
      if (this.drivingActive && bar >= 2) {
        const leadFreq = leadMelody[step];
        if (leadFreq > 0) {
          const lead = this.ctx.createOscillator();
          const lf = this.ctx.createBiquadFilter();
          const lg = this.ctx.createGain();
          lead.type = 'triangle';
          lead.frequency.setValueAtTime(leadFreq, now);
          lf.type = 'lowpass';
          lf.frequency.value = this.inOverdrive ? 3200 : 2100;
          lg.gain.setValueAtTime(0.085, now);
          lg.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
          lead.connect(lf);
          lf.connect(lg);
          lg.connect(this.musicGain);
          lead.start(now);
          lead.stop(now + 0.21);
        }
      }
    }, 114);
  }

  public setCarModel(model: PlayerCarModel): void {
    this.currentModel = model;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(muted ? 0 : 0.44, this.ctx.currentTime, 0.06);
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setDrivingActive(active: boolean): void {
    this.drivingActive = active;
    if (!this.ctx || !this.engineGain || !this.rainGain) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(active ? 0.16 : 0.0, now, 0.09);
    this.rainGain.gain.setTargetAtTime(active ? 0.055 : 0.02, now, 0.12);
    if (!active) {
      this.nosSubGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nosAirGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nosRoarGain?.gain.setTargetAtTime(0, now, 0.08);
      this.turboAirGain?.gain.setTargetAtTime(0, now, 0.08);
      this.tireScreechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  public updateEngine(
    rpm: number,
    isBoosting: boolean,
    hazardsOn: boolean,
    elapsedSec: number,
    options?: {
      speedKmh?: number;
      sirenOn?: boolean;
      inOverdrive?: boolean;
      isCockpit?: boolean;
      tireSlip?: number;
      turboBoostPsi?: number;
      isDrafting?: boolean;
    }
  ): void {
    if (
      !this.running ||
      !this.ctx ||
      !this.engineSubOsc ||
      !this.engineMainOsc ||
      !this.engineHarmOsc ||
      !this.engineGritOsc ||
      !this.engineLpf1 ||
      !this.engineLpf2
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const preset = PLAYER_CAR_PRESETS[this.currentModel] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
    const speedKmh = options?.speedKmh ?? 190;
    this.currentSpeedRatio = Math.max(0, Math.min(1, (speedKmh - 120) / 180));
    this.inOverdrive = Boolean(options?.inOverdrive);

    // Authentic per-engine firing character & exhaust timbre (warm mechanical harmonics, zero harsh drone!)
    let pitchScale = 1.0;
    let harmonicRatio = 1.5; // Inline-6 smooth firing 5th
    let pulseDiv = 3.0; // Firing-order roughness
    if (preset.engineType === 'rotary_13b') {
      pitchScale = 1.24; // High-revving 13B twin-rotor sing
      harmonicRatio = 2.0;
      pulseDiv = 2.0;
    } else if (preset.engineType === 'vtec_v6') {
      pitchScale = rpm > 6.1 ? 1.22 : 1.00; // Crisp VTEC cam lobe switchover!
      harmonicRatio = rpm > 6.1 ? 1.5 : 1.333;
      pulseDiv = 3.0;
    } else if (preset.engineType === '4age_i4') {
      pitchScale = 1.06;
      harmonicRatio = 2.0;
      pulseDiv = 2.0;
    } else if (preset.engineType === '4g63_turbo') {
      pitchScale = 0.86; // Deep rally 4G63 burble
      harmonicRatio = 1.333;
      pulseDiv = 2.0;
    } else if (preset.engineType === '2jz_i6') {
      pitchScale = 0.88; // Deep muscular 2JZ-GTE inline-6 growl
      harmonicRatio = 1.5;
      pulseDiv = 3.0;
    } else if (preset.engineType === 'f40_v8') {
      pitchScale = rpm > 5.8 ? 1.18 : 1.08; // Flat-plane twin-turbo V8 exotic wail
      harmonicRatio = 1.5;
      pulseDiv = 2.0;
    }

    // Combustion fundamental (30 Hz deep warm idle -> 136 Hz singing redline)
    const baseFreq = (30 + rpm * 10.6 + (isBoosting ? 10 : 0)) * pitchScale;
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineMainOsc.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineHarmOsc.frequency.setTargetAtTime(baseFreq * harmonicRatio, now, 0.035);
    this.engineGritOsc.frequency.setTargetAtTime(baseFreq * 1.006, now, 0.035);

    // Cylinder firing-order pulse modulation gives unmistakable internal-combustion throb
    if (this.enginePulseLfo && this.enginePulseDepth) {
      this.enginePulseLfo.frequency.setTargetAtTime(Math.max(10, baseFreq / pulseDiv), now, 0.04);
      this.enginePulseDepth.gain.setTargetAtTime(isBoosting ? 0.19 : 0.14 + Math.max(0, (4.2 - rpm) * 0.025), now, 0.05);
    }

    // Warm muffler & intake bark opening smoothly with RPM & turbo load
    const cabinDamp = options?.isCockpit ? 0.72 : 1.0;
    const psi = Math.max(0, options?.turboBoostPsi ?? (isBoosting ? 18 : 6));
    const cutoff = (240 + rpm * 74 + psi * 8.5 + (isBoosting ? 180 : 0)) * cabinDamp;
    this.engineLpf1.frequency.setTargetAtTime(cutoff, now, 0.045);
    this.engineLpf2.frequency.setTargetAtTime(cutoff * 1.55, now, 0.045);
    if (this.engineIntakeBpf) {
      this.engineIntakeBpf.frequency.setTargetAtTime((360 + rpm * 108 + psi * 11) * cabinDamp, now, 0.05);
    }

    // Warm Turbocharger Intake Air-Rush tied to live boost PSI (low-mid broadband, zero high-pitched whine!)
    if (this.turboAirFilter && this.turboAirGain) {
      const spoolNorm = Math.max(0, Math.min(1, (psi - 5) / 18));
      this.turboAirFilter.frequency.setTargetAtTime(520 + spoolNorm * 360, now, 0.07);
      this.turboAirGain.gain.setTargetAtTime(
        this.drivingActive ? spoolNorm * (options?.isCockpit ? 0.022 : 0.036) : 0,
        now,
        0.08
      );
    }

    // Pressurized NOS Afterburner: Deep Exhaust Rumble + Low-Mid Broadband Airflow Rush (ZERO high pitch!)
    if (this.nosSubOsc && this.nosSubGain && this.nosAirGain && this.nosAirFilter && this.nosRoarFilter && this.nosRoarGain) {
      const boostActive = this.drivingActive && isBoosting;
      this.nosSubOsc.frequency.setTargetAtTime(boostActive ? 48 + this.currentSpeedRatio * 14 : 40, now, 0.08);
      this.nosSubGain.gain.setTargetAtTime(boostActive ? 0.25 : 0.0, now, 0.05);
      this.nosAirFilter.frequency.setTargetAtTime(boostActive ? 280 + this.currentSpeedRatio * 200 : 180, now, 0.08);
      this.nosAirGain.gain.setTargetAtTime(boostActive ? 0.18 : 0.0, now, 0.05);
      this.nosRoarFilter.frequency.setTargetAtTime(boostActive ? 200 + this.currentSpeedRatio * 110 : 130, now, 0.08);
      this.nosRoarGain.gain.setTargetAtTime(boostActive ? 0.28 : 0.0, now, 0.05);
    }

    if (isBoosting && !this.lastBoostState && this.drivingActive) {
      this.playNosIgnition();
    } else if (!isBoosting && this.lastBoostState && this.drivingActive) {
      // Crisp JDM turbo wastegate BOV flutter + anti-lag crackle when lifting off boost!
      this.playTurboFlutter();
      this.playAntiLagPop(true);
    }
    this.lastBoostState = isBoosting;

    // Tire Slip / Hard Brake Screech
    if (this.tireScreechGain && this.tireScreechFilter) {
      const slip = Math.max(0, Math.min(1, options?.tireSlip ?? 0));
      this.tireScreechGain.gain.setTargetAtTime(
        this.drivingActive && slip > 0.12 ? slip * 0.085 : 0,
        now,
        0.04
      );
      this.tireScreechFilter.frequency.setTargetAtTime(1180 + slip * 480, now, 0.05);
    }

    // Japanese Police Two-Tone Siren
    if (this.sirenOsc && this.sirenGain) {
      const sirenActive = Boolean(options?.sirenOn) && this.drivingActive;
      this.sirenGain.gain.setTargetAtTime(sirenActive ? 0.11 : 0, now, 0.05);
      if (sirenActive) {
        const hi = Math.floor(elapsedSec * 2.2) % 2 === 0;
        this.sirenOsc.frequency.setTargetAtTime(hi ? 920 : 690, now, 0.03);
      }
    }

    // Subtle hazard flasher relay click
    if (hazardsOn && !this.muted && elapsedSec - this.lastHazardTick > 0.36) {
      this.lastHazardTick = elapsedSec;
      this.playClick(620, 0.015, 0.035);
    }
  }

  /** Authentic JDM exhaust anti-lag pop & crackle cluster on throttle lift / high-RPM shifts! */
  public playAntiLagPop(heavy = false): void {
    if (!this.ctx || !this.sfxGain || !this.whiteNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const pops = heavy ? 3 : 2;
    for (let i = 0; i < pops; i++) {
      const t = now + i * (0.055 + Math.random() * 0.035);
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(heavy ? 320 + Math.random() * 190 : 420 + Math.random() * 220, t);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      const peak = (heavy ? 0.34 : 0.22) * (1 - i * 0.22);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.075);
    }
  }

  /** Cop Siren EMP discharge wave (electric downward pulse + high-voltage crack) */
  public playEmpBlast(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  /** Cop Pit Ram Burst turbine surge */
  public playPitRamBurst(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.30);
  }

  /** Punchy Pressurized NOS Ignition: deep exhaust boom + pressurized gas burst (ZERO siren sweep!) */
  public playNosIgnition(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Deep chest-thumping exhaust ignition boom
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sawtooth';
    const subLp = this.ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(220, now);
    subLp.frequency.exponentialRampToValueAtTime(65, now + 0.24);
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    subG.gain.setValueAtTime(0.36, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(subLp);
    subLp.connect(subG);
    subG.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.28);

    // Pressurized nitrous purge valve burst (warm low-mid filtered rush — zero piercing screech!)
    if (this.pinkNoiseBuffer) {
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.pinkNoiseBuffer;
      const hf = this.ctx.createBiquadFilter();
      hf.type = 'bandpass';
      hf.frequency.setValueAtTime(640, now);
      hf.frequency.exponentialRampToValueAtTime(260, now + 0.26);
      hf.Q.value = 0.75;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.24, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      hiss.connect(hf);
      hf.connect(hg);
      hg.connect(this.sfxGain);
      hiss.start(now);
      hiss.stop(now + 0.30);
    }
  }

  /** Classic JDM turbo blow-off valve flutter ("stu-tu-tu") when coming off boost */
  private playTurboFlutter(): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const pulses = [0, 0.055, 0.115, 0.18];
    pulses.forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980 - idx * 140, now + offset);
      bp.Q.value = 2.0;
      const g = this.ctx.createGain();
      const amp = 0.095 * Math.pow(0.68, idx);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(amp, now + offset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.048);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(now + offset);
      src.stop(now + offset + 0.055);
    });
  }

  public playPassWhoosh(speedKmh: number, elapsedSec: number): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    if (elapsedSec - this.lastWhooshTime < 0.22) return;
    this.lastWhooshTime = elapsedSec;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const startFreq = 580 + Math.min(720, (speedKmh - 140) * 4);
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.22);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.25);
  }

  public playCloseCall(combo: number, isExtreme: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const basePitch = 520 + Math.min(10, combo) * 56 + (isExtreme ? 140 : 0);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(basePitch, now);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 1.5, now + 0.11);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playLaneCut(combo: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freq = 440 + Math.min(10, combo) * 50;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.setValueAtTime(freq * 1.25, now + 0.055);
    osc.frequency.setValueAtTime(freq * 1.5, now + 0.11);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /** Clean JDM Turbo Blow-Off Valve (BOV) flutter + warm exhaust shift pop */
  public playExhaustPop(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.08);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);

    if (this.pinkNoiseBuffer) {
      for (let pulse = 0; pulse < 3; pulse++) {
        const t = now + 0.02 + pulse * 0.052;
        const src = this.ctx.createBufferSource();
        src.buffer = this.pinkNoiseBuffer;
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1120 - pulse * 170;
        f.Q.value = 2.0;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.08 - pulse * 0.018, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
        src.connect(f);
        f.connect(g);
        g.connect(this.sfxGain);
        src.start(t);
        src.stop(t + 0.048);
      }
    }
  }

  public playSpeedTrapShutter(): void {
    if (!this.ctx || !this.sfxGain || !this.whiteNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.20, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.08);
  }

  public playThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(190, now);
    f.frequency.exponentialRampToValueAtTime(48, now + 1.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.4);
  }

  public playBustStinger(isBusted: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isBusted ? [523.25, 392.0, 261.63] : [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playHeliLockPing(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const tones = [1480, 1960];
    tones.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  public playRamImpact(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.18);
    gain.gain.setValueAtTime(0.34, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);

    if (this.whiteNoiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.whiteNoiseBuffer;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 1150;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      n.connect(nf);
      nf.connect(ng);
      ng.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.16);
    }
  }

  public playCollision(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.28);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.34);

    if (this.whiteNoiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.whiteNoiseBuffer;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 920;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.28, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      n.connect(nf);
      nf.connect(ng);
      ng.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.24);
    }
  }

  private playClick(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.engineSubOsc?.stop();
      this.engineMainOsc?.stop();
      this.engineHarmOsc?.stop();
      this.engineGritOsc?.stop();
      this.nosSubOsc?.stop();
      this.sirenOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.running = false;
  }
}
