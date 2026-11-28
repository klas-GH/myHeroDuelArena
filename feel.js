/* myHeroDuelArena: GAME FEEL
 *
 * Everything that makes the game feel like something rather than a diagram:
 *   - a synthesized sound engine (no audio files: every sound is built from
 *     oscillators and filtered noise with the Web Audio API),
 *   - impact effects: screen shake, camera punch, flashes, sparks, dust,
 *   - big announcements (turns, rounds, victory and defeat),
 *   - small hover cards, and a mood (lighting and ambience) for each map.
 *
 * It knows nothing about the rules. The game calls it, and the game still runs
 * (silently and plainly) if this file is missing, so the rules and their tests
 * never depend on it. The sound engine and the effects can be tested on their
 * own: see regression.js, section 107 on.
 */
(function (root) {
  "use strict";

  var doc = root.document || null;
  var Feel = {};
  var STORAGE_KEY = "heroDuelArena.feel";

  /* ------------------------------------------------------------ preferences */

  var prefs = { sfx: true, ambience: true, music: true, volume: 0.7 };

  function loadPrefs() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (typeof saved.sfx === "boolean") prefs.sfx = saved.sfx;
      if (typeof saved.ambience === "boolean") prefs.ambience = saved.ambience;
      if (typeof saved.music === "boolean") prefs.music = saved.music;
      if (typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1) prefs.volume = saved.volume;
    } catch (e) { /* storage may be unavailable: the defaults do */ }
  }

  function savePrefs() {
    try {
      if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (e) { /* ignore */ }
  }

  Feel.getPrefs = function () {
    return { sfx: prefs.sfx, ambience: prefs.ambience, music: prefs.music, volume: prefs.volume };
  };

  /* ---------------------------------------------------------------- audio core */

  var factory = null;          // a test can supply its own AudioContext
  var ctx = null;
  var master = null;
  var sfxBus = null;
  var ambBus = null;
  var musicBus = null;
  var noiseBuf = null;
  var lastPlayed = {};
  var voices = 0;
  var MAX_VOICES = 36;
  var sfxLog = [];             // the last sounds asked for (for the tests)

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }

  Feel._setAudioContextFactory = function (f) { factory = f; ctx = null; master = null; };

  function ensureAudio() {
    if (ctx) return ctx;
    var C = factory || root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    try {
      ctx = (typeof C === "function" && C.prototype) ? new C() : C();
    } catch (e) { ctx = null; return null; }
    try {
      master = ctx.createGain();
      master.gain.value = prefs.volume;
      var tail = master;
      if (ctx.createDynamicsCompressor) {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
        comp.attack.value = 0.004; comp.release.value = 0.18;
        master.connect(comp);
        tail = comp;
      }
      tail.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 2.2;   /* make-up gain: the sounds are built quiet so they never clip */
       sfxBus.connect(master);
      ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
      var rate = ctx.sampleRate || 44100;
      noiseBuf = ctx.createBuffer(1, rate * 2, rate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; return null; }
    return ctx;
  }

  /* Browsers only let sound start after a click or a key: this is called from one. */
  Feel.unlock = function () {
    var c = ensureAudio();
    if (c && c.state === "suspended" && c.resume) { try { c.resume(); } catch (e) { /* ignore */ } }
    if (c && prefs.ambience && !ambience.running) Feel.startAmbience();
    return !!c;
  };

  /* One oscillator with an envelope, an optional filter and an optional pan. */
  function osc(type, f0, f1, t, dur, vol, o) {
    o = o || {};
    var node = ctx.createOscillator();
    node.type = type;
    node.frequency.setValueAtTime(Math.max(f0, 1), t);
    if (f1 && f1 !== f0) node.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    if (o.detune) node.detune.value = o.detune;
    var g = ctx.createGain();
    var att = o.att || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, att + 0.01));
    node.connect(g);
    var out = g;
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter.type; f.frequency.value = o.filter.f; if (o.filter.q) f.Q.value = o.filter.q;
      g.connect(f); out = f;
    }
    route(out, o);
    node.start(t);
    node.stop(t + dur + 0.05);
    voices++;
    node.onended = function () { voices = Math.max(0, voices - 1); };
    return node;
  }

  /* A burst of filtered noise: whooshes, thuds, scrapes, clicks. */
  function noise(t, dur, vol, o) {
    o = o || {};
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var g = ctx.createGain();
    var att = o.att || 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, att + 0.01));
    var f = ctx.createBiquadFilter();
    f.type = o.type || "lowpass";
    f.frequency.setValueAtTime(Math.max(o.f0 || 800, 20), t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(o.f1, 20), t + dur);
    f.Q.value = o.q || 0.7;
    src.connect(f); f.connect(g);
    route(g, o);
    src.start(t, Math.random() * 1.4, dur + 0.05);
    voices++;
    src.onended = function () { voices = Math.max(0, voices - 1); };
    return src;
  }

  function route(out, o) {
    var bus = o.bus || sfxBus;
    if (o.pan !== undefined && ctx.createStereoPanner) {
      var p = ctx.createStereoPanner();
      p.pan.value = clamp(o.pan, -1, 1);
      out.connect(p); p.connect(bus);
    } else {
      out.connect(bus);
    }
  }

  /* A brass-like note: two detuned saws through a filter that opens, with a slow wobble. */
  function brass(freq, t, dur, vol, o) {
    o = o || {};
    var open = o.open || 2600;
    osc("sawtooth", freq, freq, t, dur, vol, { att: 0.05, filter: { type: "lowpass", f: open, q: 1.2 }, pan: o.pan });
    osc("sawtooth", freq * 1.004, freq * 1.004, t, dur, vol * 0.7, { att: 0.06, filter: { type: "lowpass", f: open * 0.7, q: 0.8 }, detune: 7, pan: o.pan });
    osc("square", freq * 0.5, freq * 0.5, t, dur, vol * 0.35, { att: 0.07, filter: { type: "lowpass", f: 700 }, pan: o.pan });
  }

  /* A struck piece of metal: inharmonic partials that ring and fade. */
  function ring(base, t, dur, vol, o) {
    var partials = [1, 2.76, 5.4, 8.93];
    for (var i = 0; i < partials.length; i++) {
      var f = base * partials[i];
      osc("sine", f, f * 0.985, t, dur / (1 + i * 0.7), vol / (1 + i * 0.9), { att: 0.002, pan: o && o.pan });
    }
    noise(t, 0.03, vol * 1.1, { type: "highpass", f0: 3200, pan: o && o.pan });
  }

  function thump(t, vol, o) {
    osc("sine", 130, 42, t, 0.2, vol, { att: 0.003, pan: o && o.pan });
    noise(t, 0.12, vol * 0.7, { type: "lowpass", f0: 600, f1: 220, pan: o && o.pan });
  }

  var NOTE = { G2: 98, A2: 110, C3: 130.8, D3: 146.8, E3: 164.8, G3: 196, A3: 220, C4: 261.6, D4: 293.7, E4: 329.6, G4: 392, A4: 440, C5: 523.3, E5: 659.3, G5: 784 };

  /* ---------------------------------------------------------------- the sounds */

  var SOUNDS = {
    click: function (t, o) { osc("triangle", 880, 620, t, 0.05, 0.16, o); },
    select: function (t, o) { osc("sine", 520, 780, t, 0.09, 0.10, o); osc("sine", 780, 1040, t + 0.05, 0.08, 0.06, o); },
    deny: function (t, o) { osc("square", 170, 120, t, 0.14, 0.12, { filter: { type: "lowpass", f: 500 }, pan: o.pan }); },

    /* movement */
    step_foot: function (t, o) {
      for (var i = 0; i < 3; i++) {
        noise(t + i * 0.11, 0.07, 0.13, { type: "lowpass", f0: 520, f1: 280, pan: o.pan });
        osc("triangle", 95, 70, t + i * 0.11, 0.06, 0.07, { pan: o.pan });
      }
      noise(t + 0.02, 0.18, 0.03, { type: "highpass", f0: 5500, pan: o.pan });      // the jingle of armour
    },
    step_horse: function (t, o) {
      var beats = [0, 0.09, 0.19, 0.32, 0.41, 0.51];
      for (var i = 0; i < beats.length; i++) {
        noise(t + beats[i], 0.06, 0.15, { type: "bandpass", f0: 900, f1: 520, q: 3.5, pan: o.pan });
        osc("sine", 150, 90, t + beats[i], 0.07, 0.10, { pan: o.pan });
      }
    },
    step_wheels: function (t, o) {
      noise(t, 0.5, 0.2, { type: "lowpass", f0: 190, f1: 130, att: 0.05, pan: o.pan });
      osc("sawtooth", 170, 140, t, 0.38, 0.03, { att: 0.05, filter: { type: "lowpass", f: 600 }, pan: o.pan });
      noise(t + 0.15, 0.04, 0.08, { type: "bandpass", f0: 700, q: 2, pan: o.pan });
      noise(t + 0.32, 0.04, 0.08, { type: "bandpass", f0: 700, q: 2, pan: o.pan });
    },

    /* blows */
    swing: function (t, o) { noise(t, 0.16, 0.26, { type: "bandpass", f0: 700, f1: 2600, q: 1.2, att: 0.03, pan: o.pan }); },
    clash: function (t, o) { ring(rand(480, 560), t, 0.5, 0.20, o); },
    thud: function (t, o) { thump(t, 0.30, o); },
    heavy_hit: function (t, o) {
      thump(t, 0.46, o);
      noise(t, 0.06, 0.24, { type: "bandpass", f0: 1800, q: 1.5, pan: o.pan });
      osc("sawtooth", 90, 40, t, 0.22, 0.18, { filter: { type: "lowpass", f: 400 }, pan: o.pan });
      ring(rand(300, 360), t, 0.4, 0.10, o);
    },
    riposte: function (t, o) { ring(rand(620, 700), t, 0.35, 0.16, o); noise(t, 0.1, 0.08, { type: "bandpass", f0: 1400, f1: 3000, q: 1.5, pan: o.pan }); },
    brace: function (t, o) {
      osc("square", 130, 70, t, 0.16, 0.10, { filter: { type: "lowpass", f: 500 }, pan: o.pan });
      ring(rand(380, 420), t + 0.02, 0.3, 0.08, o);
    },

    /* bows and engines */
    bow_draw: function (t, o) {
      noise(t, 0.28, 0.14, { type: "bandpass", f0: 400, f1: 900, q: 6, att: 0.05, pan: o.pan });
      osc("sawtooth", 140, 210, t, 0.28, 0.05, { att: 0.06, filter: { type: "lowpass", f: 500 }, pan: o.pan });
    },
    bow_release: function (t, o) {
      osc("triangle", 360, 150, t, 0.22, 0.20, { pan: o.pan });
      noise(t, 0.05, 0.10, { type: "highpass", f0: 2000, pan: o.pan });
    },
    arrow_whoosh: function (t, o) { noise(t, 0.30, 0.16, { type: "bandpass", f0: 1400, f1: 3200, q: 2, att: 0.06, pan: o.pan }); },
    arrow_hit: function (t, o) {
      osc("triangle", 220, 110, t, 0.12, 0.22, { pan: o.pan });
      noise(t, 0.07, 0.20, { type: "lowpass", f0: 900, f1: 400, pan: o.pan });
    },
    ballista_wind: function (t, o) {
      osc("sawtooth", 90, 130, t, 0.5, 0.05, { att: 0.08, filter: { type: "lowpass", f: 400 }, pan: o.pan });
      for (var i = 0; i < 3; i++) noise(t + 0.1 + i * 0.12, 0.025, 0.10, { type: "highpass", f0: 2400, pan: o.pan });
    },
    ballista_fire: function (t, o) {
      osc("sine", 140, 38, t, 0.4, 0.50, { att: 0.003, pan: o.pan });
      noise(t, 0.18, 0.35, { type: "lowpass", f0: 1200, f1: 300, pan: o.pan });
      osc("square", 900, 200, t, 0.05, 0.14, { pan: o.pan });
    },
    bolt_hit: function (t, o) { SOUNDS.heavy_hit(t, o); },
    /* A MAX HIT (v1.13.1): the weight of a heavy blow, a bright ring and a rising sparkle. */
    crit: function (t, o) {
      SOUNDS.heavy_hit(t, o);
      ring(rand(860, 960), t, 0.8, 0.16, o);
      var sparkle = [1319, 1568, 1976, 2637];
      for (var i = 0; i < sparkle.length; i++) osc("sine", sparkle[i], sparkle[i], t + 0.04 + i * 0.05, 0.4, 0.065, { att: 0.005, pan: o.pan });
      noise(t, 0.35, 0.05, { type: "highpass", f0: 7000, att: 0.06, pan: o.pan });
    },

    /* things that happen to the army */
    death: function (t, o) {
      osc("sawtooth", 220, 60, t, 0.5, 0.20, { att: 0.01, filter: { type: "lowpass", f: 900 }, pan: o.pan });
      noise(t, 0.35, 0.20, { type: "lowpass", f0: 500, f1: 150, pan: o.pan });
      for (var i = 0; i < 4; i++) ring(rand(900, 1700), t + rand(0.05, 0.32), 0.12, 0.05, o);   // armour clattering down
    },
    ability: function (t, o) {
      var notes = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2];
      for (var i = 0; i < notes.length; i++) osc("sine", notes[i], notes[i], t + i * 0.06, 0.28, 0.10, { att: 0.01, pan: o.pan });
      noise(t, 0.4, 0.04, { type: "highpass", f0: 6000, att: 0.1, pan: o.pan });
    },
    levelup: function (t, o) {
      var seq = [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5];
      for (var i = 0; i < seq.length; i++) brass(seq[i], t + i * 0.13, i === 3 ? 0.7 : 0.2, 0.08, { open: 3200 });
      for (var j = 0; j < 5; j++) osc("sine", rand(1800, 3600), 0, t + 0.3 + j * 0.07, 0.25, 0.04, { att: 0.005 });
    },

    /* the flow of the battle */
    horn_player: function (t, o) { brass(NOTE.G3, t, 0.3, 0.09); brass(NOTE.C4, t + 0.28, 0.5, 0.09); },
    horn_enemy: function (t, o) { brass(NOTE.D3, t, 0.35, 0.09, { open: 1800 }); brass(NOTE.A2, t + 0.3, 0.55, 0.09, { open: 1500 }); },
    round: function (t, o) {
      var parts = [1, 1.6, 2.1, 3.0];
      for (var i = 0; i < parts.length; i++) osc("sine", 196 * parts[i], 196 * parts[i] * 0.995, t, 1.4 / (1 + i * 0.6), 0.09 / (1 + i * 0.7), { att: 0.01 });
    },
    alarm: function (t, o) { for (var i = 0; i < 3; i++) brass(NOTE.A3, t + i * 0.22, 0.14, 0.08, { open: 2200 }); thump(t, 0.3); },
    victory: function (t, o) {
      var seq = [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5, NOTE.G4, NOTE.C5, NOTE.E5];
      for (var i = 0; i < seq.length; i++) brass(seq[i], t + i * 0.16, i === seq.length - 1 ? 1.1 : 0.2, 0.062, { open: 3400 });
      brass(NOTE.C4, t + 0.96, 1.1, 0.045); brass(NOTE.G4, t + 0.96, 1.1, 0.045);
      thump(t + 0.96, 0.3);
    },
    defeat: function (t, o) {
      brass(NOTE.E3, t, 0.5, 0.06, { open: 1400 });
      brass(NOTE.C3, t + 0.5, 0.5, 0.06, { open: 1300 });
      brass(NOTE.A2, t + 1.0, 1.4, 0.07, { open: 1100 });
      thump(t + 1.0, 0.4);
    },
    drum: function (t, o) { thump(t, 0.35); }
  };

  Feel.SOUND_NAMES = Object.keys(SOUNDS);

  /* ---------------------------------------------------------------- playing sounds */

  var MIN_GAP = {                     // the same sound is not stacked on itself closer than this (ms)
    step_foot: 120, step_horse: 120, step_wheels: 120, thud: 45, clash: 45, swing: 60,
    arrow_whoosh: 80, arrow_hit: 45, click: 30, select: 30
  };

  /* name: one of SOUND_NAMES. opts: { x: 0..1 across the field (pans the sound) }. */
  Feel.sfx = function (name, opts) {
    opts = opts || {};
    sfxLog.push(name);
    if (sfxLog.length > 200) sfxLog.shift();
    if (!prefs.sfx || !SOUNDS[name]) return false;
    var c = ensureAudio();
    /* Until the browser has allowed audio (a click), sounds are dropped rather than queued up and let off in a burst. */
    if (!c || c.state === "suspended") return false;
    var now = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
    var gap = MIN_GAP[name] || 0;
    if (gap && lastPlayed[name] && now - lastPlayed[name] < gap) return false;
    if (voices > MAX_VOICES) return false;
    lastPlayed[name] = now;
    try {
      var o = { pan: opts.x === undefined ? undefined : clamp((opts.x - 0.5) * 1.4, -0.8, 0.8) };
      SOUNDS[name](c.currentTime + (opts.delay || 0.001), o);
      return true;
    } catch (e) { return false; }
  };

  Feel._particleCount = function () { return liveParticles; };
  Feel.getSfxLog = function () { return sfxLog.slice(); };
  Feel.clearSfxLog = function () { sfxLog.length = 0; };

  /* -------------------------------------------------------------- the ambience */

  var MOODS = {
    noon:     { wind: 0.045, birds: 0.5 },
    morning:  { wind: 0.035, birds: 0.95 },
    overcast: { wind: 0.085, birds: 0.0 },
    sunset:   { wind: 0.04, birds: 0.22 }
  };
  var ambience = { running: false, nodes: [], timer: null, mood: "noon", gain: null };

  function chirp(t, base, pan) {
    var n = 2 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      var f = base * rand(0.9, 1.15);
      osc("sine", f, f * rand(1.15, 1.5), t + i * 0.09, 0.07, 0.035, { att: 0.01, bus: ambBus, pan: pan });
    }
  }

  Feel.startAmbience = function () {
    if (ambience.running || !prefs.ambience) return;
    var c = ensureAudio();
    if (!c) return;
    ambience.running = true;
    try {
      var src = c.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      var lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520; lp.Q.value = 0.9;
      var gain = c.createGain(); gain.gain.value = (MOODS[ambience.mood] || MOODS.noon).wind;
      var lfo = c.createOscillator(); lfo.frequency.value = 0.12;
      var lfoGain = c.createGain(); lfoGain.gain.value = 260;
      lfo.connect(lfoGain); lfoGain.connect(lp.frequency);
      src.connect(lp); lp.connect(gain); gain.connect(ambBus);
      src.start(); lfo.start();
      ambience.nodes = [src, lfo];
      ambience.gain = gain;
    } catch (e) { /* ambience is a luxury */ }
    var schedule = function () {
      if (!ambience.running) return;
      var m = MOODS[ambience.mood] || MOODS.noon;
      if (ctx && Math.random() < m.birds) chirp(ctx.currentTime + 0.01, rand(2400, 4200), rand(-0.7, 0.7));
      ambience.timer = setTimeout(schedule, rand(2500, 7000) / Math.max(0.25, m.birds || 0.25));
    };
    ambience.timer = setTimeout(schedule, 1800);
  };

  Feel.stopAmbience = function () {
    ambience.running = false;
    if (ambience.timer) { clearTimeout(ambience.timer); ambience.timer = null; }
    for (var i = 0; i < ambience.nodes.length; i++) { try { ambience.nodes[i].stop(); } catch (e) { /* ignore */ } }
    ambience.nodes = [];
    ambience.gain = null;
  };


  /* ------------------------------------------------------------ the soundtrack
   *
   * A quiet score for the duel, composed on the spot: a slow pad in a minor key,
   * a soft bass, taiko-like drums and a few plucked notes through an echo. It is
   * meant to sit far behind the fighting. Eight bars (Am F C G Am F G Am), forever.
   * The drums grow with the intensity (sudden death sets it to the top).
   */
  var BPM = 74, BEAT = 60 / BPM;
  var CHORDS = [
    [45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62],
    [45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62], [45, 52, 57, 60, 64]
  ];
  var PENTA = [57, 60, 62, 64, 67, 69, 72];            // A minor pentatonic, A3 up
  var music = { running: false, timer: null, nextTime: 0, bar: 0, intensity: 0.45, echo: null, lastNote: 3 };

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function musicEcho() {
    if (music.echo) return music.echo;
    var input = ctx.createGain();
    input.connect(musicBus);
    if (ctx.createDelay) {
      var delay = ctx.createDelay(2.0); delay.delayTime.value = BEAT * 0.75;
      var fb = ctx.createGain(); fb.gain.value = 0.38;
      var wet = ctx.createGain(); wet.gain.value = 0.34;
      var tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 1800;
      input.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet); wet.connect(musicBus);
    }
    music.echo = input;
    return input;
  }

  function scheduleBar(t0, bar) {
    var chord = CHORDS[bar % CHORDS.length];
    var dur = BEAT * 4;
    var level = 0.5 + 0.5 * music.intensity;
    // the pad: the upper notes of the chord, two detuned voices each, breathing in and out
    for (var i = 1; i < chord.length; i++) {
      var f = mtof(chord[i]);
      osc("sawtooth", f, f, t0, dur + 1.2, 0.011 * level, { att: 1.3, bus: musicBus, filter: { type: "lowpass", f: 780 + 500 * music.intensity, q: 0.6 } });
      osc("triangle", f * 1.003, f * 1.003, t0, dur + 1.2, 0.016 * level, { att: 1.5, bus: musicBus, detune: 6 });
    }
    // the bass
    osc("sine", mtof(chord[0]), mtof(chord[0]), t0, BEAT * 1.9, 0.085, { att: 0.03, bus: musicBus });
    osc("sine", mtof(chord[0]) * 2, mtof(chord[0]) * 2, t0, BEAT * 1.2, 0.02, { att: 0.03, bus: musicBus });
    if (music.intensity > 0.3) osc("sine", mtof(chord[0] + (bar % 2 ? 7 : 0)), mtof(chord[0] + (bar % 2 ? 7 : 0)), t0 + BEAT * 2.5, BEAT * 1.2, 0.05, { att: 0.03, bus: musicBus });
    // the drums: heavy on the one, light on the three, ghost notes when the fight is hot
    function drum(t, v) {
      osc("sine", 118, 44, t, 0.32, v, { att: 0.004, bus: musicBus });
      noise(t, 0.16, v * 0.55, { type: "lowpass", f0: 420, f1: 160, bus: musicBus });
    }
    drum(t0, 0.15 * level);
    drum(t0 + BEAT * 2, 0.085 * level);
    if (music.intensity > 0.6) { drum(t0 + BEAT * 1.5, 0.05 * level); drum(t0 + BEAT * 3.5, 0.06 * level); }
    if (bar % 4 === 3) { drum(t0 + BEAT * 3, 0.07 * level); drum(t0 + BEAT * 3.5, 0.08 * level); }
    // a few plucked notes, wandering up and down the scale through the echo
    var echo = musicEcho();
    var beats = [0.5, 1, 1.5, 2.5, 3, 3.5];
    for (var b = 0; b < beats.length; b++) {
      if (Math.random() > 0.34 + 0.12 * music.intensity) continue;
      music.lastNote = clamp(music.lastNote + (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.3 ? 2 : 1), 0, PENTA.length - 1);
      var nf = mtof(PENTA[music.lastNote]);
      var tn = t0 + beats[b] * BEAT;
      osc("triangle", nf, nf, tn, 1.3, 0.03, { att: 0.01, bus: echo });
      osc("sine", nf * 2, nf * 2, tn, 0.6, 0.012, { att: 0.01, bus: echo });
    }
  }

  function musicTick() {
    if (!music.running || !ctx) return;
    while (music.nextTime < ctx.currentTime + 1.4) {
      scheduleBar(music.nextTime, music.bar);
      music.nextTime += BEAT * 4;
      music.bar++;
    }
  }

  Feel.startMusic = function () {
    if (music.running || !prefs.music) return false;
    var c = ensureAudio();
    if (!c || !musicBus) return false;
    music.running = true;
    music.bar = 0;
    music.nextTime = c.currentTime + 0.15;
    var g = musicBus.gain;
    g.cancelScheduledValues ? g.cancelScheduledValues(c.currentTime) : 0;
    g.setValueAtTime(g.value || 0.0001, c.currentTime);
    g.linearRampToValueAtTime(0.75, c.currentTime + 2.5);
    musicTick();
    music.timer = setInterval(musicTick, 250);
    return true;
  };

  Feel.stopMusic = function (fade) {
    if (!music.running) return;
    music.running = false;
    if (music.timer) { clearInterval(music.timer); music.timer = null; }
    if (ctx && musicBus) {
      var g = musicBus.gain, t = ctx.currentTime, f = fade === undefined ? 1.6 : fade;
      g.cancelScheduledValues ? g.cancelScheduledValues(t) : 0;
      g.setValueAtTime(g.value || 0.0001, t);
      g.linearRampToValueAtTime(0.0001, t + f);
    }
  };

  /* For the tests: lay `bars` bars of the score on a (possibly offline) context, from time zero. */
  Feel._scheduleMusicForTest = function (bars) {
    var c = ensureAudio();
    if (!c) return false;
    musicBus.gain.value = 0.9;
    music.running = true; music.bar = 0;
    for (var i = 0; i < bars; i++) scheduleBar(0.05 + i * BEAT * 4, i);
    music.running = false;
    return true;
  };
  Feel._beatSeconds = BEAT;

  Feel.setMusicIntensity = function (v) { music.intensity = clamp(Number(v) || 0, 0, 1); };
  Feel.isMusicPlaying = function () { return music.running; };
  Feel.setMusic = function (on) {
    prefs.music = !!on;
    if (!on) Feel.stopMusic(0.8);
    savePrefs(); refreshSoundControl();
  };

  /* ------------------------------------------------------------------ settings */

  Feel.setVolume = function (v) {
    prefs.volume = clamp(Number(v) || 0, 0, 1);
    if (master) master.gain.value = prefs.volume;
    savePrefs(); refreshSoundControl();
  };
  Feel.setSfx = function (on) { prefs.sfx = !!on; savePrefs(); refreshSoundControl(); };
  Feel.setAmbience = function (on) {
    prefs.ambience = !!on;
    if (!on) Feel.stopAmbience(); else if (ctx) Feel.startAmbience();
    savePrefs(); refreshSoundControl();
  };
  Feel.isSilent = function () { return !prefs.sfx && !prefs.ambience && !prefs.music; };

  /* ----------------------------------------------------------------- the field */

  var field = null;        // the battlefield element
  var layer = null;        // where particles and announcements live
  var cardEl = null;
  var maxParticles = 140;
  var liveParticles = 0;

  function reducedMotion() {
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }

  function el(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  Feel.init = function (fieldEl) {
    loadPrefs();
    if (!doc || !fieldEl) return false;
    field = fieldEl;
    layer = el("div", "fx-layer", field);
    layer.setAttribute("aria-hidden", "true");
    var unlock = function () {
      Feel.unlock();
      doc.removeEventListener("pointerdown", unlock, true);
      doc.removeEventListener("keydown", unlock, true);
    };
    doc.addEventListener("pointerdown", unlock, true);
    doc.addEventListener("keydown", unlock, true);
    /* A hidden tab is silent: nothing plays to nobody, and the music picks up where it was. */
    doc.addEventListener("visibilitychange", function () {
      if (!ctx) return;
      try {
        if (doc.hidden) { if (ctx.suspend) ctx.suspend(); }
        else if (ctx.resume) ctx.resume();
      } catch (e) { /* ignore */ }
    });
    return true;
  };

  function animate(node, frames, opts, done) {
    if (node.animate) {
      var a = node.animate(frames, opts);
      a.onfinish = done;
      a.oncancel = done;
    } else {
      done();
    }
  }

  /* Shake the whole field. power 0..1. */
  Feel.shake = function (power) {
    if (!field || reducedMotion() || !field.animate) return;
    var p = clamp(power, 0, 1);
    if (p < 0.05) return;
    var amp = 2 + p * 9, frames = [], n = 7;
    for (var i = 0; i < n; i++) {
      var k = 1 - i / n;
      frames.push({ transform: "translate(" + (rand(-1, 1) * amp * k).toFixed(1) + "px," + (rand(-1, 1) * amp * k).toFixed(1) + "px) scale(" + (1.012 + 0.012 * p * k).toFixed(4) + ")" });
    }
    frames.push({ transform: "none" });
    try { field.animate(frames, { duration: 200 + p * 260, easing: "ease-out" }); } catch (e) { /* ignore */ }
  };

  /* A quick push in toward a point: the camera lurching at a heavy blow. */
  Feel.punch = function (x, y, scale) {
    if (!field || reducedMotion() || !field.animate) return;
    try {
      field.animate([
        { transform: "scale(1)", transformOrigin: x + "px " + y + "px" },
        { transform: "scale(" + (scale || 1.03) + ")", transformOrigin: x + "px " + y + "px", offset: 0.3 },
        { transform: "scale(1)", transformOrigin: x + "px " + y + "px" }
      ], { duration: 260, easing: "ease-out" });
    } catch (e) { /* ignore */ }
  };

  Feel.flash = function (color, alpha, ms) {
    if (!layer || reducedMotion()) return;
    var f = el("div", "fx-flash", layer);
    f.style.background = color || "#fff";
    animate(f, [{ opacity: alpha === undefined ? 0.3 : alpha }, { opacity: 0 }], { duration: ms || 140, easing: "ease-out" }, function () { f.remove(); });
  };

  /* Particles. kind: spark | clang | dust | chips | ring. x, y are pixels within the field. */
  Feel.burst = function (kind, x, y, count) {
    if (!layer || reducedMotion()) return;
    var n = count || ({ spark: 9, clang: 12, dust: 8, chips: 6, ring: 1 }[kind] || 6);
    for (var i = 0; i < n; i++) {
      if (liveParticles >= maxParticles) return;
      var p = el("div", "fx-p fx-" + kind, layer);
      var size, dx, dy, dur, grow = 1, spin = 0;
      if (kind === "dust") {
        size = rand(14, 30); dx = rand(-34, 34); dy = rand(-40, -10); dur = rand(520, 900); grow = rand(1.6, 2.4);
      } else if (kind === "chips") {
        size = rand(3, 6); dx = rand(-60, 60); dy = rand(-70, 10); dur = rand(420, 700); spin = rand(-360, 360);
      } else if (kind === "ring") {
        size = 18; dx = 0; dy = 0; dur = 320; grow = 4.5;
      } else {
        size = rand(2, 4.5); var a = rand(0, Math.PI * 2), sp = rand(30, kind === "clang" ? 130 : 95);
        dx = Math.cos(a) * sp; dy = Math.sin(a) * sp - 20; dur = rand(260, 480);
      }
      p.style.width = p.style.height = size + "px";
      p.style.left = (x - size / 2) + "px";
      p.style.top = (y - size / 2) + "px";
      liveParticles++;
      (function (node, ddx, ddy, dd, gg, ss, kk) {
        animate(node, [
          { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: kk === "dust" ? 0.5 : 1 },
          { transform: "translate(" + ddx + "px," + (ddy + (kk === "spark" || kk === "clang" || kk === "chips" ? 26 : 0)) + "px) scale(" + gg + ") rotate(" + ss + "deg)", opacity: 0 }
        ], { duration: dd, easing: "cubic-bezier(.2,.7,.3,1)" }, function () { liveParticles = Math.max(0, liveParticles - 1); node.remove(); });
      })(p, dx, dy, dur, grow, spin, kind);
    }
  };

  /* A short word that pops up where something happened and drifts away: "MAX HIT!". */
  Feel.splash = function (text, x, y, ms) {
    if (!layer) return null;
    var sp = el("div", "fx-splash", layer);
    sp.textContent = text;
    sp.style.left = x + "px";
    sp.style.top = y + "px";
    var dur = ms || 1000;
    if (reducedMotion() || !sp.animate) {
      sp.style.opacity = "1";
      setTimeout(function () { sp.remove(); }, dur);
      return sp;
    }
    var a = sp.animate([
      { transform: "translate(-50%, 0) scale(0.35)", opacity: 0 },
      { transform: "translate(-50%, -10px) scale(1.3)", opacity: 1, offset: 0.14 },
      { transform: "translate(-50%, -18px) scale(1)", opacity: 1, offset: 0.7 },
      { transform: "translate(-50%, -46px) scale(1)", opacity: 0 }
    ], { duration: dur, easing: "ease-out", fill: "forwards" });
    a.onfinish = function () { sp.remove(); };
    return sp;
  };

  /* A wide banner that sweeps across the field: turns, rounds, the result. */
  Feel.banner = function (title, sub, tone, hold) {
    if (!layer) return null;
    var old = layer.querySelectorAll ? layer.querySelectorAll(".fx-announce") : [];
    for (var i = 0; i < old.length; i++) old[i].remove();
    var b = el("div", "fx-announce fx-tone-" + (tone || "neutral"), layer);
    el("div", "fx-announce-title", b).textContent = title;
    if (sub) el("div", "fx-announce-sub", b).textContent = sub;
    var stay = hold || 1100;
    if (reducedMotion() || !b.animate) {
      b.style.opacity = "1";
      setTimeout(function () { b.remove(); }, stay + 400);
      return b;
    }
    var total = 260 + stay + 340;
    var a = b.animate([
      { transform: "translateX(-70px) scaleX(0.9)", opacity: 0 },
      { transform: "translateX(0) scaleX(1)", opacity: 1, offset: 260 / total },
      { transform: "translateX(0) scaleX(1)", opacity: 1, offset: (260 + stay) / total },
      { transform: "translateX(70px) scaleX(0.95)", opacity: 0 }
    ], { duration: total, easing: "ease-out", fill: "forwards" });
    a.onfinish = function () { b.remove(); };
    return b;
  };

  /* A small card that follows a hover. html: the contents. x, y: where, within the field. */
  Feel.card = function (html, x, y) {
    if (!layer) return;
    if (!cardEl) { cardEl = el("div", "fx-card", layer); }
    cardEl.innerHTML = html;
    cardEl.style.display = "block";
    var w = field.clientWidth || 800, h = field.clientHeight || 600;
    var cw = cardEl.offsetWidth || 150, ch = cardEl.offsetHeight || 60;
    cardEl.style.left = clamp(x - cw / 2, 4, Math.max(4, w - cw - 4)) + "px";
    cardEl.style.top = clamp(y - ch - 14, 4, Math.max(4, h - ch - 4)) + "px";
  };
  Feel.hideCard = function () { if (cardEl) cardEl.style.display = "none"; };

  /* ------------------------------------------------------------------ the mood */

  Feel.setMood = function (id) {
    var mood = MOODS[id] ? id : "noon";
    ambience.mood = mood;
    if (field) field.setAttribute("data-mood", mood);
    if (ambience.gain) ambience.gain.gain.value = MOODS[mood].wind;
    return mood;
  };
  Feel.getMood = function () { return ambience.mood; };
  Feel.MOOD_IDS = Object.keys(MOODS);

  /* ------------------------------------------------------- the sound control */

  var ctrl = null;

  var ICON_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  Feel.mountSoundControl = function (parent) {
    if (!doc || !parent) return null;
    ctrl = { root: el("div", "sound-control", parent) };
    ctrl.button = el("button", "sound-button", ctrl.root);
    ctrl.button.type = "button";
    ctrl.button.setAttribute("aria-label", "Sound settings");
    ctrl.panel = el("div", "sound-panel hidden", ctrl.root);
    ctrl.panel.innerHTML =
      '<label class="sound-row"><input type="checkbox" data-pref="sfx"> Sound effects</label>' +
      '<label class="sound-row"><input type="checkbox" data-pref="ambience"> Ambience</label>' +
      '<label class="sound-row"><input type="checkbox" data-pref="music"> Music</label>' +
      '<label class="sound-row sound-volume">Volume <input type="range" min="0" max="100" step="5" data-pref="volume"></label>';
    ctrl.button.addEventListener("click", function (e) {
      e.stopPropagation();
      Feel.unlock();
      ctrl.panel.classList.toggle("hidden");
      Feel.sfx("click");
    });
    ctrl.panel.addEventListener("click", function (e) { e.stopPropagation(); });
    ctrl.panel.addEventListener("input", function (e) {
      var t = e.target, key = t && t.getAttribute && t.getAttribute("data-pref");
      if (key === "sfx") Feel.setSfx(t.checked);
      else if (key === "ambience") Feel.setAmbience(t.checked);
      else if (key === "music") Feel.setMusic(t.checked);
      else if (key === "volume") Feel.setVolume(Number(t.value) / 100);
    });
    doc.addEventListener("click", function () { ctrl.panel.classList.add("hidden"); });
    refreshSoundControl();
    return ctrl.root;
  };

  function refreshSoundControl() {
    if (!ctrl) return;
    ctrl.button.innerHTML = Feel.isSilent() ? ICON_OFF : ICON_ON;
    ctrl.button.classList.toggle("is-silent", Feel.isSilent());
    var boxes = ctrl.panel.querySelectorAll ? ctrl.panel.querySelectorAll("input") : [];
    for (var i = 0; i < boxes.length; i++) {
      var key = boxes[i].getAttribute("data-pref");
      if (key === "volume") boxes[i].value = String(Math.round(prefs.volume * 100));
      else boxes[i].checked = !!prefs[key];
    }
  }

  loadPrefs();

  if (typeof module !== "undefined" && module.exports) module.exports = Feel;
  root.Feel = Feel;
})(typeof window !== "undefined" ? window : globalThis);
