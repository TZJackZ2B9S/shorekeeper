(function(){
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ================= offscreen soft glow sprites ================= */
  function makeGlowSprite(rgb){
    var c = document.createElement("canvas");
    c.width = 48; c.height = 48;
    var gctx = c.getContext("2d");
    var g = gctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    g.addColorStop(0, "rgba(255,255,255,.95)");
    g.addColorStop(.16, "rgba(" + rgb + ",.65)");
    g.addColorStop(.45, "rgba(" + rgb + ",.16)");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, 48, 48);
    return c;
  }
  var cyanGlow = makeGlowSprite("165,232,248");
  var violetGlow = makeGlowSprite("188,182,255");
  var goldGlow = makeGlowSprite("252,240,198");

  /* ================= star sea & foreground fx canvases ================= */
  var canvas = document.getElementById("stars"), ctx = canvas.getContext("2d");
  var fxCanvas = document.getElementById("star-fx"), fxCtx = fxCanvas.getContext("2d");
  var W = 0, H = 0, stars = [], heroStars = [], litStars = [], starBirths = [], meteors = [], sparks = [], cursorTrail = [];
  var pointer = { x: -999, y: -999, active: false, down: false, hover: false };
  var orb = { x: -999, y: -999 }, ring = { x: -999, y: -999, scale: 1 };
  var orbEl = document.getElementById("cursor-orb");
  var ringEl = document.getElementById("cursor-ring");
  var nextMeteor = performance.now() + 2600;

  function makeStar(anywhere){
    var roll = Math.random();
    var anchor = roll > .955;
    var med = roll > .74;
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : Math.random() * H * .56,
      r: anchor ? (1.45 + Math.random() * .55) : med ? (.85 + Math.random() * .55) : (.35 + Math.random() * .48),
      anchor: anchor,
      med: med,
      p1: Math.random() * Math.PI * 2,
      p2: Math.random() * Math.PI * 2,
      f1: .00045 + Math.random() * .0011,
      f2: .00075 + Math.random() * .0016,
      drift: .6 + Math.random() * 2.8,
      violet: Math.random() < .24
    };
  }
  function makeLitStar(px, py){
    return {
      x: typeof px === "number" ? px : W * (.16 + Math.random() * .68),
      y: typeof py === "number" ? py : H * (.08 + Math.random() * .42),
      r: 1.45 + Math.random() * .75,
      p1: Math.random() * Math.PI * 2,
      p2: Math.random() * Math.PI * 2,
      f1: .0006 + Math.random() * .001,
      f2: .0011 + Math.random() * .0014,
      drift: .45 + Math.random() * 1.2
    };
  }
  function resize(){
    var dpr = Math.min(window.devicePixelRatio || 1, 1.8);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    fxCanvas.width = W * dpr; fxCanvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.min(220, Math.max(60, Math.floor(W * H / 6800)));
    stars = [];
    for (var i = 0; i < n; i++) stars.push(makeStar(true));
    var hn = Math.min(72, Math.max(24, Math.floor(W * H / 20000)));
    heroStars = [];
    for (var hi = 0; hi < hn; hi++){
      var hs = makeStar(false);
      hs.y = Math.random() * H * .62;
      heroStars.push(hs);
    }
    if (litStars.length){
      litStars.forEach(function(ls){
        if (ls.x > W) ls.x = Math.random() * W;
        if (ls.y > H * .55) ls.y = Math.random() * H * .48;
      });
    }
  }

  function spawnSparks(x, y, count, power){
    if (reduced) return;
    for (var i = 0; i < count; i++){
      if (sparks.length > 220) sparks.shift();
      var a = Math.random() * Math.PI * 2;
      var v = (Math.random() * .75 + .18) * (power || 1);
      sparks.push({
        x: x, y: y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - .38,
        r: Math.random() * 1.15 + .45,
        life: 0, max: 44 + Math.random() * 44,
        phase: Math.random() * Math.PI * 2,
        glint: Math.random() < .28,
        violet: Math.random() < .24
      });
    }
  }

  function drawFourPointStar(targetCtx, x, y, rad, alpha, strokeCol){
    if (rad <= .4 || alpha <= .01) return;
    targetCtx.save();
    targetCtx.translate(x, y);
    targetCtx.beginPath();
    var inner = rad * .15;
    targetCtx.moveTo(0, -rad);
    targetCtx.quadraticCurveTo(inner, -inner, rad, 0);
    targetCtx.quadraticCurveTo(inner, inner, 0, rad);
    targetCtx.quadraticCurveTo(-inner, inner, -rad, 0);
    targetCtx.quadraticCurveTo(-inner, -inner, 0, -rad);
    targetCtx.closePath();
    targetCtx.fillStyle = strokeCol + alpha.toFixed(3) + ")";
    targetCtx.fill();
    targetCtx.restore();
  }

  function edgeFade(x, y){
    var m = Math.min(x, W - x, y, H - y);
    return m < 22 ? Math.max(0, m / 22) : 1;
  }

  function easeOutQuart(v){ return 1 - Math.pow(1 - v, 4); }
  function easeInOutCubic(v){ return v < .5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; }

  function drawStarLayer(targetCtx, list, t, seconds, opacityMul, withPointer){
    if (opacityMul <= .01) return;
    for (var i = 0; i < list.length; i++){
      var st = list[i];
      var tw = reduced ? .72 : (.54 + .26 * Math.sin(st.p1 + t * st.f1) + .20 * Math.sin(st.p2 + t * st.f2));
      tw = Math.max(.14, Math.min(1, tw));
      var boost = 0;
      if (withPointer && pointer.active && !reduced){
        var dx = st.x - pointer.x, dy = st.y - pointer.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < 17500){
          var d = Math.sqrt(d2) || 1;
          boost = (1 - d / 132) * (1 - d / 132);
          targetCtx.beginPath();
          targetCtx.moveTo(pointer.x, pointer.y);
          targetCtx.lineTo(st.x, st.y);
          targetCtx.strokeStyle = "rgba(158,225,248," + (boost * .26 * opacityMul).toFixed(3) + ")";
          targetCtx.lineWidth = .75;
          targetCtx.stroke();
        }
      }
      var ef = edgeFade(st.x, st.y) * opacityMul;
      var a = Math.min(.95, (tw * (st.anchor ? .88 : st.med ? .72 : .55) + boost * .55)) * ef;

      if (st.med || st.anchor || boost > .15){
        var sprite = st.violet ? violetGlow : cyanGlow;
        var gSize = (st.r * 5.2 + boost * 4) * (.75 + tw * .35);
        targetCtx.save();
        targetCtx.globalAlpha = a * .85;
        targetCtx.drawImage(sprite, st.x - gSize, st.y - gSize, gSize * 2, gSize * 2);
        targetCtx.restore();
      } else {
        targetCtx.beginPath();
        targetCtx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        targetCtx.fillStyle = st.violet
          ? "rgba(196,188,255," + a.toFixed(3) + ")"
          : "rgba(210,236,255," + a.toFixed(3) + ")";
        targetCtx.fill();
      }

      if (st.anchor && tw > .74){
        var flareAlpha = ((tw - .74) / .26) * .72 * ef;
        drawFourPointStar(targetCtx, st.x, st.y, st.r * 3.8 + boost * 4, flareAlpha, "rgba(224,248,255,");
      }

      if (!reduced){
        st.x += st.drift * seconds;
        st.y += (Math.sin(t * .00014 + st.p1) - .28) * st.drift * .28 * seconds;
        if (st.y < -4) st.y = H + 4;
        if (st.y > H + 4) st.y = -4;
        if (st.x < -4) st.x = W + 4;
        if (st.x > W + 4) st.x = -4;
      }
    }
  }

  var lastSkyTime = 0;
  function drawSky(t){
    var seconds = Math.min(.05, (t - lastSkyTime) / 1000);
    lastSkyTime = t;
    ctx.clearRect(0, 0, W, H);
    fxCtx.clearRect(0, 0, W, H);

    /* deep starfield behind transparent sections */
    drawStarLayer(ctx, stars, t, seconds, 1, true);

    /* subtle hero-sky stars over the hero artwork, fading cleanly as user scrolls down */
    var skyScrollFade = Math.max(0, 1 - window.scrollY / (H * .78));
    drawStarLayer(fxCtx, heroStars, t, seconds, skyScrollFade * .85, skyScrollFade > .15);

    /* lit memory stars rendered cleanly on foreground fx canvas */
    for (var li = 0; li < litStars.length; li++){
      var ls = litStars[li];
      var ltw = reduced ? .85 : (.64 + .22 * Math.sin(ls.p1 + t * ls.f1) + .14 * Math.sin(ls.p2 + t * ls.f2));
      var la = ltw * Math.max(.08, skyScrollFade) * edgeFade(ls.x, ls.y);
      var lSize = ls.r * 5.8 * (.82 + ltw * .25);
      fxCtx.save();
      fxCtx.globalAlpha = la * .85;
      fxCtx.drawImage(goldGlow, ls.x - lSize, ls.y - lSize, lSize * 2, lSize * 2);
      fxCtx.restore();
      drawFourPointStar(fxCtx, ls.x, ls.y, ls.r * 3.6, la * .82, "rgba(255,248,214,");
      if (!reduced){
        ls.x += ls.drift * seconds;
        ls.y += Math.sin(t * .0002 + ls.p1) * .65 * seconds;
        if (ls.x > W + 8) ls.x = -8;
      }
    }

    /* crystalline star-birth choreography on foreground fx canvas (above hero art!) */
    for (var bi = starBirths.length - 1; bi >= 0; bi--){
      var sb = starBirths[bi];
      var age = (t - sb.start) / sb.duration;
      if (age >= 1){
        if (litStars.length >= 26) litStars.shift();
        litStars.push(makeLitStar(sb.tx, sb.ty));
        starBirths.splice(bi, 1);
        continue;
      }
      var flightEnd = .56;
      if (age < flightEnd){
        var fp = easeInOutCubic(age / flightEnd);
        var inv = 1 - fp;
        var wx = inv * inv * sb.sx + 2 * inv * fp * sb.cx + fp * fp * sb.tx;
        var wy = inv * inv * sb.sy + 2 * inv * fp * sb.cy + fp * fp * sb.ty;
        sb.trail.push({ x: wx, y: wy });
        if (sb.trail.length > 18) sb.trail.shift();

        for (var ti = 1; ti < sb.trail.length; ti++){
          var tk = ti / sb.trail.length;
          fxCtx.beginPath();
          fxCtx.moveTo(sb.trail[ti - 1].x, sb.trail[ti - 1].y);
          fxCtx.lineTo(sb.trail[ti].x, sb.trail[ti].y);
          fxCtx.strokeStyle = "rgba(182,244,255," + (tk * tk * .75).toFixed(3) + ")";
          fxCtx.lineWidth = tk * 2.8;
          fxCtx.lineCap = "round";
          fxCtx.stroke();
        }
        fxCtx.save();
        fxCtx.globalAlpha = .96;
        fxCtx.drawImage(goldGlow, wx - 18, wy - 18, 36, 36);
        fxCtx.restore();
        drawFourPointStar(fxCtx, wx, wy, 8.5, .95, "rgba(255,250,224,");
      } else {
        var bp = (age - flightEnd) / (1 - flightEnd);
        var be = easeOutQuart(bp);
        for (var tj = 1; tj < sb.trail.length; tj++){
          var tjk = (tj / sb.trail.length) * (1 - Math.min(1, bp * 2.2));
          if (tjk <= .01) continue;
          fxCtx.beginPath();
          fxCtx.moveTo(sb.trail[tj - 1].x, sb.trail[tj - 1].y);
          fxCtx.lineTo(sb.trail[tj].x, sb.trail[tj].y);
          fxCtx.strokeStyle = "rgba(182,244,255," + (tjk * .55).toFixed(3) + ")";
          fxCtx.lineWidth = tjk * 2.2;
          fxCtx.stroke();
        }
        var ringR = 5 + be * 44;
        var ringA = (1 - bp) * .68;
        fxCtx.beginPath();
        fxCtx.arc(sb.tx, sb.ty, ringR, 0, Math.PI * 2);
        fxCtx.strokeStyle = "rgba(175,238,255," + ringA.toFixed(3) + ")";
        fxCtx.lineWidth = 1.25 * (1 - bp * .5);
        fxCtx.stroke();

        var bloomSize = 22 + be * 18;
        fxCtx.save();
        fxCtx.globalAlpha = (1 - bp * .4) * .95;
        fxCtx.drawImage(goldGlow, sb.tx - bloomSize, sb.ty - bloomSize, bloomSize * 2, bloomSize * 2);
        fxCtx.restore();
        drawFourPointStar(fxCtx, sb.tx, sb.ty, 19 * Math.sin(bp * Math.PI * .78 + .25), (1 - bp * .3), "rgba(255,250,226,");
      }
    }

    /* meteors */
    if (!reduced && t > nextMeteor){
      nextMeteor = t + 4500 + Math.random() * 6800;
      var fromLeft = Math.random() < .5;
      meteors.push({
        x: fromLeft ? Math.random() * W * .45 : W * .55 + Math.random() * W * .45,
        y: Math.random() * H * .28,
        vx: (fromLeft ? 1 : -1) * (6.2 + Math.random() * 3.2),
        vy: 3.4 + Math.random() * 1.8,
        life: 0, max: 62 + Math.random() * 28
      });
    }
    for (var m = meteors.length - 1; m >= 0; m--){
      var mt = meteors[m];
      mt.x += mt.vx; mt.y += mt.vy; mt.life++;
      var fade = Math.sin(Math.PI * Math.min(1, mt.life / mt.max)) * Math.max(.2, skyScrollFade);
      var tailX = mt.x - mt.vx * 13, tailY = mt.y - mt.vy * 13;
      var grad = fxCtx.createLinearGradient(mt.x, mt.y, tailX, tailY);
      grad.addColorStop(0, "rgba(235,250,255," + (.9 * fade).toFixed(3) + ")");
      grad.addColorStop(.35, "rgba(130,215,255," + (.48 * fade).toFixed(3) + ")");
      grad.addColorStop(1, "rgba(130,215,255,0)");
      fxCtx.beginPath();
      fxCtx.moveTo(mt.x, mt.y); fxCtx.lineTo(tailX, tailY);
      fxCtx.strokeStyle = grad; fxCtx.lineWidth = 1.6; fxCtx.lineCap = "round";
      fxCtx.stroke();
      fxCtx.beginPath();
      fxCtx.arc(mt.x, mt.y, 1.8, 0, Math.PI * 2);
      fxCtx.fillStyle = "rgba(255,255,255," + fade.toFixed(3) + ")";
      fxCtx.fill();
      if (mt.life >= mt.max) meteors.splice(m, 1);
    }

    /* cursor butterfly luminous pursuit trail on foreground fx canvas */
    for (var ci = cursorTrail.length - 1; ci >= 0; ci--){
      if (t - cursorTrail[ci].t > 720) cursorTrail.splice(ci, 1);
    }
    if (cursorTrail.length > 2){
      for (var cj = 1; cj < cursorTrail.length; cj++){
        var p0 = cursorTrail[cj - 1], p1 = cursorTrail[cj];
        var ageRatio = 1 - (t - p1.t) / 720;
        var posRatio = cj / cursorTrail.length;
        var alpha = Math.max(0, Math.min(1, ageRatio * posRatio));
        if (alpha <= .02) continue;
        fxCtx.beginPath();
        fxCtx.moveTo(p0.x, p0.y);
        fxCtx.lineTo(p1.x, p1.y);
        fxCtx.strokeStyle = "rgba(96,192,255," + (alpha * .28).toFixed(3) + ")";
        fxCtx.lineWidth = alpha * 4.4;
        fxCtx.lineCap = "round";
        fxCtx.stroke();

        fxCtx.beginPath();
        fxCtx.moveTo(p0.x, p0.y);
        fxCtx.lineTo(p1.x, p1.y);
        fxCtx.strokeStyle = "rgba(225,251,255," + (alpha * .58).toFixed(3) + ")";
        fxCtx.lineWidth = alpha * 1.4;
        fxCtx.lineCap = "round";
        fxCtx.stroke();
      }
    }

    /* fine stardust motes & curved 4-point glints on foreground fx canvas */
    for (var s = sparks.length - 1; s >= 0; s--){
      var sp = sparks[s];
      sp.life++;
      sp.vx *= .968;
      sp.vy = sp.vy * .968 - .011;
      sp.x += sp.vx + Math.sin(sp.life * .14 + sp.phase) * .16;
      sp.y += sp.vy;
      var k = 1 - sp.life / sp.max;
      if (k <= 0){ sparks.splice(s, 1); continue; }
      var col = sp.violet ? "rgba(195,185,255," : "rgba(175,235,255,";
      if (sp.glint){
        drawFourPointStar(fxCtx, sp.x, sp.y, 4.4 * k + 1, k * .88, col);
      } else {
        fxCtx.beginPath();
        fxCtx.arc(sp.x, sp.y, sp.r * k + .2, 0, Math.PI * 2);
        fxCtx.fillStyle = col + (k * .88).toFixed(3) + ")";
        fxCtx.fill();
      }
    }
  }

  /* ================= intricate Flare & Dim Star butterflies ================= */
  var butterflies = [], heroBf = null, heroBfState = null, cursorBf = null;
  function bfSide(far, dim){
    var fore = far ? "bf-far" : (dim ? "bf-dim-fore" : "bf-fore");
    var hind = far ? "bf-far" : (dim ? "bf-dim-hind" : "bf-hind");
    return '<g class="bf-hind">' +
        '<path d="M94 78 C77 71 56 73 43 81 C38 85 38 91 44 93 C37 98 39 104 46 105 ' +
          'C43 111 49 116 57 112 C70 106 84 95 91 86 C94 82 95 80 94 78 Z" ' +
          'fill="url(#' + hind + ')" stroke="rgba(198,247,255,.78)" stroke-width=".95"/>' +
        '<path d="M55 106 C46 113 37 121 25 126 C35 117 43 108 48 98 Z" ' +
          'fill="url(#' + hind + ')" opacity=".84"/>' +
        '<path d="M94 78 C78 78 65 82 54 91 L87 84 Z" fill="url(#bf-crystal)" opacity=".45"/>' +
        '<g stroke="rgba(242,254,255,.48)" stroke-width=".72" fill="none" stroke-linecap="round">' +
          '<path d="M93 79 C75 77 58 79 45 85"/>' +
          '<path d="M92 81 C77 85 62 92 48 99"/>' +
          '<path d="M91 84 C77 92 63 101 52 109"/>' +
          '<path d="M68 83 C60 88 53 94 45 102"/>' +
        '</g>' +
        '<circle cx="51" cy="87" r=".95" fill="rgba(245,254,255,.82)"/>' +
        '<circle cx="53" cy="100" r=".8" fill="rgba(215,249,255,.72)"/>' +
        '<circle cx="42" cy="112" r=".7" fill="rgba(235,253,255,.68)"/>' +
      '</g>' +
      '<g class="bf-fore">' +
        '<path d="M96 74 C88 45 68 18 37 2 C31 -1 26 3 28 11 C32 35 42 58 58 70 ' +
          'C70 79 86 80 96 74 Z" fill="url(#' + fore + ')" ' +
          'stroke="rgba(205,248,255,.9)" stroke-width="1"/>' +
        '<path d="M96 74 C86 54 74 38 60 28 C66 46 72 60 82 71 Z" fill="url(#bf-crystal)" opacity=".65"/>' +
        '<path d="M95 73 C84 46 65 22 38 4" stroke="rgba(255,255,255,.76)" stroke-width=".95" fill="none" stroke-linecap="round"/>' +
        '<g stroke="rgba(240,253,255,.5)" stroke-width=".72" fill="none" stroke-linecap="round">' +
          '<path d="M94 73 C77 50 57 30 35 12"/>' +
          '<path d="M94 74 C74 58 53 44 33 31"/>' +
          '<path d="M94 75 C77 66 57 59 40 50"/>' +
          '<path d="M74 42 C63 37 52 36 42 38"/>' +
          '<path d="M68 56 C58 53 49 53 41 56"/>' +
        '</g>' +
        '<circle cx="38" cy="10" r="1.2" fill="rgba(255,255,255,.92)"/>' +
        '<circle cx="44" cy="21" r=".95" fill="rgba(220,250,255,.82)"/>' +
        '<circle cx="52" cy="36" r=".85" fill="rgba(205,246,255,.72)"/>' +
        '<circle cx="45" cy="45" r=".7" fill="rgba(235,252,255,.74)"/>' +
      '</g>';
  }
  function butterflySVG(variant){
    var dim = variant === "dim";
    return '<svg viewBox="0 0 180 140" width="100%" height="100%" aria-hidden="true">' +
      '<g class="bf-far" opacity=".54" transform="translate(13,-5)">' + bfSide(true, dim) + '</g>' +
      '<path d="M103 69 C93 76 78 84 62 90 C57 92 58 96 63 95 C79 92 95 83 103 75 Z" fill="url(#bf-body)"/>' +
      '<ellipse cx="100" cy="71" rx="8.2" ry="5" fill="url(#bf-body)" transform="rotate(-24 100 71)"/>' +
      '<circle cx="108" cy="66" r="3" fill="#e8fbff"/>' +
      '<path d="M110 63 C117 55 124 50 133 48 M109 62 C113 52 120 46 126 42" ' +
        'stroke="rgba(224,250,255,.78)" stroke-width=".85" fill="none" stroke-linecap="round"/>' +
      '<circle cx="133" cy="48" r="1.15" fill="#ffffff"/>' +
      '<circle cx="126" cy="42" r="1.05" fill="#ffffff"/>' +
      '<ellipse cx="98" cy="72" rx="15" ry="9.5" fill="url(#bf-core)"/>' +
      '<g class="bf-near">' + bfSide(false, dim) + '</g>' +
    '</svg>';
  }
  function setFlap(parts, f){
    var aF = -8 + (1 - f) * 12, syF = .18 + .87 * f, sxF = 1 - (1 - f) * .025;
    var aH = -4 + (1 - f) * 15, syH = f > 0 ? .45 + .55 * f : .45 + .3 * f;
    parts.fore.setAttribute("transform",
      "translate(96 74) rotate(" + aF.toFixed(1) + ") scale(" + sxF.toFixed(3) + " " + syF.toFixed(3) + ") translate(-96 -74)");
    parts.hind.setAttribute("transform",
      "translate(96 74) rotate(" + aH.toFixed(1) + ") scale(1 " + syH.toFixed(3) + ") translate(-96 -74)");
  }
  function bfParts(el){
    return {
      nearFore: el.querySelector(".bf-near .bf-fore"),
      nearHind: el.querySelector(".bf-near .bf-hind"),
      farFore: el.querySelector(".bf-far .bf-fore"),
      farHind: el.querySelector(".bf-far .bf-hind")
    };
  }
  function flightCycle(t, period, offset){
    var c = ((t + offset) % period) / period;
    var burst = 1.05 / period;
    if (c < burst){
      var u = c / burst;
      var env = Math.sin(Math.PI * Math.min(1, u * 1.15));
      var f = .08 + .88 * Math.cos(u * Math.PI * 6) * (.35 + .65 * env);
      return { f: f, bob: -Math.sin(u * Math.PI * 6 - .7) * env,
               pitch: Math.sin(u * Math.PI * 6 - .7) * env, push: env };
    }
    var v = (c - burst) / (1 - burst);
    var settle = Math.min(1, v * 4);
    var f2 = .96 + (.52 - .96) * (settle * settle * (3 - 2 * settle))
             + Math.sin(v * Math.PI * 2.2) * .09 * settle;
    return { f: f2, bob: Math.sin(v * Math.PI * 2) * .35 - v * .3,
             pitch: Math.sin(v * Math.PI * 2 + .8) * .3, push: 0 };
  }
  function driveFlap(state, t){
    var fl = flightCycle(t, state.period, state.offset);
    var flFar = flightCycle(t - .07, state.period, state.offset);
    setFlap({ fore: state.parts.nearFore, hind: state.parts.nearHind }, fl.f);
    setFlap({ fore: state.parts.farFore, hind: state.parts.farHind }, flFar.f);
    return fl;
  }
  function makeButterfly(size, opacity, blur, variant){
    var el = document.createElement("div");
    el.className = "butterfly";
    el.setAttribute("aria-hidden", "true");
    el.style.width = size + "px";
    el.style.height = (size * 140 / 180) + "px";
    el.style.opacity = opacity;
    if (blur) el.style.filter =
      "drop-shadow(0 0 10px rgba(111,211,255,.65)) blur(" + blur + "px)";
    el.innerHTML = butterflySVG(variant);
    document.body.appendChild(el);
    return el;
  }
  function initButterflies(){
    if (reduced) return;
    var depths = [
      { size: 46, opacity: .72, blur: 0, variant: "flare" },
      { size: 36, opacity: .60, blur: .35, variant: "dim" },
      { size: 28, opacity: .44, blur: 1.1, variant: "dim" }
    ];
    var count = window.innerWidth < 760 ? 1 : 3;
    for (var i = 0; i < count; i++){
      var d = depths[i];
      var el = makeButterfly(d.size, d.opacity, d.blur, d.variant);
      butterflies.push({
        el: el, parts: bfParts(el),
        x: Math.random() * window.innerWidth,
        baseY: window.innerHeight * (.14 + Math.random() * .6),
        phase: Math.random() * Math.PI * 2,
        speed: .28 + Math.random() * .34,
        dir: Math.random() < .5 ? 1 : -1,
        bobAmp: 10 + Math.random() * 18,
        size: d.size,
        period: 3.1 + Math.random() * 1.3,
        offset: Math.random() * 4,
        lastTrail: 0
      });
    }
    heroBf = document.createElement("div");
    heroBf.className = "butterfly hero-butterfly";
    heroBf.setAttribute("aria-hidden", "true");
    heroBf.innerHTML = butterflySVG("flare");
    document.getElementById("hero").appendChild(heroBf);
    heroBfState = { parts: bfParts(heroBf), period: 3.6, offset: .4, bob: 0, pitch: 0 };

    if (finePointer){
      var cbEl = document.createElement("div");
      cbEl.className = "cursor-butterfly";
      cbEl.setAttribute("aria-hidden", "true");
      cbEl.style.width = "44px";
      cbEl.style.height = (44 * 140 / 180).toFixed(1) + "px";
      cbEl.innerHTML = butterflySVG("flare");
      document.body.appendChild(cbEl);
      cursorBf = {
        el: cbEl, parts: bfParts(cbEl),
        x: -100, y: -100, vx: 0, vy: 0,
        orbitAngle: 0, flapPhase: 0,
        dir: 1, tilt: 0, lastSpark: 0
      };
    }
  }
  function moveButterflies(t, dt){
    var ts = t / 1000;
    for (var i = 0; i < butterflies.length; i++){
      var b = butterflies[i];
      var fl = driveFlap(b, ts);
      b.x += b.speed * b.dir * (1 + fl.push * .9);
      if (b.dir > 0 && b.x > W + 90){ b.x = -90; b.baseY = H * (.12 + Math.random() * .64); }
      if (b.dir < 0 && b.x < -90){ b.x = W + 90; b.baseY = H * (.12 + Math.random() * .64); }
      var y = b.baseY + Math.sin(ts * .7 + b.phase) * b.bobAmp + fl.bob * 7;
      var tilt = fl.pitch * 7 + Math.cos(ts * .7 + b.phase) * 4;
      var flip = b.dir > 0 ? 1 : -1;
      b.el.style.transform =
        "translate(" + b.x.toFixed(1) + "px," + y.toFixed(1) + "px) rotate(" +
        (tilt * flip).toFixed(1) + "deg) scaleX(" + flip + ")";
      if (t - b.lastTrail > 160 && Math.random() < .65){
        b.lastTrail = t;
        spawnSparks(b.x + b.size * .46, y + b.size * .35, 1, .12);
      }
    }
    if (heroBfState){
      var hf = driveFlap(heroBfState, ts);
      heroBfState.bob = hf.bob * 9;
      heroBfState.pitch = hf.pitch * 6;
    }

    /* Cursor companion butterfly: spring-damped pursuit + tilted orbit + ribbon trail */
    if (cursorBf && finePointer && pointer.active){
      var cb = cursorBf;
      var step = Math.min(.035, Math.max(.004, dt || .016));
      cb.orbitAngle += step * (pointer.hover ? 2.65 : 1.95);

      var rx = (pointer.hover ? 28 : 36) + Math.sin(ts * .85) * 6;
      var ry = (pointer.hover ? 17 : 21) + Math.cos(ts * .65) * 4;
      var ox = Math.cos(cb.orbitAngle) * rx;
      var oy = Math.sin(cb.orbitAngle) * ry;
      /* tilt orbit ellipse -22 deg for graceful 3D feel */
      var cosT = .927, sinT = -.375;
      var tx = pointer.x + ox * cosT - oy * sinT;
      var ty = pointer.y + ox * sinT + oy * cosT;

      var stiffness = 24.0, damping = 6.4;
      var ax = (tx - cb.x) * stiffness - cb.vx * damping;
      var ay = (ty - cb.y) * stiffness - cb.vy * damping;
      cb.vx += ax * step;
      cb.vy += ay * step;
      var spd = Math.hypot(cb.vx, cb.vy);
      if (spd > 1350){
        cb.vx *= 1350 / spd;
        cb.vy *= 1350 / spd;
        spd = 1350;
      }
      cb.x += cb.vx * step;
      cb.y += cb.vy * step;

      if (cb.vx > 20) cb.dir = 1;
      else if (cb.vx < -20) cb.dir = -1;

      cb.flapPhase += step * (1 + Math.min(2.3, spd * .0036));
      var cFl = driveFlap({ parts: cb.parts, period: 2.3, offset: 0 }, cb.flapPhase);

      var targetTilt = Math.max(-24, Math.min(24, cb.vy * .038)) + cFl.pitch * 5;
      cb.tilt += (targetTilt - cb.tilt) * .18;
      var cScale = pointer.down ? 1.12 : pointer.hover ? .92 : 1;

      cb.el.style.transform =
        "translate(" + (cb.x - 22).toFixed(1) + "px," + (cb.y - 17 + cFl.bob * 4.5).toFixed(1) +
        "px) rotate(" + cb.tilt.toFixed(1) + "deg) scaleX(" + (cb.dir * cScale).toFixed(3) + ") scaleY(" + cScale.toFixed(3) + ")";

      cursorTrail.push({ x: cb.x - cb.dir * 5, y: cb.y + 2 + cFl.bob * 4.5, t: t });
      if (cursorTrail.length > 44) cursorTrail.shift();

      if (t - cb.lastSpark > (spd > 180 ? 36 : 95)){
        cb.lastSpark = t;
        spawnSparks(cb.x - cb.dir * 6, cb.y + 3, spd > 220 ? 2 : 1, .22 + Math.min(.5, spd * .0006));
      }
    }
  }

  /* ================= gallery & navigation ================= */
  var hero = document.getElementById("hero");
  var artwork = [
    { title: "群蝶入海", image: "butterfly-sea", mobile: "butterfly-sea-mobile", alt: "蓝蝶与花海之间，守岸人向漂泊者张开双臂。" },
    { title: "极光漫步", image: "starlit-tide", alt: "守岸人赤足踏在发光的海面上，头顶是星海与极光。" },
    { title: "月下潮汐", image: "moonlit-shore", alt: "守岸人独自站在月夜的海岸边，裙摆的星光拖在潮汐里。" }
  ];
  var artIndex = 0;
  var heroImage = document.getElementById("hero-img");
  function changeArtwork(step){
    artIndex = (artIndex + step + artwork.length) % artwork.length;
    var art = artwork[artIndex];
    document.getElementById("mobile-art").srcset = "assets/" + (art.mobile || art.image) + ".webp";
    heroImage.src = "assets/" + art.image + ".webp";
    heroImage.alt = art.alt;
    heroImage.parentElement.dataset.art = artIndex;
    hero.style.setProperty("--scene-art", "url(assets/" + art.image + ".webp)");
    document.getElementById("art-title").textContent = art.title;
    document.getElementById("art-index").textContent = "0" + (artIndex + 1);
  }
  document.getElementById("prev-art").addEventListener("click", function(){ changeArtwork(-1); });
  document.getElementById("next-art").addEventListener("click", function(){ changeArtwork(1); });

  var menuButton = document.querySelector(".menu");
  var chapters = document.getElementById("chapters");
  function setMenu(open){
    chapters.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", String(open));
  }
  menuButton.addEventListener("click", function(){ setMenu(!chapters.classList.contains("open")); });
  document.addEventListener("click", function(event){
    if (!menuButton.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", function(event){
    if (event.key === "Escape" && chapters.classList.contains("open")){
      setMenu(false);
      menuButton.focus();
    }
  });

  var chapterLinks = Array.from(document.querySelectorAll("#chapters a, .piano-link"));
  var chapterTargets = chapterLinks.map(function(link){ return document.querySelector(link.hash); });
  function syncChapter(){
    var current = 0;
    var threshold = document.querySelector(".mast").offsetHeight + window.innerHeight * .22;
    chapterTargets.forEach(function(target, index){
      if (target && target.getBoundingClientRect().top <= threshold) current = index;
    });
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) current = chapterLinks.length - 1;
    chapterLinks.forEach(function(link, index){
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  window.addEventListener("scroll", syncChapter, { passive: true });
  window.addEventListener("resize", syncChapter);
  syncChapter();

  /* ================= scroll-driven scenes ================= */
  var watchScene = document.getElementById("watch-scene");
  var watchGlow = document.getElementById("watch-glow");
  var watchCount = document.getElementById("watch-count");
  var tlDots = document.getElementById("tl-dots").children;
  var shoreScene = document.getElementById("shore-scene");
  var shore = document.getElementById("shore");
  var shoreImg = document.getElementById("shore-img");
  var shoreCaption = document.getElementById("shore-caption");
  var tl = document.getElementById("tl");
  var tlArticles = tl.querySelectorAll("article");
  var progressEl = document.getElementById("tide-progress");

  function clamp01(v){ return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(p, a, b){ return clamp01((p - a) / (b - a)); }
  function ease(v){ return v * v * (3 - 2 * v); }
  function sceneProgress(el){
    var total = el.offsetHeight - window.innerHeight;
    if (total <= 0) return 0;
    return clamp01(-el.getBoundingClientRect().top / total);
  }
  var scrub = { hero: 0, watch: 0, shore: 0, init: false };
  var watchApplied = false, watchIndex = -1;

  function applyHero(p){
    if (heroBf){
      var fp = ease(seg(p, .12, .92));
      var hw = hero.clientWidth, hh = hero.clientHeight;
      var bx = -hw * .14 + hw * 1.02 * fp;
      var by = hh * (.72 - .58 * fp) - Math.sin(fp * Math.PI) * hh * .14
               + (heroBfState ? heroBfState.bob : 0);
      var bScale = .55 + .55 * fp;
      var bTilt = -9 + 15 * fp + (heroBfState ? heroBfState.pitch : 0);
      heroBf.style.opacity =
        (ease(seg(p, .12, .3)) * (1 - ease(seg(p, .86, 1)))).toFixed(3);
      heroBf.style.transform = "translate(" + bx.toFixed(1) + "px," + by.toFixed(1) +
        "px) rotate(" + bTilt.toFixed(1) + "deg) scale(" + bScale.toFixed(3) + ")";
    }
  }

  Array.from(tlDots).forEach(function(button, index){
    button.addEventListener("click", function(){
      var sceneTop = watchScene.getBoundingClientRect().top + window.scrollY;
      var travel = watchScene.offsetHeight - window.innerHeight;
      window.scrollTo({ top: sceneTop + travel * index / (tlDots.length - 1), behavior: "smooth" });
    });
  });

  function applyWatch(p){
    var n = tlArticles.length;
    var q = p * (n - 1);
    for (var i = 0; i < n; i++){
      var d = q - i;
      var ad = Math.abs(d);
      var op = ease(clamp01((.74 - ad) / .36));
      var art = tlArticles[i];
      art.style.opacity = op.toFixed(3);
      art.style.transform = "translateY(calc(-50% + " + (-d * 84).toFixed(1) + "px))" +
        " scale(" + (1 - Math.min(ad, 1) * .035).toFixed(3) + ")";
      art.style.filter = ad > .34 && ad < .74
        ? "blur(" + ((ad - .34) * 11).toFixed(1) + "px)" : "";
      art.style.visibility = op <= .01 ? "hidden" : "visible";
      var ghost = art.querySelector(".tl-ghost");
      if (ghost) ghost.style.transform =
        "translate(" + (d * -42).toFixed(1) + "px,-54%)";
    }
    tl.style.setProperty("--tlp", p.toFixed(3));
    watchGlow.style.transform =
      "translateX(" + ((p - .5) * window.innerWidth * .42).toFixed(1) + "px)";
    var idx = Math.round(q);
    if (idx !== watchIndex){
      watchIndex = idx;
      for (var j = 0; j < tlDots.length; j++)
        tlDots[j].setAttribute("aria-pressed", String(j === idx));
      watchCount.textContent = String(idx + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0");
    }
    watchApplied = true;
  }
  function clearWatch(){
    if (!watchApplied) return;
    watchApplied = false;
    for (var i = 0; i < tlArticles.length; i++){
      var art = tlArticles[i];
      art.style.opacity = ""; art.style.transform = "";
      art.style.filter = ""; art.style.visibility = "";
    }
  }

  function applyShore(p){
    var open = ease(seg(p, 0, .55));
    shore.style.clipPath = "inset(" + (10 * (1 - open)).toFixed(2) + "% " +
      (5 * (1 - open)).toFixed(2) + "% round " + (30 * (1 - open)).toFixed(1) + "px)";
    var drift = ease(seg(p, 0, .92));
    shoreImg.style.transform = "scale(" + (1.16 - .14 * drift).toFixed(3) +
      ") translateY(" + (8 - 18 * drift).toFixed(1) + "px)";
    var cap = ease(seg(p, .45, .72));
    shoreCaption.style.opacity = cap.toFixed(3);
    shoreCaption.style.transform = "translateY(" + (30 * (1 - cap)).toFixed(1) + "px)";
  }

  function scrollFx(){
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progressEl.hidden = ratio === 0;
    progressEl.style.width = (ratio * 100).toFixed(2) + "%";

    if (reduced) return;

    var tHero = clamp01(window.scrollY / hero.offsetHeight);
    var tWatch = sceneProgress(watchScene);
    var tShore = sceneProgress(shoreScene);
    if (!scrub.init){
      scrub.hero = tHero; scrub.watch = tWatch; scrub.shore = tShore;
      scrub.init = true;
    }
    scrub.hero += (tHero - scrub.hero) * .09;
    scrub.watch += (tWatch - scrub.watch) * .09;
    scrub.shore += (tShore - scrub.shore) * .09;

    if (tHero < 1 || scrub.hero < .999) applyHero(scrub.hero);
    if (window.innerHeight >= 620) applyWatch(scrub.watch);
    else clearWatch();
    applyShore(scrub.shore);
  }

  /* ================= main loop ================= */
  var lastFrameT = performance.now();
  function loop(t){
    var dt = (t - lastFrameT) / 1000;
    lastFrameT = t;
    drawSky(t);
    if (!reduced){
      moveButterflies(t, dt);
      if (finePointer && pointer.active){
        orb.x += (pointer.x - orb.x) * .12;
        orb.y += (pointer.y - orb.y) * .12;
        ring.x += (pointer.x - ring.x) * .45;
        ring.y += (pointer.y - ring.y) * .45;
        var targetScale = pointer.down ? .76 : pointer.hover ? 1.32 : 1;
        ring.scale += (targetScale - ring.scale) * .24;
        var press = pointer.down ? .72 : 1;
        orbEl.style.transform = "translate(" + (orb.x - 42).toFixed(1) + "px," + (orb.y - 42).toFixed(1) + "px) scale(" + press + ")";
        ringEl.style.transform = "translate(" + (ring.x - 8).toFixed(1) + "px," + (ring.y - 8).toFixed(1) + "px) rotate(" + ((t * .02) % 360).toFixed(1) + "deg) scale(" + ring.scale.toFixed(3) + ")";
      }
      scrollFx();
      requestAnimationFrame(loop);
    }
  }
  resize();
  initButterflies();
  if (reduced){ drawSky(0); scrollFx(); window.addEventListener("scroll", scrollFx, { passive: true }); }
  else { requestAnimationFrame(loop); }
  window.addEventListener("resize", function(){
    resize();
    if (reduced) drawSky(0);
  });

  /* ================= pointer: butterfly pursuit, sparks, ripples ================= */
  var lastTrail = { x: -999, y: -999 };
  window.addEventListener("pointermove", function(e){
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.hover = Boolean(e.target && e.target.closest && e.target.closest("a, button"));
    if (!pointer.active){
      pointer.active = true;
      orb.x = ring.x = e.clientX; orb.y = ring.y = e.clientY;
      if (cursorBf){
        cursorBf.x = e.clientX - 54;
        cursorBf.y = e.clientY + 26;
        cursorBf.vx = 90; cursorBf.vy = -40;
        cursorBf.el.style.opacity = 1;
      }
      if (finePointer && !reduced){ orbEl.style.opacity = 1; ringEl.style.opacity = 1; }
    }
    var dx = e.clientX - lastTrail.x, dy = e.clientY - lastTrail.y;
    if (!reduced && dx * dx + dy * dy > 320){
      lastTrail.x = e.clientX; lastTrail.y = e.clientY;
      spawnSparks(e.clientX, e.clientY, 1, .22);
    }
  }, { passive: true });

  document.addEventListener("pointerleave", function(){
    pointer.active = false;
    orbEl.style.opacity = 0; ringEl.style.opacity = 0;
    if (cursorBf) cursorBf.el.style.opacity = 0;
  });

  function rippleAt(x, y, size, delay){
    if (reduced) return;
    var r = document.createElement("div");
    r.className = "ripple";
    r.style.left = x + "px"; r.style.top = y + "px";
    r.style.width = size + "px"; r.style.height = size + "px";
    r.style.animationDelay = (delay || 0) + "ms";
    document.body.appendChild(r);
    setTimeout(function(){ r.remove(); }, 1250 + (delay || 0));
  }
  window.addEventListener("pointerdown", function(e){
    pointer.down = true;
    rippleAt(e.clientX, e.clientY, 102, 0);
    rippleAt(e.clientX, e.clientY, 62, 110);
    spawnSparks(e.clientX, e.clientY, 10, .92);
  }, { passive: true });
  window.addEventListener("pointerup", function(){ pointer.down = false; }, { passive: true });
  window.addEventListener("pointercancel", function(){ pointer.down = false; }, { passive: true });

  /* ================= scroll reveal ================= */
  var revealTargets = Array.from(document.querySelectorAll("[data-reveal]"));
  function revealVisible(){
    var limit = window.innerHeight * 1.05;
    revealTargets = revealTargets.filter(function(el){
      if (el.getBoundingClientRect().top <= limit){
        el.classList.add("in");
        return false;
      }
      return true;
    });
  }
  if (reduced || !("IntersectionObserver" in window)){
    revealTargets.forEach(function(el){ el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting){
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: .08, rootMargin: "0px 0px 8% 0px" });
    revealTargets.forEach(function(el){ io.observe(el); });
    window.addEventListener("hashchange", function(){ setTimeout(revealVisible, 60); });
    revealVisible();
  }

  /* ---- light a star (global Supabase persistence + local fallback) ---- */
  var SUPABASE_REST = "https://qtwkkiqaqtkpubypkuqh.supabase.co/rest/v1";
  var SUPABASE_KEY = "sb_publishable_2iVSWxLlPi4k08cZFbA94Q_8dsPGKkX";
  var lit = 0;
  var serverLit = null;
  var pendingStars = 0;
  var lastStarClick = 0;
  var countEl = document.getElementById("lit-count");
  var whisperEl = document.getElementById("lit-whisper");
  var lightBtn = document.getElementById("light-btn");
  var orbIcon = lightBtn.querySelector(".star-orb");

  function updateLitStatus(n){
    countEl.textContent = "已为她点亮 " + n + " 颗星";
    if (n === 0) whisperEl.textContent = "黑海岸的共享星海，等待第一颗星亮起。";
    else if (n < 5) whisperEl.textContent = "星尘已汇入黑海岸的共享星海。";
    else if (n < 12) whisperEl.textContent = "群星渐明，来自各地的微光正在改写泰缇斯的演算。";
    else whisperEl.textContent = "繁星相连，此夜的黑海岸永不孤寂。";
  }

  function hydrateSkyStars(n){
    if (litStars.length || !n) return;
    var restoreCount = Math.min(n, 24);
    for (var ri = 0; ri < restoreCount; ri++) litStars.push(makeLitStar());
  }

  try {
    var cachedGlobal = Number(localStorage.getItem("shorekeeper.globalStars"));
    if (Number.isSafeInteger(cachedGlobal) && cachedGlobal >= 0){
      lit = cachedGlobal;
      updateLitStatus(lit);
      hydrateSkyStars(lit);
    } else {
      updateLitStatus(0);
    }
  } catch (error) {
    updateLitStatus(0);
  }

  if (typeof fetch === "function"){
    fetch(SUPABASE_REST + "/star_counter?id=eq.shorekeeper&select=count", {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      cache: "no-store"
    })
    .then(function(res){ return res.ok ? res.json() : Promise.reject(res.status); })
    .then(function(rows){
      var remote = rows && rows[0] ? Number(rows[0].count) : NaN;
      if (Number.isSafeInteger(remote) && remote >= 0){
        serverLit = remote;
        lit = Math.max(pendingStars, serverLit + pendingStars);
        updateLitStatus(lit);
        hydrateSkyStars(lit);
        try { localStorage.setItem("shorekeeper.globalStars", String(serverLit)); } catch (e) {}
      }
    })
    .catch(function(){ /* Keep cached count if offline or blocked. */ });
  }

  lightBtn.addEventListener("click", function(e){
    var now = performance.now();
    if (now - lastStarClick < 220) return;
    lastStarClick = now;

    pendingStars++;
    lit = (serverLit !== null ? Math.max(lit + 1, serverLit + pendingStars) : lit + 1);
    updateLitStatus(lit);
    try { localStorage.setItem("shorekeeper.globalStars", String(lit)); } catch (error) {}

    if (typeof fetch === "function"){
      fetch(SUPABASE_REST + "/rpc/light_shorekeeper_star", {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: "{}"
      })
      .then(function(res){ return res.ok ? res.json() : Promise.reject(res.status); })
      .then(function(newCount){
        pendingStars = Math.max(0, pendingStars - 1);
        var remote = Number(newCount);
        if (Number.isSafeInteger(remote) && remote >= 0){
          serverLit = serverLit === null ? remote : Math.max(serverLit, remote);
          lit = Math.max(lit, serverLit + pendingStars);
          updateLitStatus(lit);
          try { localStorage.setItem("shorekeeper.globalStars", String(serverLit)); } catch (err) {}
        }
      })
      .catch(function(){
        pendingStars = Math.max(0, pendingStars - 1);
      });
    }

    var r = orbIcon.getBoundingClientRect();
    var sx = r.left ? (r.left + r.width / 2) : (e.clientX || W * .25);
    var sy = r.top ? (r.top + r.height / 2) : (e.clientY || H * .6);
    var tx = W * (.22 + Math.random() * .60);
    var ty = H * (.09 + Math.random() * .34);

    if (reduced){
      if (litStars.length >= 26) litStars.shift();
      litStars.push(makeLitStar(tx, ty));
      return;
    }

    var cx = (sx + tx) * .5 + (Math.random() - .5) * W * .14;
    var cy = Math.min(sy, ty) - H * (.08 + Math.random() * .08);
    starBirths.push({
      sx: sx, sy: sy,
      cx: cx, cy: cy,
      tx: tx, ty: ty,
      start: performance.now(),
      duration: 980,
      trail: [{ x: sx, y: sy }]
    });
    spawnSparks(sx, sy, 14, 1.05);
  });

  /* ---- quotes + official Kuro Wiki voice playback ---- */
  var quotes = [
    {
      text: "你离开后，我曾不止一次设想再见的情景……但真到了这一刻，我最想和你说的，原来只是这句话……欢迎回来，欢迎回到这片海岸，也欢迎你……再次来到我的身边。",
      from: "心声 · 一",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543583764634329.wav"
    },
    {
      text: "时间摧折黑花，对海岸和星图造成变化……等待太过漫长，我将尽我所能来对抗时间。",
      from: "心声 · 二",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543584507888064.wav"
    },
    {
      text: "从那天起我就明白，再次见面，是只有我一个人知道的重逢。但不要紧，就算你已经忘记了我们之间的一切，我会记得，一直记得。",
      from: "心声 · 三",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543584990131386.wav"
    },
    {
      text: "下次离开的时候……可以带上我一起吗？在你的身边，和你一起去更多的地方看更多的风景……就像故事里主人翁和同行的伙伴那样……可以吗？",
      from: "心声 · 五",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543584990638640.wav"
    },
    {
      text: "守岸人，这个称呼就很好。它表示，某种因你而有的意义和决心。",
      from: "初奏 · 称呼",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543339421924033.wav"
    },
    {
      text: "如果我也能像其他人那样，简单、直观、清晰地传达出我的感情，如果我也能作出自己的曲子，你可以当我的第一个听众吗？",
      from: "喜好 · 琴声",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543504143827885.wav"
    },
    {
      text: "现在……我的守护，已经不再需要指令了。守护者从不在海岸之外，和其他成员一样，我也是黑海岸的一部分……这是我自己的意志。",
      from: "抱负与意志",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543503410140006.wav"
    },
    {
      text: "明明没有东西跳动，看见你的时候，却总能感到胸腔传来异响……我希望你能给我更多、我想要一直留在你身旁，这种渴望的心情……我很确定，这就是爱。",
      from: "突破 · 终章",
      audio: "https://web-static.kurobbs.com/wiki_audio/1732543572319262438.wav"
    }
  ];
  var qText = document.getElementById("quote-text"),
      qFrom = document.getElementById("quote-from"),
      qNav = document.getElementById("quote-nav"),
      qSection = document.getElementById("voices"),
      voiceBtn = document.getElementById("voice-play"),
      voiceLabel = document.getElementById("voice-label"),
      qIndex = 0, qTimer = null;

  var voiceAudio = new Audio();
  voiceAudio.preload = "none";
  voiceAudio.volume = .92;
  var voiceToken = 0;

  function setDuck(active){
    window.dispatchEvent(new CustomEvent("shore:voice", { detail: { active: active } }));
  }
  function setVoiceUI(state){
    if (state === "loading"){
      voiceBtn.setAttribute("aria-pressed", "true");
      voiceLabel.textContent = "正在连接海岸回音…";
    } else if (state === "playing"){
      voiceBtn.setAttribute("aria-pressed", "true");
      voiceLabel.textContent = "语音播放中 · 点击暂停";
    } else if (state === "error"){
      voiceBtn.setAttribute("aria-pressed", "false");
      voiceLabel.textContent = "语音加载受限，点击重试";
    } else {
      voiceBtn.setAttribute("aria-pressed", "false");
      voiceLabel.textContent = "点击聆听她的语音";
    }
  }
  function stopVoice(){
    voiceToken++;
    if (!voiceAudio.paused) voiceAudio.pause();
    voiceAudio.currentTime = 0;
    setVoiceUI("idle");
    setDuck(false);
  }
  function playQuoteVoice(i){
    var url = quotes[i].audio;
    if (!url) return;
    var tok = ++voiceToken;
    setVoiceUI("loading");
    setDuck(true);
    if (voiceAudio.src !== url) voiceAudio.src = url;
    else voiceAudio.currentTime = 0;
    var p = voiceAudio.play();
    if (p && p.then){
      p.then(function(){
        if (tok === voiceToken) setVoiceUI("playing");
      }).catch(function(err){
        if (tok !== voiceToken) return;
        if (err && err.name === "AbortError") return;
        setVoiceUI("error");
        setDuck(false);
      });
    }
  }
  voiceAudio.addEventListener("ended", function(){
    setVoiceUI("idle");
    setDuck(false);
  });
  voiceAudio.addEventListener("error", function(){
    setVoiceUI("error");
    setDuck(false);
  });

  quotes.forEach(function(q, i){
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = q.from;
    btn.setAttribute("aria-pressed", i === 0 ? "true" : "false");
    btn.addEventListener("click", function(){
      showQuote(i, true);
      restartAuto();
    });
    qNav.appendChild(btn);
  });

  var quoteTransition;
  function showQuote(i, withAudio){
    clearTimeout(quoteTransition);
    qIndex = (i + quotes.length) % quotes.length;
    qText.classList.add("fading"); qFrom.classList.add("fading");
    quoteTransition = setTimeout(function(){
      qText.textContent = quotes[qIndex].text;
      qFrom.textContent = "—— " + quotes[qIndex].from;
      qText.classList.remove("fading"); qFrom.classList.remove("fading");
      Array.prototype.forEach.call(qNav.children, function(b, j){
        b.setAttribute("aria-pressed", j === qIndex ? "true" : "false");
      });
    }, reduced ? 0 : 250);
    if (withAudio) playQuoteVoice(qIndex);
    else if (!voiceAudio.paused) stopVoice();
  }
  qText.textContent = quotes[0].text;
  qFrom.textContent = "—— " + quotes[0].from;

  function restartAuto(){
    if (reduced) return;
    clearInterval(qTimer);
    qTimer = setInterval(function(){
      if (!voiceAudio.paused) return;
      showQuote(qIndex + 1, false);
    }, 6800);
  }
  voiceBtn.addEventListener("click", function(){
    if (!voiceAudio.paused) stopVoice();
    else playQuoteVoice(qIndex);
  });
  document.getElementById("quote-prev").addEventListener("click", function(){ showQuote(qIndex - 1, true); restartAuto(); });
  document.getElementById("quote-next").addEventListener("click", function(){ showQuote(qIndex + 1, true); restartAuto(); });
  qSection.addEventListener("keydown", function(e){
    if (e.key === "ArrowLeft"){ showQuote(qIndex - 1, true); restartAuto(); }
    else if (e.key === "ArrowRight"){ showQuote(qIndex + 1, true); restartAuto(); }
  });
  document.addEventListener("visibilitychange", function(){
    if (document.hidden && !voiceAudio.paused) stopVoice();
  });
  window.addEventListener("shore:piano-active", function(){
    if (!voiceAudio.paused) stopVoice();
  });
  restartAuto();
})();
