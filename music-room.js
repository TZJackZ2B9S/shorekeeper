(() => {
  "use strict";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const room = document.querySelector("#piano");
  const music = document.querySelector("#shore-music");
  const musicToggle = document.querySelector("#music-toggle");
  const musicLabel = document.querySelector("#music-label");
  const keyboard = document.querySelector("#keys");
  const hand = document.querySelector("#hand-guide");
  const noteCue = document.querySelector("#note-cue");
  const score = document.querySelector("#score");
  const status = document.querySelector("#lesson-status");
  const demo = document.querySelector("#demo");
  const practice = document.querySelector("#practice");

  // Scale degrees are relative to D4. Dots above a numeral raise it by octaves.
  const tonic = 62;
  const scale = [0, 2, 4, 5, 7, 9, 11];
  const beat = 60000 / 65;
  // [degree, octave dots, beats, printed suffix]. A tied continuation has no new attack.
  const bars = [
    [[0,0,1], [0,0,1], [0,0,1], [0,0,.5], [1,1,.25], [2,1,.25]],
    [[3,1,.5], [5,1,.5], [1,2,.5], [7,1,.5,"tie"], [7,1,1.5,"carry"], [2,1,.5]],
    [[3,1,4]],
    [[3,1,1], [1,1,1], [7,0,1.5], [5,1,.5]],
    [[6,0,4]],
    [[3,1,.5], [5,1,.5], [1,2,.5], [7,1,.5,"tie"], [7,1,1.5,"carry"], [2,1,.5]],
    [[3,1,2], [6,1,2]],
    [[3,1,1], [1,1,1], [2,1,1.5], [5,1,.5]],
    [[6,1,4]]
  ];
  const events = [];
  let elapsedBeats = 0;
  function numberGlyph(degree, octave) {
    const digit = document.createElement("span");
    digit.className = "digit";
    digit.textContent = degree;
    if (octave) digit.dataset.dots = "•".repeat(octave);
    return digit;
  }
  function pitchName(midi) {
    return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][midi % 12] + (Math.floor(midi / 12) - 1);
  }
  bars.forEach((notes, measure) => {
    const bar = document.createElement("div");
    bar.className = "measure";
    bar.setAttribute("aria-label", "第" + (measure + 1) + "小节");
    let beatPos = 0;
    for (const [degree, dots, beats, marking] of notes) {
      const startCol = Math.round(beatPos * 4) + 1;
      const headSpan = Math.min(4, Math.max(1, Math.round(beats * 4)));
      const cell = document.createElement("span");
      cell.className = "score-event";
      cell.dataset.beams = beats === .25 ? 2 : beats === .5 ? 1 : 0;
      cell.style.gridColumn = startCol + " / span " + headSpan;
      const midi = degree ? tonic + 12 * dots + scale[degree - 1] : null;
      cell.setAttribute("aria-label", (degree ? pitchName(midi) : "休止") + "，" + beats + "拍");
      cell.append(numberGlyph(degree, dots));
      if (beats === 1.5) cell.append("·");
      if (marking) cell.classList.add(marking);
      bar.append(cell);
      const dashes = [];
      for (let s = 1; s < Math.floor(beats); s++) {
        const dash = document.createElement("span");
        dash.className = "sustain";
        dash.setAttribute("aria-hidden", "true");
        dash.style.gridColumn = (startCol + s * 4) + " / span 4";
        dash.textContent = "–";
        bar.append(dash);
        dashes.push(dash);
      }
      events.push({midi, beats, marking, cell, dashes, degree, dots, onset:elapsedBeats});
      beatPos += beats;
      elapsedBeats += beats;
    }
    score.append(bar);
  });

  const practiceBpm = 52;
  const practiceBeat = 60000 / practiceBpm;
  const attacks = events.filter(event => event.midi && event.marking !== "carry");
  // Left-hand part, in concert MIDI pitches.
  const leftHandBars = [
    [[4, []]],
    [[1.5, [47]], [2.5, [49]]],
    [[.5, [38]], [.5, [45]], [.5, [52]], [1.5, [49]], [1, [40]]],
    [[2, [55, 62]], [2, [57]]],
    [[2, [64]], [2, [52]]],
    [[.5, [43]], [1, [50, 59]], [1, [45]], [1.5, [61]]],
    [[4, [59]]],
    [[2, [79]], [2, [81]]],
    [[1, [59, 66, 73], true], [1, [69]], [1, [62, 71]],
     [.25, [64]], [.25, [62]], [.25, [61]], [.25, [57]]]
  ];
  const accompaniment = leftHandBars.flatMap((bar, index) => {
    let onset = index * 4;
    return bar.map(([beats, pitches, rolled]) => {
      const chord = {onset, beats, pitches, rolled};
      onset += beats;
      return chord;
    });
  });
  const bassLabel = document.querySelector("#bass-notes");
  const bassTimers = [];
  const dashTimers = [];
  let highlightedChord;
  let bassEndTimer;
  const timing = document.querySelector("#timing");
  let due = 0;
  let windowMs = 0;
  let approachMs = 0;
  let rhythmFrame;
  let timingPhase = "";
  let lastVerdict = "";
  const keys = new Map();
  const keybed = keyboard.parentElement;
  const activeVoices = new Set();
  let audio;
  let mode = "free";
  let cursor = 0;
  let timer;
  let target;
  let keyGlowTimer;
  let litKey;
  let samples;
  let loadingSamples;
  let soundRequest = 0;
  let pianoOutput;
  let bassFilter;

  async function decodePiano() {
    const bank = document.createElement("script");
    bank.src = "assets/grand-piano.js";
    try {
      await new Promise((resolve, reject) => {
        bank.onload = resolve;
        bank.onerror = reject;
        document.head.append(bank);
      });
      const decoder = new OfflineAudioContext(2, 1, 32000);
      samples = await Promise.all(Object.entries(bank.samples).map(async ([root, data]) => {
        const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
        const buffer = await decoder.decodeAudioData(bytes.buffer);
        const firstStrike = buffer.getChannelData(0).findIndex(v => Math.abs(v) > .002);
        const offset = Math.max(0, firstStrike / buffer.sampleRate - .003);
        return {root: Number(root), buffer, offset};
      }));
    } finally {
      bank.remove();
    }
  }
  function preparePiano() {
    if (!loadingSamples) loadingSamples = decodePiano().catch(error => {
      loadingSamples = null;
      throw error;
    });
    return loadingSamples;
  }
  const warmup = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    warmup.disconnect();
    preparePiano().catch(() => {});
  }, {rootMargin:"700px"});
  warmup.observe(room);

  function makeRoomMix(ctx) {
    const input = ctx.createGain();
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -10;
    master.knee.value = 8;
    master.ratio.value = 3.5;
    input.connect(master).connect(ctx.destination);

    // Warm mellow lowpass bus dedicated to left-hand accompaniment so melody stays prominent
    bassFilter = ctx.createBiquadFilter();
    bassFilter.type = "lowpass";
    bassFilter.frequency.value = 2350;
    bassFilter.Q.value = .65;
    bassFilter.connect(input);

    const echo = ctx.createDelay();
    echo.delayTime.value = .135;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2600;
    const reflection = ctx.createGain();
    reflection.gain.value = .16;
    input.connect(echo).connect(damp).connect(reflection).connect(master);
    reflection.connect(echo);

    // Rich 2.35s stereo conservatory sustain tail
    const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 2.35), ctx.sampleRate);
    for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
      const data = impulse.getChannelData(channel);
      let noise = 0;
      for (let i = Math.floor(.022 * ctx.sampleRate); i < data.length; i++) {
        noise = noise * .62 + (Math.random() * 2 - 1) * .38;
        data[i] = noise * Math.exp(-4.9 * i / data.length);
      }
    }
    const roomReverb = ctx.createConvolver();
    roomReverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = .36;
    input.connect(roomReverb).connect(wet).connect(master);
    return input;
  }
  function audioContext() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)({latencyHint:"interactive"});
      pianoOutput = makeRoomMix(audio);
    }
    return audio;
  }
  async function withPiano(action) {
    const request = ++soundRequest;
    try {
      const ctx = audioContext();
      const resume = ctx.state === "running" ? null : ctx.resume();
      if (!samples) status.textContent = "正在准备钢琴音色…";
      await Promise.all([preparePiano(), resume]);
      if (request !== soundRequest || document.hidden || !roomIsVisible()) return;
      if (status.textContent === "正在准备钢琴音色…") status.textContent = "轻触琴键自由弹奏。";
      window.dispatchEvent(new CustomEvent("shore:piano-active"));
      action();
    } catch {
      if (request === soundRequest) status.textContent = "钢琴音色加载失败，请再轻触一次。";
    }
  }
  function playTone(midi, duration, destination, delay = 0, decayTau = .36, tailPad = 2.4) {
    const sample = samples.reduce((best, item) =>
      Math.abs(midi - item.root) < Math.abs(midi - best.root) ? item : best);
    const start = audio.currentTime + delay;
    const source = audio.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = 2 ** ((midi - sample.root) / 12);
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(1, start);
    envelope.gain.setTargetAtTime(.0001, start + duration, decayTau);
    source.connect(envelope).connect(destination ?? pianoOutput);
    const voice = { source, envelope };
    activeVoices.add(voice);
    source.onended = () => {
      activeVoices.delete(voice);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(start, sample.offset);
    source.stop(start + duration + tailPad);
    return voice;
  }
  function clearBassHighlights() {
    clearTimeout(bassEndTimer);
    if (!highlightedChord) return;
    for (const midi of highlightedChord.pitches) keys.get(midi)?.classList.remove("accompanied");
    highlightedChord = null;
    bassLabel.textContent = "下声部 · 自动伴奏";
  }
  function strikeChord(chord, beatMs) {
    // Only clear key highlights—NEVER choke previous bass audio so natural sustain-pedal resonance continues across chords.
    clearBassHighlights();
    const ctx = audioContext();
    const bus = ctx.createGain();
    bus.gain.value = .36 / Math.pow(chord.pitches.length, .55);
    bus.connect(bassFilter);
    const seconds = chord.beats * beatMs / 1000;
    chord.pitches.forEach((midi, index) => {
      const delay = chord.rolled ? index * .033 : 0;
      keys.get(midi)?.classList.add("accompanied");
      playTone(midi, Math.max(.45, seconds * .92 - delay), bus, delay, .48, 2.7);
    });
    highlightedChord = { pitches: chord.pitches, end: chord.onset + chord.beats };
    bassLabel.textContent = "伴奏 · " + chord.pitches.map(pitchName).join(" / ");
    bassEndTimer = setTimeout(clearBassHighlights, seconds * 1000);
  }
  function clearBassQueue() {
    for (const id of bassTimers) clearTimeout(id);
    bassTimers.length = 0;
  }
  function accompany(from, until, beatMs) {
    clearBassQueue();
    if (highlightedChord && highlightedChord.end <= from) clearBassHighlights();
    for (const chord of accompaniment) {
      if (!chord.pitches.length || chord.onset < from || chord.onset >= until) continue;
      if (chord.onset === from) strikeChord(chord, beatMs);
      else bassTimers.push(setTimeout(() => strikeChord(chord, beatMs), (chord.onset - from) * beatMs));
    }
  }
  function spawnNoteSpark(key) {
    if (reducedMotion || !key) return;
    const rect = key.getBoundingClientRect();
    if (!rect.width || rect.bottom < 0 || rect.top > window.innerHeight) return;
    const note = document.createElement("span");
    note.className = "note-spark";
    note.setAttribute("aria-hidden", "true");
    note.textContent = Math.random() < .65 ? "♪" : "✦";
    note.style.left = (rect.left + rect.width * (.35 + Math.random() * .3)) + "px";
    note.style.top = (rect.top + rect.height * .26) + "px";
    note.style.setProperty("--dx", ((Math.random() - .5) * 38).toFixed(1) + "px");
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 1500);
  }
  function glow(key, ms) {
    clearTimeout(keyGlowTimer);
    litKey?.classList.remove("hit");
    litKey = key;
    key.classList.add("hit");
    spawnNoteSpark(key);
    keyGlowTimer = setTimeout(() => key.classList.remove("hit"), ms);
  }
  function press(midi) {
    if (mode === "demo") stopLesson("示范已停止，可以自由弹奏。");
    glow(keys.get(midi), 240);
    if (mode !== "practice" || cursor === attacks.length) {
      playTone(midi, 1.15, pianoOutput, 0, .38, 2.5);
      return;
    }
    const event = attacks[cursor];
    if (midi !== event.midi) {
      playTone(midi, .42, pianoOutput, 0, .24, 1.4);
      lastVerdict = "看指尖的位置";
      updateTiming();
      return;
    }
    const playedAt = performance.now();
    const onBeat = Math.abs(playedAt - due) <= windowMs;
    const next = attacks[cursor + 1];
    const length = (next?.onset ?? elapsedBeats) - event.onset;
    playTone(midi, Math.max(.45, length * practiceBeat / 1000 * .95), pianoOutput, 0, .36, 2.4);
    accompany(event.onset, event.onset + length, practiceBeat);
    lastVerdict = onBeat ? "正合拍" : "";
    cursor++;
    if (!next) {
      cancelAnimationFrame(rhythmFrame);
      indicate(null);
      animateHoldDashes(event, practiceBeat, true);
      updateTiming();
      status.textContent = "最后一个音，让尾奏响完。";
      timer = setTimeout(() => stopLesson("九小节弹完了。谢谢你，漂泊者。", true), length * practiceBeat);
      return;
    }
    armPractice((onBeat ? due : playedAt) + length * practiceBeat);
    animateHoldDashes(event, practiceBeat, false);
  }

  let group;
  for (let midi = 71; midi <= 86; midi++) {
    const sharp = [1,3,6,8,10].includes(midi % 12);
    if (!sharp) {
      group = document.createElement("div");
      group.className = "piano-interval";
      keyboard.append(group);
    }
    const key = document.createElement("button");
    key.type = "button";
    key.className = sharp ? "key sharp" : "key";
    key.dataset.midi = midi;
    const degree = scale.indexOf((midi - tonic) % 12) + 1;
    if (degree) key.append(numberGlyph(degree, Math.floor((midi - tonic) / 12)));
    const pitch = document.createElement("small");
    pitch.textContent = pitchName(midi);
    key.append(pitch);
    key.setAttribute("aria-label", "弹奏 " + pitchName(midi));
    key.addEventListener("click", () => withPiano(() => press(midi)));
    group.append(key);
    keys.set(midi, key);
  }

  const keyMap = {
    KeyA: 71, KeyS: 72, KeyE: 73, KeyD: 74, KeyR: 75, KeyF: 76,
    KeyG: 77, KeyY: 78, KeyH: 79, KeyU: 80, KeyJ: 81, KeyI: 82,
    KeyK: 83, KeyL: 84, KeyP: 85, Semicolon: 86
  };
  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    const midi = keyMap[event.code];
    if (!midi || !roomIsVisible()) return;
    event.preventDefault();
    withPiano(() => press(midi));
  });

  function positionHand() {
    if (!target || mode !== "practice") return;
    const region = keybed.getBoundingClientRect();
    const key = target.getBoundingClientRect();
    const centerX = key.x - region.x + key.width / 2;
    if (!hand.hidden) {
      hand.style.left = centerX + "px";
      const top = key.y - region.y + key.height * (target.classList.contains("sharp") ? .72 : .80);
      hand.style.top = top + "px";
      hand.style.height = "calc(" + (region.height - top) + "px + var(--hand-overhang))";
    }
    if (!noteCue.hidden) {
      const pad = 26;
      noteCue.style.left = Math.max(pad, Math.min(region.width - pad, centerX)) + "px";
    }
  }
  new ResizeObserver(positionHand).observe(keybed);
  function clearDashQueue() {
    for (const id of dashTimers) clearTimeout(id);
    dashTimers.length = 0;
    for (const el of score.querySelectorAll(".sustaining, .held-dash, .sustain.current")) {
      el.classList.remove("sustaining", "held-dash", "current");
    }
  }
  function animateDemoDashes(event, beatMs) {
    if (!event?.dashes?.length) return;
    event.dashes.forEach((dash, idx) => {
      dashTimers.push(setTimeout(() => {
        if (mode !== "demo") return;
        score.querySelector(".current")?.classList.remove("current");
        event.cell.classList.add("sustaining");
        dash.classList.add("current");
      }, (idx + 1) * beatMs));
    });
  }
  function animateHoldDashes(event, beatMs, isFinal) {
    if (!event?.dashes?.length) return;
    event.cell.classList.add("sustaining");
    event.dashes.forEach((dash, idx) => {
      dashTimers.push(setTimeout(() => {
        if (mode !== "practice" && !isFinal) return;
        score.querySelector(".held-dash")?.classList.remove("held-dash");
        dash.classList.add("held-dash");
      }, (idx + 1) * beatMs));
    });
  }
  function indicate(event) {
    clearDashQueue();
    score.querySelector(".current")?.classList.remove("current");
    target?.classList.remove("guide-key");
    target = event?.midi ? keys.get(event.midi) : null;
    const showGuide = Boolean(target && mode === "practice");
    hand.hidden = !showGuide;
    noteCue.hidden = !showGuide;
    if (!showGuide) keybed.classList.remove("cue-open");
    if (event) event.cell.classList.add("current");
    if (target) {
      target.classList.add("guide-key");
      if (showGuide) {
        noteCue.replaceChildren(numberGlyph(event.degree, event.dots));
        const pitch = document.createElement("small");
        pitch.textContent = pitchName(event.midi);
        noteCue.append(pitch);
        positionHand();
      }
    }
  }
  function stopLesson(message, letRing = false) {
    clearTimeout(timer);
    clearBassQueue();
    clearDashQueue();
    clearBassHighlights();
    cancelAnimationFrame(rhythmFrame);
    keyboard.classList.remove("rhythm");
    delete keyboard.dataset.phase;
    timing.hidden = true;
    if (!letRing && audio) {
      const now = audio.currentTime;
      for (const voice of activeVoices) {
        voice.envelope.gain.setTargetAtTime(.0001, now, .04);
        try { voice.source.stop(now + .18); } catch {}
      }
    }
    mode = "free";
    indicate(null);
    for (const button of [demo,practice]) button.setAttribute("aria-pressed", "false");
    demo.textContent = "听她示范";
    practice.textContent = "跟她弹奏";
    status.textContent = message;
  }
  function updateTiming() {
    timing.textContent = "♩ " + practiceBpm + " · " + cursor + " / " + attacks.length +
      (lastVerdict ? " · " + lastVerdict : "");
  }
  function armPractice(timestamp) {
    const current = attacks[cursor];
    const next = attacks[cursor + 1];
    const before = current.onset - (attacks[cursor - 1]?.onset ?? 0);
    const after = (next?.onset ?? elapsedBeats) - current.onset;
    due = timestamp;
    windowMs = Math.min(210, Math.min(before, after) * practiceBeat * .46);
    approachMs = Math.min(practiceBeat, before * practiceBeat);
    timingPhase = "";
    indicate(current);
    updateTiming();
    cancelAnimationFrame(rhythmFrame);
    drawCue(performance.now());
  }
  function drawCue(now) {
    if (mode !== "practice") return;
    let remaining = due - now;
    if (remaining < -windowMs) {
      due += Math.ceil(-remaining / practiceBeat) * practiceBeat;
      remaining = due - now;
      approachMs = practiceBeat;
    }
    const ready = remaining <= windowMs;
    const phase = ready ? "open" : "approach";
    const pitch = pitchName(attacks[cursor].midi);
    if (timingPhase !== phase) {
      timingPhase = phase;
      keyboard.dataset.phase = phase;
      keybed.classList.toggle("cue-open", ready);
      status.textContent = ready ? "拍点 · " + pitch : "跟随指尖弹 " + pitch;
    }
    const progress = Math.max(0, Math.min(1, remaining / approachMs));
    target.style.setProperty("--ring-scale", (1 + progress * .58).toFixed(3));
    rhythmFrame = requestAnimationFrame(drawCue);
  }
  function nextDemo() {
    if (cursor === events.length) return stopLesson("示范结束。现在可以跟她弹奏。", true);
    const event = events[cursor++];
    indicate(event);
    animateDemoDashes(event, beat);
    accompany(event.onset, event.onset + event.beats, beat);
    if (event.midi && event.marking !== "carry") {
      const duration = event.beats + (event.marking === "tie" ? events[cursor].beats : 0);
      playTone(event.midi, Math.max(.45, duration * beat * .001 * .96), pianoOutput, 0, .38, 2.4);
      glow(keys.get(event.midi), Math.min(460, Math.max(180, duration * beat * .72)));
    }
    status.textContent = event.midi ? (event.marking === "carry" ? "连音，继续保持" : "示范 · " + pitchName(event.midi)) : "休止 · 准备进入旋律";
    timer = setTimeout(nextDemo, event.beats * beat);
  }
  function startLesson(kind) {
    const previous = mode;
    stopLesson("已结束，可以自由弹奏。");
    if (previous === kind) return;
    cursor = 0;
    mode = kind;
    const control = kind === "demo" ? demo : practice;
    control.setAttribute("aria-pressed", "true");
    control.textContent = kind === "demo" ? "停止示范" : "结束跟弹";
    if (kind === "demo") nextDemo();
    else {
      lastVerdict = "";
      timing.hidden = false;
      keyboard.classList.add("rhythm");
      armPractice(performance.now() + attacks[0].onset * practiceBeat);
    }
  }
  demo.addEventListener("click", () => withPiano(() => startLesson("demo")));
  practice.addEventListener("click", () => withPiano(() => startLesson("practice")));

  /* ================= BGM autoplay guidance + voice ducking ================= */
  const BGM_FULL = .42;
  const BGM_DUCKED = .075;
  let wantsMusic = true;
  let userPaused = false;
  let isDucked = false;
  let playingRequest = 0;
  let volumeRaf;

  if (location.hash === "#piano") room.scrollIntoView({behavior: "instant"});
  let pianoVisible = roomIsVisible();
  music.volume = BGM_FULL;

  function roomIsVisible() {
    const rect = room.getBoundingClientRect();
    return rect.top < innerHeight && rect.bottom > document.querySelector(".mast").offsetHeight;
  }
  function rampVolume(target, ms = 360) {
    cancelAnimationFrame(volumeRaf);
    const startVol = music.volume;
    const t0 = performance.now();
    function step(now) {
      const k = Math.min(1, (now - t0) / ms);
      music.volume = startVol + (target - startVol) * (k * (2 - k));
      if (k < 1) volumeRaf = requestAnimationFrame(step);
    }
    volumeRaf = requestAnimationFrame(step);
  }
  window.addEventListener("shore:voice", (e) => {
    isDucked = Boolean(e.detail && e.detail.active);
    if (!music.paused) rampVolume(isDucked ? BGM_DUCKED : BGM_FULL, isDucked ? 280 : 620);
  });

  function paintPlayer() {
    const playing = !music.paused;
    const needsUnlock = wantsMusic && !userPaused && !playing && !pianoVisible;
    musicToggle.disabled = pianoVisible;
    musicToggle.classList.toggle("needs-unlock", needsUnlock);
    musicToggle.setAttribute("aria-pressed", String(playing));
    if (musicLabel) musicLabel.textContent = needsUnlock ? "开启配乐" : "配乐";
    const label = pianoVisible
      ? "花房内背景音乐已暂停"
      : playing
      ? "暂停背景音乐"
      : "点击开启背景音乐";
    musicToggle.setAttribute("aria-label", label);
    musicToggle.title = label + " · 繁星、新生，与你";
  }
  async function syncMusic(fadeIn = false) {
    const request = ++playingRequest;
    if (pianoVisible || !wantsMusic || document.hidden) {
      music.pause();
    } else {
      const targetVol = isDucked ? BGM_DUCKED : BGM_FULL;
      if (fadeIn && music.paused) music.volume = .01;
      else music.volume = targetVol;
      try {
        await music.play();
        if (fadeIn) rampVolume(targetVol, 700);
      } catch (error) {
        if (error.name !== "NotAllowedError" && error.name !== "AbortError") {
          musicToggle.title = "音乐暂时无法播放，点击重试";
        }
      }
    }
    if (request === playingRequest) paintPlayer();
  }
  musicToggle.addEventListener("click", () => {
    if (music.paused) {
      wantsMusic = true;
      userPaused = false;
      syncMusic(true);
    } else {
      wantsMusic = false;
      userPaused = true;
      syncMusic();
    }
  });
  for (const type of ["play","pause"]) music.addEventListener(type, paintPlayer);
  function retryOnGesture(event) {
    if (event.target.closest("#music-toggle, a[href='#piano'], #piano")) return;
    if (wantsMusic && !userPaused && music.paused && !pianoVisible && !roomIsVisible()) {
      syncMusic(true);
    }
  }
  for (const type of ["pointerdown","keydown"]) document.addEventListener(type, retryOnGesture, { passive: true });
  function updateRoom() {
    const visible = roomIsVisible();
    if (visible === pianoVisible) return;
    pianoVisible = visible;
    if (!visible) soundRequest++;
    if (!visible && mode !== "free") stopLesson("已离开琴台，练习已停止。");
    syncMusic();
  }
  new IntersectionObserver(updateRoom).observe(room);
  window.addEventListener("scroll", updateRoom, {passive:true});
  window.addEventListener("resize", updateRoom);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) soundRequest++;
    if (document.hidden && mode !== "free") stopLesson("练习已暂停。");
    syncMusic();
  });
  paintPlayer();
  syncMusic();
})();
