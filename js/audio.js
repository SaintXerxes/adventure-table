// Plays a mix: one piece of music, any number of ambience loops, and effects.
import { AMBIENCE, LOOP_START, VARIANTS, isOwn } from './sounds.js';

const FADE = 1.2;
const file = path => new URL(`../sounds/${path}.mp3`, import.meta.url).href;

export class SoundPlayer {
  // getFile(id) gives the Blob of somebody's own sound, or null.
  constructor(getFile, on) {
    this.getFile = getFile; this.on = on;
    this.mix = null; this.volume = 0.8; this.muted = false;
    this.beds = new Map(); this.buffers = new Map(); this.music = null;
  }

  // Browsers only allow sound after a click or key press.
  wake() {
    if (!this.ctx) {
      const ctx = this.ctx = new AudioContext();
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const guard = ctx.createDynamicsCompressor(); // many sounds at once must not crackle
      guard.threshold.value = -8; guard.ratio.value = 8; guard.attack.value = 0.004;
      this.master.connect(guard).connect(ctx.destination);
      if (this.mix) this.apply(this.mix);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(volume, muted) {
    this.volume = volume; this.muted = muted;
    this.master?.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.05);
  }

  apply(mix) {
    this.mix = mix; this.since = performance.now();
    if (!this.ctx) return;
    this.applyMusic(mix);
    for (const [id, bed] of this.beds) if (!(id in mix.beds)) { this.beds.delete(id); this.fadeOut(bed); }
    for (const [id, volume] of Object.entries(mix.beds)) {
      if (this.beds.has(id)) this.glide(this.beds.get(id), volume); else this.startBed(id, volume);
    }
    for (const id of mix.load) this.buffer(id).catch(() => {});
    // Long sounds take much memory once unpacked; let go of what is not in use.
    for (const id of this.buffers.keys()) if (!(id in mix.beds) && !mix.load.includes(id) && (id in AMBIENCE || isOwn(id))) this.buffers.delete(id);
  }

  gain(volume) {
    const g = this.ctx.createGain(), now = this.ctx.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(volume * volume, now + FADE); // ears hear loudness, not amplitude
    g.connect(this.master);
    return g;
  }
  glide(item, volume) {
    if (item.volume === volume) return;
    item.volume = volume;
    if (!item.gain) return;
    const now = this.ctx.currentTime;
    item.gain.gain.cancelScheduledValues(now);
    item.gain.gain.setTargetAtTime(volume * volume, now, 0.08);
  }
  fadeOut(item) {
    item.over = true;
    if (!item.gain) return;
    const now = this.ctx.currentTime;
    item.gain.gain.cancelScheduledValues(now);
    item.gain.gain.setTargetAtTime(0, now, FADE / 4);
    setTimeout(() => { item.stop(); item.gain.disconnect(); }, FADE * 1500);
  }

  // ---- ambience and effects are unpacked in memory ----

  buffer(id, path = `ambience/${id}`) {
    if (!this.buffers.has(id)) {
      const loading = (async () => {
        const data = isOwn(id) ? await (await this.getFile(id))?.arrayBuffer() : await fetch(file(path)).then(r => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); });
        if (!data) throw new Error('missing');
        return this.ctx.decodeAudioData(data);
      })();
      this.buffers.set(id, loading);
      loading.catch(() => { if (this.buffers.get(id) === loading) this.buffers.delete(id); });
    }
    return this.buffers.get(id);
  }

  async startBed(id, volume) {
    const bed = { volume };
    this.beds.set(id, bed);
    let buffer;
    try { buffer = await this.buffer(id); }
    catch { if (this.beds.get(id) === bed) this.beds.delete(id); if (!bed.over) this.on.failed(id); return; }
    if (bed.over) return;
    const source = this.ctx.createBufferSource(), length = AMBIENCE[id]?.loop;
    source.buffer = buffer; source.loop = true;
    if (length && LOOP_START + length < buffer.duration) { source.loopStart = LOOP_START; source.loopEnd = LOOP_START + length; }
    bed.gain = this.gain(bed.volume);
    bed.stop = () => source.stop();
    source.connect(bed.gain);
    source.start(0, LOOP_START);
  }

  async effect(id, variant = 1) {
    if (!this.ctx) return;
    const asked = performance.now(), own = isOwn(id);
    if (!own && !(variant >= 1 && variant <= VARIANTS[id])) return;
    let buffer;
    try { buffer = await this.buffer(own ? id : `${id}-${variant}`, `effects/${id}-${variant}`); } catch { this.on.failed(id); return; }
    if (performance.now() - asked > 3000) return; // the moment has passed
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
    this.played = (this.played ?? 0) + 1;
  }

  // ---- music can be an hour long, so it is streamed instead ----

  async applyMusic({ music, musicVolume }) {
    const now = this.music;
    if (now && (!music || now.id !== music.id || now.turn !== music.turn)) { this.music = null; this.fadeOut(now); }
    if (!music) return;
    if (this.music) {
      this.glide(this.music, musicVolume);
      if (this.music.paused !== music.paused) { this.music.paused = music.paused; this.playOrPause(this.music); }
      return;
    }
    const track = this.music = { id: music.id, turn: music.turn, paused: music.paused, volume: musicVolume };
    const since = this.since;
    let url = file(`music/${music.id}`), blob = null;
    if (isOwn(music.id)) {
      blob = await this.getFile(music.id).catch(() => null);
      if (track.over) return;
      if (!blob) { this.music = null; this.on.failed(music.id); return; }
      url = URL.createObjectURL(blob);
    }
    const audio = track.audio = new Audio();
    audio.src = url;
    // Whoever comes later joins at the same place.
    const late = music.at + (music.paused ? 0 : (performance.now() - since) / 1000);
    if (late > 0.5) audio.currentTime = late;
    track.gain = this.gain(track.volume);
    this.ctx.createMediaElementSource(audio).connect(track.gain);
    track.stop = () => { audio.pause(); audio.removeAttribute('src'); audio.load(); if (blob) URL.revokeObjectURL(url); };
    audio.onended = () => { if (this.music === track) this.on.ended(); };
    audio.onerror = () => { if (this.music === track) { this.music = null; this.on.failed(music.id); } };
    this.playOrPause(track);
  }
  playOrPause(track) {
    if (!track.audio) return;
    if (track.paused) track.audio.pause(); else track.audio.play().catch(() => {});
  }
  position() { return this.music?.audio?.currentTime ?? 0; }
}
