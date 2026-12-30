/* 毛毡软糖叠叠乐 · Canvas 2D 引擎（抖音小站转换版）
   玩法：点一下放下毛毡小屋；偏移小于屋宽 10% 为完美并连击加分；
   普通落稳 25 分，连续完美 50 / 75 / 100… 分；三次失误结算。
   同一份状态在 Feed 与详情场景之间共享，切页不丢本局。
   宿主能力走全局 dy：离线音频、云存档最高分（main.js 接入）。 */

  var W = 720;
  var H = 1280;
  var FLOOR_H = 96;
  var WIDTH_TIERS = [120, 140, 160, 184];
  var START_W = 160;
  var LAND_TOLERANCE = 18;
  var MIN_OVERLAP = 36;

  var PALETTES = [
    { body: '#ff9fb8', side: '#f28bab', roof: '#fff3ee', roofShade: '#f3d9cf', trim: '#e56b93', glow: '#fff3b0' },
    { body: '#ffc38f', side: '#f2b879', roof: '#ffe9d6', roofShade: '#f0cfae', trim: '#dd8a4e', glow: '#fff7c4' },
    { body: '#93dcb2', side: '#8fd0aa', roof: '#fff8ef', roofShade: '#ecdcc8', trim: '#58a87c', glow: '#fff3b0' },
    { body: '#8ec9f2', side: '#7fbbe8', roof: '#f7a8c4', roofShade: '#e58bb0', trim: '#5b93c9', glow: '#fff6bf' },
    { body: '#c4a3ec', side: '#b894e3', roof: '#fff6ec', roofShade: '#ead9c4', trim: '#8f68c4', glow: '#ffeeb8' },
    { body: '#ffab91', side: '#f49a80', roof: '#bfe8d2', roofShade: '#9bd3b6', trim: '#d96f52', glow: '#fff3b0' },
    { body: '#f7dc7a', side: '#eccf6e', roof: '#f9c6d8', roofShade: '#eda9c2', trim: '#c9a63d', glow: '#ffffff' },
    { body: '#8fd8ce', side: '#86c9c1', roof: '#fff3e2', roofShade: '#ecd3b8', trim: '#4f9d94', glow: '#fff3b0' }
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* 纯判定函数，单独导出便于自动化测试。
     offset: 本层中心与下层中心的水平偏移；width / belowWidth: 两层宽度。
     combo: 落下之前的连续完美数。 */
  function evaluateLanding(offset, width, belowWidth, combo) {
    var overlap = Math.min(width, belowWidth) - Math.abs(offset) +
      Math.abs(width - belowWidth) / 2;
    overlap = Math.min(overlap, Math.min(width, belowWidth));
    var perfectLine = Math.max(12, width * 0.10);
    if (Math.abs(offset) > belowWidth / 2 + LAND_TOLERANCE || overlap < MIN_OVERLAP) {
      return { kind: 'miss', points: 0, combo: 0, overlap: Math.max(0, overlap) };
    }
    if (Math.abs(offset) <= perfectLine) {
      var nextCombo = combo + 1;
      return {
        kind: 'perfect',
        points: 25 * (nextCombo + 1),
        combo: nextCombo,
        overlap: overlap
      };
    }
    return { kind: 'land', points: 25, combo: 0, overlap: overlap };
  }

  function seeded(seed) {
    var s = (seed * 2654435761) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  var config = {
    onBest: null,        // function(score) 最高分变化时通知宿主存档
    requestDetail: null, // function() Feed 点「全屏挑战」
    vibrate: null,       // function() 轻震动
    fontFamily: 'sans-serif',
    bgSrc: 'art/bg.jpg',
    houseSrcs: null
  };
  function font(weight, size) {
    return weight + ' ' + size + 'px ' + config.fontFamily;
  }

  var state = null;
  function freshState(best) {
    return {
      phase: 'swinging', // swinging | falling | settling | over
      score: 0,
      best: best || 0,
      lives: 3,
      combo: 0,
      floors: [{ cx: W / 2, w: START_W, palette: 0, squash: 0, squashVel: 0, jellyDelay: 0, jellyPower: 0, seed: 7, tilt: 0 }],
      current: null,
      cam: 0,
      camTarget: 0,
      wobble: 0,
      wobbleVel: 0,
      time: 0,
      settleTimer: 0,
      particles: [],
      floaters: [],
      notice: null,
      muted: false,
      started: false,
      spawnY: 318,
      hookPhase: 0,
      hookAmp: 0.45
    };
  }

  function saveBest(v) {
    if (config.onBest) { try { config.onBest(v); } catch (e) { /* 忽略 */ } }
  }

  function spawnCurrent() {
    var level = state.floors.length;
    var tier = WIDTH_TIERS[Math.floor(Math.random() * WIDTH_TIERS.length)];
    state.current = {
      cx: W / 2,
      y: state.spawnY,
      w: tier,
      palette: level % PALETTES.length,
      seed: 100 + level * 13,
      angle: 0,
      phase: Math.random() * Math.PI * 2,
      vy: 0,
      vx: 0,
      rot: 0,
      rotVel: 0,
      state: 'swinging',
      spawnT: 0
    };
    state.phase = 'swinging';
  }

  function reset(best) {
    state = freshState(best != null ? best : (state ? state.best : loadBest()));
    spawnCurrent();
  }
  reset(0);

  /* ---------------- 音效：只播包内离线 MP3 ---------------- */
  var hostSounds = {};
  function playTone(kind, combo) {
    if (state.muted) return;
    try {
      if (typeof dy === 'undefined' || typeof dy.createInnerAudioContext !== 'function') return;
      var key = kind === 'perfect' ? 'perfect' + clamp(combo || 1, 1, 3) : kind;
      if (!hostSounds[key]) {
        var snd = dy.createInnerAudioContext();
        if (snd.onError) snd.onError(function () { /* 静默降级 */ });
        snd.src = 'art/' + key + '.mp3';
        hostSounds[key] = snd;
      } else if (hostSounds[key].seek) {
        hostSounds[key].seek(0);
      }
      hostSounds[key].play();
    } catch (e) { /* 音频不可用不影响本局 */ }
  }
  function stopSounds() {
    Object.keys(hostSounds).forEach(function (k) {
      try { hostSounds[k].stop(); } catch (e) { /* 忽略 */ }
    });
  }

  /* ---------------- 游戏推进 ---------------- */
  function floorTopScreen(level) {
    return 1056 - level * FLOOR_H + state.cam;
  }

  function burst(x, y, count, power) {
    var colors = ['#ff8fab', '#ffd166', '#8fd0aa', '#7fbbe8', '#b894e3', '#fff1f6'];
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = (60 + Math.random() * 260) * (power || 1);
      state.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 190,
        r: 4 + Math.random() * 7,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 9,
        life: 0,
        ttl: 0.85 + Math.random() * 0.55,
        color: colors[i % colors.length],
        heart: Math.random() < 0.16
      });
    }
  }

  function addFloater(text, x, y, color, size) {
    state.floaters.push({ text: text, x: x, y: y, color: color, size: size || 44, age: 0 });
  }

  function release() {
    if (state.phase !== 'swinging' || !state.current) return false;
    state.started = true;
    state.current.state = 'falling';
    state.current.vy = 60;
    state.phase = 'falling';
    playTone('drop');
    return true;
  }

  function settle() {
    var cur = state.current;
    var below = state.floors[state.floors.length - 1];
    var offset = cur.cx - below.cx;
    var result = evaluateLanding(offset, cur.w, below.w, state.combo);

    if (result.kind === 'miss') {
      cur.state = 'tumbling';
      cur.rotVel = (offset >= 0 ? 1 : -1) * (1.6 + Math.random());
      cur.vx = (offset >= 0 ? 1 : -1) * 130;
      cur.vy = 120;
      state.lives -= 1;
      state.combo = 0;
      state.wobbleVel += (offset >= 0 ? -1 : 1) * 0.55;
      state.notice = { text: state.lives > 0 ? '哎呀，滑下去啦' : '', age: 0 };
      playTone('miss');
      if (config.vibrate) config.vibrate();
      state.phase = 'settling';
      state.settleTimer = 0.85;
      return;
    }

    var landedCx = result.kind === 'perfect' ? below.cx : cur.cx;
    var landedW = cur.w;
    var tilt = result.kind === 'perfect' ? 0 : clamp(offset / 1600, -0.055, 0.055);
    if (result.kind === 'perfect') {
      state.combo = result.combo;
      burst(cur.cx, floorTopScreen(state.floors.length) + 8, 64, 1);
      addFloater('完美 +' + result.points, cur.cx, floorTopScreen(state.floors.length) - 66, '#e56b93', 50);
      if (state.combo >= 2) {
        addFloater(state.combo + ' 连击', cur.cx, floorTopScreen(state.floors.length) - 122, '#8f68c4', 36);
      }
      playTone('perfect', state.combo);
    } else {
      state.combo = 0;
      burst(cur.cx, floorTopScreen(state.floors.length) + 14, 14, 0.45);
      addFloater('+' + result.points, cur.cx, floorTopScreen(state.floors.length) - 58, '#7a6a8a', 38);
      playTone('land');
    }

    state.score += result.points;
    if (state.score > state.best) {
      state.best = state.score;
      saveBest(state.best);
    }
    var impact = clamp(cur.vy / 150, 4.5, 8.5);
    state.floors.push({
      cx: landedCx, w: landedW, palette: cur.palette, squash: 0, squashVel: impact,
      jellyDelay: 0, jellyPower: 0, seed: cur.seed, tilt: tilt
    });
    // 果冻压缩波向下传：越往下越晚、越弱
    for (var ji = state.floors.length - 2, depth = 1; ji >= 0; ji--, depth++) {
      state.floors[ji].jellyDelay = depth * 0.05;
      state.floors[ji].jellyPower = impact * Math.pow(0.68, depth);
    }
    state.current = null;
    state.wobbleVel += clamp(offset / 260, -0.7, 0.7);
    if (config.vibrate && result.kind === 'perfect') config.vibrate();
    // 镜头跟随：让塔顶大致停在画面中下部，始终留出足够的下落距离
    state.camTarget = Math.max(0, (state.floors.length - 3) * FLOOR_H - 24);
    state.phase = 'settling';
    state.settleTimer = 0.34;
  }

  function tick(dt) {
    state.time += dt;
    state.cam = lerp(state.cam, state.camTarget, Math.min(1, dt * 5));

    // 塔身软晃：弹簧阻尼，落点越偏晃得越明显
    var spring = -state.wobble * 26 - state.wobbleVel * 4.6;
    state.wobbleVel += spring * dt;
    state.wobble += state.wobbleVel * dt;

    // 史莱姆果冻弹簧：欠阻尼，压扁后回弹过冲再晃几下
    state.floors.forEach(function (f) {
      if (f.jellyDelay > 0) {
        f.jellyDelay -= dt;
        if (f.jellyDelay <= 0 && f.jellyPower) {
          f.squashVel += f.jellyPower;
          f.jellyPower = 0;
        }
      }
      var steps = 3, sdt = dt / steps;
      for (var si = 0; si < steps; si++) {
        var acc = -190 * f.squash - 6.5 * f.squashVel;
        f.squashVel += acc * sdt;
        f.squash += f.squashVel * sdt;
      }
      f.squash = clamp(f.squash, -0.55, 1.05);
    });

    var cur = state.current;
    if (cur && cur.state === 'swinging') {
      state.hookPhase = cur.phase;
      state.hookAmp = 0.66;
    } else {
      // 空钩继续摆，毛线球和绳子不消失
      state.hookPhase += dt * 2.05;
      state.hookAmp = lerp(state.hookAmp, 0.45, Math.min(1, dt * 1.5));
    }
    if (cur && cur.state === 'swinging') {
      var level = state.floors.length;
      var speed = 2.45 + Math.min(1.80, level * 0.09);
      cur.phase += dt * speed;
      var amp = 0.66;
      cur.angle = Math.sin(cur.phase) * amp;
      var rope = 238;
      cur.cx = W / 2 + Math.sin(cur.angle) * rope;
      cur.y = state.spawnY - (1 - Math.cos(cur.angle)) * 46;
      cur.vx = Math.cos(cur.phase) * amp * speed * rope * Math.cos(cur.angle) * 0.32;
      cur.rot = cur.angle * 0.34;
      if (cur.spawnT < 1) cur.spawnT = Math.min(1, cur.spawnT + dt / 0.5);
    } else if (cur && (cur.state === 'falling' || cur.state === 'tumbling')) {
      cur.vy += 2100 * dt;
      cur.y += cur.vy * dt;
      cur.cx += cur.vx * dt;
      cur.vx *= Math.pow(0.35, dt);
      if (cur.state === 'tumbling') {
        cur.rot += cur.rotVel * dt;
      } else {
        cur.rot = lerp(cur.rot, 0, Math.min(1, dt * 9));
        var targetY = floorTopScreen(state.floors.length) + 6;
        if (cur.y >= targetY) {
          cur.y = targetY;
          settle();
        }
      }
    }

    if (state.phase === 'settling') {
      state.settleTimer -= dt;
      if (state.settleTimer <= 0) {
        if (state.lives <= 0) {
          state.phase = 'over';
          state.current = null;
        } else {
          spawnCurrent();
        }
      }
    }

    state.particles = state.particles.filter(function (p) {
      p.life += dt;
      p.vy += 620 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      return p.life < p.ttl;
    });
    state.floaters = state.floaters.filter(function (f) {
      f.age += dt;
      f.y -= dt * 56;
      return f.age < 1.15;
    });
    if (state.notice) {
      state.notice.age += dt;
      if (state.notice.age > 1.2) state.notice = null;
    }
  }

  /* ---------------- 绘制 ---------------- */
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function heartPath(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.92);
    ctx.bezierCurveTo(x - s * 1.25, y + s * 0.18, x - s * 0.72, y - s * 0.85, x, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 0.72, y - s * 0.85, x + s * 1.25, y + s * 0.18, x, y + s * 0.92);
    ctx.closePath();
  }

  var bgCache = null;
  function bakeBackground() {
    var c = document.createElement('canvas');
    c.width = W; c.height = H + 280;
    var b = c.getContext('2d');
    b.translate(0, 140);
    var g = b.createLinearGradient(0, -140, 0, H + 140);
    g.addColorStop(0, '#ffe9d6');
    g.addColorStop(0.30, '#ffd6e3');
    g.addColorStop(0.66, '#e3d7f7');
    g.addColorStop(1, '#cdeeda');
    b.globalAlpha = 1;
    b.fillStyle = g;
    b.fillRect(0, -140, W, H + 280);
    var sun = b.createRadialGradient(560, 210, 10, 560, 210, 300);
    sun.addColorStop(0, 'rgba(255,244,190,0.95)');
    sun.addColorStop(0.35, 'rgba(255,224,178,0.45)');
    sun.addColorStop(1, 'rgba(255,224,178,0)');
    b.fillStyle = sun;
    b.fillRect(180, -140, W - 180, 700);
    b.fillStyle = 'rgba(190,220,205,0.62)';
    b.beginPath();
    b.moveTo(0, 1080);
    b.bezierCurveTo(150, 950, 280, 1060, 430, 1010);
    b.bezierCurveTo(560, 968, 650, 1040, W, 1000);
    b.lineTo(W, H + 140); b.lineTo(0, H + 140); b.closePath(); b.fill();
    // 星星 / 爱心 / 光晕点缀（烘焙静态层）
    var decoRnd = 12345;
    function drand() { decoRnd = (decoRnd * 9301 + 49297) % 233280; return decoRnd / 233280; }
    for (var di = 0; di < 46; di++) {
      var dx = drand() * W, dy2 = drand() * 900 - 60;
      b.fillStyle = 'rgba(255,255,255,' + (0.25 + drand() * 0.4).toFixed(2) + ')';
      b.beginPath(); b.arc(dx, dy2, 1.6 + drand() * 3.4, 0, Math.PI * 2); b.fill();
    }
    b.fillStyle = 'rgba(255,240,190,0.9)';
    [[92, 180], [636, 150], [150, 640], [612, 700], [70, 880], [660, 920]].forEach(function (st) {
      b.beginPath();
      for (var ki = 0; ki < 8; ki++) {
        var ang = ki * Math.PI / 4 - Math.PI / 2;
        var rr = ki % 2 ? 4 : 11;
        var px = st[0] + Math.cos(ang) * rr, py = st[1] + Math.sin(ang) * rr;
        if (ki === 0) b.moveTo(px, py); else b.lineTo(px, py);
      }
      b.closePath(); b.fill();
    });
    b.fillStyle = 'rgba(255,143,171,0.55)';
    [[120, 420, 13], [624, 520, 11], [96, 760, 10], [648, 300, 12]].forEach(function (hh) {
      heartPath(b, hh[0], hh[1], hh[2]); b.fill();
    });
    return c;
  }

  var bgImg = null, bgImgReady = false, bgImgTried = '';
  function ensureBgImage() {
    if (bgImgTried === config.bgSrc) return;
    bgImgTried = config.bgSrc;
    try {
      bgImg = new Image();
      bgImg.onload = function () { bgImgReady = true; };
      bgImg.src = config.bgSrc;
    } catch (e) { bgImg = null; }
  }
  function drawBackground(ctx, safeTop) {
    ensureBgImage();
    if (bgImgReady && bgImg) {
      // 封面同款毛毡背景图（art/bg.jpg），轻微视差
      // 铺满整个视口（设计高 1560 + 偏移），cover 裁切无黑边
      var bw = W + 320, bh = H + 560;
      var bs = Math.max(bw / bgImg.width, bh / bgImg.height);
      var dw2 = bgImg.width * bs, dh2 = bgImg.height * bs;
      ctx.drawImage(bgImg, (W - dw2) / 2, -280 + (bh - dh2) / 2 + state.cam * 0.04, dw2, dh2);
    } else {
      if (!bgCache) bgCache = bakeBackground();
      ctx.drawImage(bgCache, 0, -140, W, H + 280);
    }
    // 漂浮的羊毛纤维
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (var i = 0; i < 22; i++) {
      var fx = (i * 173 + 41) % W;
      var fy = ((i * 211 + 90) % 980) + Math.sin(state.time * 0.7 + i) * 7;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + 9, fy - 6, fx + 19, fy + 2);
      ctx.stroke();
    }
    void safeTop;
  }

  function drawYarnBall(ctx, x, y, r, color, alpha, blur) {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (blur) {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha * 0.30;
      ctx.beginPath(); ctx.arc(x, y, r + blur * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha * 0.55;
      ctx.beginPath(); ctx.arc(x, y, r + blur * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha;
    }
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5;
    for (var i = -3; i <= 3; i++) {
      var dy = i * r * 0.24;
      var half = Math.sqrt(Math.max(0, r * r - dy * dy)) * 0.98;
      ctx.beginPath();
      ctx.moveTo(x - half, y + dy);
      ctx.quadraticCurveTo(x + i * 4, y + dy + r * 0.34, x + half, y + dy);
      ctx.stroke();
    }
    ctx.restore();
  }

  var houseCache = {};
  function houseSprite(w, paletteIdx, seed) {
    var key = paletteIdx + '|' + Math.round(w) + '|' + seed;
    if (houseCache[key]) return houseCache[key];
    if (Object.keys(houseCache).length > 48) houseCache = {};
    var c = document.createElement('canvas');
    c.width = Math.ceil(w + 150); c.height = 262;
    var ctx = c.getContext('2d');
    ctx.translate(75, 92);
    paintHouse(ctx, w / 2, 0, w, paletteIdx, seed);
    houseCache[key] = c;
    return c;
  }

  var houseImgs = [], houseImgsTried = false;
  function ensureHouseImgs() {
    if (houseImgsTried) return;
    houseImgsTried = true;
    for (var i = 0; i < 6; i++) {
      (function (idx) {
        try {
          var img = new Image();
          img.onload = function () { houseImgs[idx] = img; };
          img.src = (config.houseSrcs && config.houseSrcs[idx]) || ('art/house' + idx + '.png');
        } catch (e) { /* 回退程序化绘制 */ }
      })(i);
    }
  }
  function drawHouse(ctx, cx, topY, w, paletteIdx, seed, squash, rot, popScale, alpha) {
    ensureHouseImgs();
    var himg = houseImgs[Math.abs(seed) % 6];
    if (himg && himg.width) {
      var squashY2 = 1 - (squash || 0) * 0.34;
      var squashX2 = 1 + (squash || 0) * 0.21;
      var pop2 = popScale == null ? 1 : popScale;
      var dw = w * 1.30;
      var dh = dw * himg.height / himg.width;
      ctx.save();
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.translate(cx, topY + FLOOR_H);
      if (rot) ctx.rotate(rot);
      ctx.scale(squashX2 * pop2, squashY2 * pop2);
      ctx.fillStyle = 'rgba(120,80,110,0.18)';
      ctx.beginPath(); ctx.ellipse(0, 4, w * 0.52, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.drawImage(himg, -dw / 2, -dh, dw, dh);
      ctx.restore();
      return;
    }
    var sprite = houseSprite(w, paletteIdx, seed);
    var squashY = 1 - (squash || 0) * 0.34;
    var squashX = 1 + (squash || 0) * 0.21;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.translate(cx, topY + FLOOR_H);
    if (rot) ctx.rotate(rot);
    var pop = popScale == null ? 1 : popScale;
    ctx.scale(squashX * pop, squashY * pop);
    ctx.drawImage(sprite, -w / 2 - 75, -FLOOR_H - 92, sprite.width, sprite.height);
    ctx.restore();
  }

  function archPath(ctx, x, y, w, h) {
    var r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function paintHouse(ctx, cx, topY, w, paletteIdx, seed) {
    var p = PALETTES[paletteIdx % PALETTES.length];
    var h = FLOOR_H;
    var x = cx - w / 2;
    var variant = Math.abs(seed) % 6;
    var bodyTop = topY + 36;
    var bodyH = h - 36;
    var rnd = seed * 9301 + 49297;
    function rand() { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; }
    function circle(px, py, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
    function fuzzEdge(x1, y1, x2, y2, r, color, n) {
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        circle(x1 + (x2 - x1) * t + (rand() - 0.5) * 3,
               y1 + (y2 - y1) * t + (rand() - 0.5) * 3,
               r * (0.75 + rand() * 0.55), color);
      }
    }
    ctx.save();

    // 软阴影
    ctx.fillStyle = 'rgba(120,80,110,0.16)';
    ctx.beginPath(); ctx.ellipse(cx, topY + h + 6, w * 0.54, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(120,80,110,0.13)';
    ctx.beginPath(); ctx.ellipse(cx, topY + h + 4, w * 0.45, 7, 0, 0, Math.PI * 2); ctx.fill();

    // 烟囱（位置/有无随款式变）+ 爱心烟圈
    if (variant !== 3) {
      var chimX = variant % 2 ? x + w * 0.12 : x + w * 0.72;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      circle(chimX + 20, topY - 34, 7, 'rgba(255,255,255,0.8)');
      circle(chimX + 30, topY - 46, 9, 'rgba(255,255,255,0.65)');
      ctx.fillStyle = '#ffb7c9';
      heartPath(ctx, chimX + 42, topY - 58, 7); ctx.fill();
      ctx.fillStyle = '#d98a68';
      roundRect(ctx, chimX, topY - 26, 24, 40, 6); ctx.fill();
      ctx.fillStyle = '#c97452';
      roundRect(ctx, chimX - 3, topY - 31, 30, 10, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,225,0.7)';
      ctx.lineWidth = 2;
      for (var bi = 0; bi < 3; bi++) {
        ctx.beginPath();
        ctx.moveTo(chimX + 3, topY - 14 + bi * 10);
        ctx.lineTo(chimX + 21, topY - 14 + bi * 10);
        ctx.stroke();
      }
    }

    // 山墙三角（封面款：屋顶下露出三角墙面）
    ctx.fillStyle = p.body;
    ctx.beginPath();
    ctx.moveTo(x + 8, bodyTop + 8);
    ctx.quadraticCurveTo(cx, topY - 6, x + w - 8, bodyTop + 8);
    ctx.closePath(); ctx.fill();

    // 墙体 + 右侧厚度
    ctx.fillStyle = p.side;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, bodyTop + 4);
    ctx.lineTo(x + w, bodyTop + 14);
    ctx.lineTo(x + w, topY + h - 6);
    ctx.quadraticCurveTo(x + w, topY + h, x + w - 8, topY + h);
    ctx.lineTo(x + w - 16, topY + h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = p.body;
    roundRect(ctx, x, bodyTop, w - 14, bodyH, 14); ctx.fill();

    // 毛茸茸边缘：沿墙体四边一圈绒毛球
    fuzzEdge(x + 4, bodyTop + 6, x + 4, topY + h - 6, 6, p.body, 9);
    fuzzEdge(x + w - 18, bodyTop + 6, x + w - 18, topY + h - 6, 6, p.body, 9);
    fuzzEdge(x + 8, topY + h - 3, x + w - 22, topY + h - 3, 6, p.body, 12);
    // 受光 + 暗角
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    roundRect(ctx, x + 5, bodyTop + 3, w - 26, 13, 7); ctx.fill();
    ctx.fillStyle = 'rgba(160,90,110,0.13)';
    roundRect(ctx, x, topY + h - 18, w - 14, 18, 9); ctx.fill();

    // 羊毛毡纤维：密斑点 + 短弧线纤维
    for (var i = 0; i < 170; i++) {
      var sx = x + 5 + rand() * (w - 24);
      var sy = bodyTop + 4 + rand() * (bodyH - 8);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(150,90,110,0.12)';
      ctx.beginPath(); ctx.arc(sx, sy, 1.2 + rand() * 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (var fi = 0; fi < 90; fi++) {
      var fx = x + 6 + rand() * (w - 28);
      var fy = bodyTop + 5 + rand() * (bodyH - 10);
      ctx.strokeStyle = rand() > 0.45 ? 'rgba(255,255,255,0.34)' : 'rgba(150,90,110,0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + 3, fy - 3, fx + 7, fy + (rand() - 0.5) * 4); ctx.stroke();
    }
    // 缝线描边
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
    roundRect(ctx, x + 7, bodyTop + 7, w - 28, bodyH - 13, 10); ctx.stroke();
    ctx.setLineDash([]);

    /* ---- 门窗组件（尺寸随屋宽缩放） ---- */
    function paintWindow(wx, wy, ww, wh, round, withBox) {
      ctx.fillStyle = 'rgba(255,214,140,0.38)';
      ctx.beginPath(); ctx.ellipse(wx + ww / 2, wy + wh / 2, ww * 0.85, wh * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff8ee';
      if (round) { ctx.beginPath(); ctx.arc(wx + ww / 2, wy + wh / 2, ww / 2 + 4, 0, Math.PI * 2); ctx.fill(); }
      else { archPath(ctx, wx - 4, wy - 4, ww + 8, wh + 8); ctx.fill(); }
      ctx.fillStyle = '#ffd98a';
      if (round) { ctx.beginPath(); ctx.arc(wx + ww / 2, wy + wh / 2, ww / 2, 0, Math.PI * 2); ctx.fill(); }
      else { archPath(ctx, wx, wy, ww, wh); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,246,200,0.9)';
      ctx.beginPath(); ctx.ellipse(wx + ww / 2, wy + wh * 0.42, ww * 0.28, wh * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      // 窗帘
      ctx.fillStyle = 'rgba(247,168,196,0.92)';
      ctx.beginPath();
      ctx.moveTo(wx + 1, wy + wh * 0.30);
      ctx.quadraticCurveTo(wx + ww * 0.30, wy + wh * 0.22, wx + ww * 0.32, wy + wh * 0.58);
      ctx.quadraticCurveTo(wx + ww * 0.14, wy + wh * 0.50, wx + 1, wy + wh * 0.62);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(wx + ww - 1, wy + wh * 0.30);
      ctx.quadraticCurveTo(wx + ww * 0.70, wy + wh * 0.22, wx + ww * 0.68, wy + wh * 0.58);
      ctx.quadraticCurveTo(wx + ww * 0.86, wy + wh * 0.50, wx + ww - 1, wy + wh * 0.62);
      ctx.closePath(); ctx.fill();
      // 窗棂
      ctx.strokeStyle = '#fff8ee';
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy + 3); ctx.lineTo(wx + ww / 2, wy + wh - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wx + 2, wy + wh * 0.55); ctx.lineTo(wx + ww - 2, wy + wh * 0.55); ctx.stroke();
      if (!round) {
        ctx.fillStyle = '#fff8ee';
        roundRect(ctx, wx - 6, wy + wh + 2, ww + 12, 7, 3); ctx.fill();
      }
      if (withBox) {
        ctx.fillStyle = '#c98a5e';
        roundRect(ctx, wx - 3, wy + wh + 9, ww + 6, 10, 4); ctx.fill();
        for (var li = 0; li < 5; li++) {
          var lx2 = wx + 3 + li * (ww - 4) / 4;
          ctx.fillStyle = '#7fc98f';
          ctx.beginPath(); ctx.ellipse(lx2, wy + wh + 8, 6, 4.2, (li % 2 ? -0.5 : 0.5), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = ['#ff8fab', '#ffb7c9', '#ffd166'][li % 3];
          ctx.beginPath(); ctx.arc(lx2 + 2, wy + wh + 4, 4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff3b0';
          ctx.beginPath(); ctx.arc(lx2 + 2, wy + wh + 4, 1.6, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    function paintDoor(doorCx, doorW, doorH, color) {
      var doorX = doorCx - doorW / 2;
      var doorY = topY + h - doorH;
      ctx.fillStyle = '#fff8ee';
      archPath(ctx, doorX - 5, doorY - 5, doorW + 10, doorH + 5); ctx.fill();
      ctx.fillStyle = color;
      archPath(ctx, doorX, doorY, doorW, doorH); ctx.fill();
      // 门上绒毛 + 竖纹
      for (var di = 0; di < 26; di++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(120,70,90,0.12)';
        ctx.beginPath();
        ctx.arc(doorX + 4 + rand() * (doorW - 8), doorY + 8 + rand() * (doorH - 14), 1.4 + rand() * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      [-0.22, 0, 0.22].forEach(function (off) {
        ctx.beginPath();
        ctx.moveTo(doorCx + doorW * off, doorY + 12);
        ctx.lineTo(doorCx + doorW * off, doorY + doorH - 5);
        ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.setLineDash([4, 4]);
      archPath(ctx, doorX + 5, doorY + 5, doorW - 10, doorH - 5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff8ee';
      heartPath(ctx, doorX + doorW - 11, doorY + doorH * 0.52, 5.5); ctx.fill();
      circle(doorX + doorW - 11, doorY + doorH * 0.52 + 10, 3, '#fff8ee');
    }
    function heartPatch(px, py, r, color) {
      ctx.fillStyle = color;
      heartPath(ctx, px, py, r); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3.5, 3.5]);
      heartPath(ctx, px, py, r * 0.72); ctx.stroke();
      ctx.setLineDash([]);
    }
    function flowerPot(px, py, s) {
      ctx.fillStyle = '#e0a878';
      ctx.beginPath();
      ctx.moveTo(px - 9 * s, py); ctx.lineTo(px + 9 * s, py);
      ctx.lineTo(px + 6 * s, py + 12 * s); ctx.lineTo(px - 6 * s, py + 12 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7fc98f';
      [[-7, -5], [0, -8], [7, -5]].forEach(function (o) {
        ctx.beginPath(); ctx.ellipse(px + o[0] * s, py + o[1] * s, 7 * s, 4.6 * s, o[0] * 0.05, 0, Math.PI * 2); ctx.fill();
      });
      [[-5, -11, '#ff8fab'], [4, -13, '#ffb7c9'], [0, -7, '#ffd166']].forEach(function (o) {
        circle(px + o[0] * s, py + o[1] * s, 4.4 * s, o[2]);
        circle(px + o[0] * s, py + o[1] * s, 1.7 * s, '#fff3b0');
      });
    }
    function catHead(px, py, r) {
      ctx.fillStyle = '#fff8ee';
      ctx.beginPath();
      ctx.moveTo(px - r * 0.8, py - r * 0.5); ctx.lineTo(px - r * 0.95, py - r * 1.25); ctx.lineTo(px - r * 0.25, py - r * 0.85);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px + r * 0.8, py - r * 0.5); ctx.lineTo(px + r * 0.95, py - r * 1.25); ctx.lineTo(px + r * 0.25, py - r * 0.85);
      ctx.closePath(); ctx.fill();
      circle(px, py, r, '#fff8ee');
      ctx.fillStyle = '#ffb7c9';
      ctx.beginPath(); ctx.ellipse(px - r * 0.55, py + r * 0.25, r * 0.28, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + r * 0.55, py + r * 0.25, r * 0.28, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a7a96';
      ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(px - r * 0.36, py - r * 0.08, r * 0.16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(px + r * 0.36, py - r * 0.08, r * 0.16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py + r * 0.28, r * 0.18, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    }

    /* ---- 六款立面 ---- */
    var winW = Math.max(24, w * 0.20), winH = winW * 1.25;
    if (variant === 0) {
      // 经典款：左窗 + 中门 + 右爱心贴片
      paintWindow(x + w * 0.10, bodyTop + 16, winW, winH, false, true);
      paintDoor(cx + w * 0.10, w * 0.30, 50, p.trim);
      heartPatch(x + w * 0.82, bodyTop + 24, 10, '#fff8ee');
    } else if (variant === 1) {
      // 双窗款：左右两扇窗 + 中门
      paintWindow(x + w * 0.07, bodyTop + 14, winW * 0.92, winH * 0.92, false, false);
      paintWindow(x + w * 0.93 - winW * 0.92 - 14, bodyTop + 14, winW * 0.92, winH * 0.92, false, true);
      paintDoor(cx - 7, w * 0.27, 48, p.trim);
    } else if (variant === 2) {
      // 圆窗款：大圆窗 + 右门 + 猫咪探头
      paintWindow(x + w * 0.08, bodyTop + 12, w * 0.34, w * 0.34, true, false);
      catHead(x + w * 0.25, bodyTop + 12 + w * 0.17, 11);
      paintDoor(x + w * 0.74, w * 0.28, 50, p.trim);
      flowerPot(x + w * 0.52, topY + h - 13, 0.9);
    } else if (variant === 3) {
      // 小店款：条纹雨棚 + 大橱窗 + 侧门
      paintWindow(x + w * 0.08, bodyTop + 22, w * 0.40, 34, false, false);
      paintDoor(x + w * 0.78, w * 0.26, 50, p.trim);
      var awnX = x + w * 0.04, awnW = w * 0.52;
      for (var ai = 0; ai < 6; ai++) {
        ctx.fillStyle = ai % 2 ? '#fff8ee' : p.trim;
        var ax = awnX + ai * awnW / 6;
        ctx.beginPath();
        ctx.moveTo(ax, bodyTop + 8); ctx.lineTo(ax + awnW / 6, bodyTop + 8);
        ctx.lineTo(ax + awnW / 6 + 3, bodyTop + 22); ctx.lineTo(ax - 3, bodyTop + 22);
        ctx.closePath(); ctx.fill();
        circle(ax + awnW / 12, bodyTop + 22, awnW / 12, ai % 2 ? '#fff8ee' : p.trim);
      }
      heartPatch(x + w * 0.78, bodyTop + 16, 8, '#ff8fab');
    } else if (variant === 4) {
      // 高窗款：竖长窗 + 门 + 花盆 + 星星
      paintWindow(x + w * 0.10, bodyTop + 10, winW * 0.85, 46, false, true);
      paintDoor(x + w * 0.68, w * 0.29, 52, p.trim);
      flowerPot(x + w * 0.44, topY + h - 12, 1);
      ctx.fillStyle = 'rgba(255,236,170,0.95)';
      var starX = x + w * 0.90, starY = bodyTop + 18;
      ctx.beginPath();
      for (var ki = 0; ki < 8; ki++) {
        var ang = ki * Math.PI / 4 - Math.PI / 2;
        var rr = ki % 2 ? 3.6 : 8.5;
        var px2 = starX + Math.cos(ang) * rr, py2 = starY + Math.sin(ang) * rr;
        if (ki === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
      }
      ctx.closePath(); ctx.fill();
    } else {
      // 草莓款：窗 + 门 + 屋檐草莓与花
      paintWindow(x + w * 0.10, bodyTop + 16, winW, winH, false, false);
      paintDoor(cx + w * 0.12, w * 0.30, 50, p.trim);
      catHead(x + w * 0.84, topY + h - 12, 10);
      // 草莓
      var berryX = x + w * 0.55, berryY = bodyTop + 14;
      ctx.fillStyle = '#ff6b8a';
      ctx.beginPath();
      ctx.moveTo(berryX, berryY + 16);
      ctx.quadraticCurveTo(berryX - 11, berryY + 2, berryX - 7, berryY - 5);
      ctx.quadraticCurveTo(berryX, berryY - 9, berryX + 7, berryY - 5);
      ctx.quadraticCurveTo(berryX + 11, berryY + 2, berryX, berryY + 16);
      ctx.fill();
      ctx.fillStyle = '#7fc98f';
      [[-6, -7], [0, -10], [6, -7]].forEach(function (o) {
        ctx.beginPath(); ctx.ellipse(berryX + o[0], berryY + o[1], 5.5, 3.4, o[0] * 0.06, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      [[-4, 0], [3, 3], [-1, 8]].forEach(function (o) { circle(berryX + o[0], berryY + o[1], 1.5, 'rgba(255,255,255,0.85)'); });
    }

    /* ---- 蓬松屋顶（厚绒毛层，款式随 variant 变） ---- */
    var eaveY = bodyTop + 6;
    var roofL = x - 14, roofR = x + w + 12;
    var roofColor = variant === 1 || variant === 4 ? p.roof : '#fff6ec';
    var roofShade = variant === 1 || variant === 4 ? p.roofShade : '#f3e2d2';
    // 屋顶基底（坡面）
    ctx.fillStyle = roofShade;
    ctx.beginPath();
    ctx.moveTo(roofL, eaveY + 10);
    ctx.quadraticCurveTo(cx - w * 0.30, topY - 2, cx, topY - 6);
    ctx.quadraticCurveTo(cx + w * 0.30, topY - 2, roofR, eaveY + 10);
    ctx.quadraticCurveTo(cx, eaveY + 26, roofL, eaveY + 10);
    ctx.closePath(); ctx.fill();
    // 两层绒毛球铺满屋顶（毛茸茸质感核心）
    var rows = [
      { y: topY + 2, r: 13, n: Math.max(6, Math.round(w / 24)) },
      { y: eaveY + 2, r: 15, n: Math.max(7, Math.round(w / 22)) }
    ];
    rows.forEach(function (row, ri) {
      for (var si = 0; si <= row.n; si++) {
        var t = si / row.n;
        var sxp = roofL + 8 + t * (roofR - roofL - 16);
        var lift = Math.sin(t * Math.PI) * (ri === 0 ? 12 : 8);
        circle(sxp, row.y - lift + (rand() - 0.5) * 3,
               row.r * (0.82 + rand() * 0.4),
               (si + ri) % 3 === 0 ? roofShade : roofColor);
      }
    });
    // 屋顶纤维 + 高光
    for (var rfi = 0; rfi < 70; rfi++) {
      var rfx = roofL + 10 + rand() * (roofR - roofL - 20);
      var rfy = topY - 8 + rand() * 30 - Math.sin((rfx - roofL) / (roofR - roofL) * Math.PI) * 8;
      ctx.strokeStyle = rand() > 0.4 ? 'rgba(255,255,255,0.5)' : 'rgba(210,170,150,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(rfx, rfy);
      ctx.quadraticCurveTo(rfx + 3, rfy - 3, rfx + 7, rfy + (rand() - 0.5) * 4); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(roofL + 24, eaveY - 6);
    ctx.quadraticCurveTo(cx - w * 0.18, topY - 8, cx - 6, topY - 9);
    ctx.stroke();
    // 屋檐缝线
    ctx.strokeStyle = 'rgba(210,150,160,0.5)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(roofL + 12, eaveY + 8);
    ctx.quadraticCurveTo(cx, eaveY + 20, roofR - 12, eaveY + 8);
    ctx.stroke();
    ctx.setLineDash([]);
    // 屋顶小花盆（部分款式）
    if (variant === 0 || variant === 5) flowerPot(x + w * 0.20, eaveY - 18, 0.85);

    ctx.restore();
  }

  function drawHook(ctx, cur, safeTop) {
    var pivotX = W / 2;
    var pivotY = safeTop + 188;
    var attachX, attachY;
    if (cur && cur.state === 'swinging') {
      attachX = cur.cx;
      var st = cur.spawnT == null ? 1 : cur.spawnT;
      attachY = cur.y + 8 - (1 - (1 - Math.pow(1 - st, 3))) * 150;
    } else {
      var hookAngle = Math.sin(state.hookPhase) * state.hookAmp;
      attachX = W / 2 + Math.sin(hookAngle) * 238;
      attachY = state.spawnY + 8 - (1 - Math.cos(hookAngle)) * 46;
    }
    // 毛线绳：双股扭纹
    for (var s = 0; s < 2; s++) {
      ctx.strokeStyle = s === 0 ? '#e56b93' : '#ffb7c9';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      var steps = 26;
      for (var i = 0; i <= steps; i++) {
        var t = i / steps;
        var px = lerp(pivotX, attachX, t) + Math.sin(t * 22 + s * Math.PI) * 4.5;
        var py = lerp(pivotY, attachY, t);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // 钩针
    ctx.strokeStyle = '#b08968';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(attachX, attachY - 30);
    ctx.quadraticCurveTo(attachX + 4, attachY - 6, attachX - 14, attachY - 2);
    ctx.quadraticCurveTo(attachX - 30, attachY + 2, attachX - 24, attachY - 16);
    ctx.stroke();
    // 顶部毛线球
    drawYarnBall(ctx, pivotX, pivotY - 16, 34, '#ff8fab', 1, 12);
  }


  // 毛毡面板：奶油底 + 绒球边 + 缝线 + 纤维斑点（封面同款）
  function feltPanel(ctx, x, y, w, h, r) {
    ctx.fillStyle = 'rgba(150,100,140,0.22)';
    roundRect(ctx, x, y + 10, w, h, r); ctx.fill();
    ctx.fillStyle = '#fff6ec';
    roundRect(ctx, x, y, w, h, r); ctx.fill();
    // 边缘绒球
    ctx.fillStyle = '#fff6ec';
    var step = 26;
    for (var ex = x + r * 0.4; ex <= x + w - r * 0.4; ex += step) {
      ctx.beginPath(); ctx.arc(ex, y + 2, 13, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex, y + h - 2, 13, 0, Math.PI * 2); ctx.fill();
    }
    for (var ey = y + r * 0.4; ey <= y + h - r * 0.4; ey += step) {
      ctx.beginPath(); ctx.arc(x + 2, ey, 13, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + w - 2, ey, 13, 0, Math.PI * 2); ctx.fill();
    }
    // 纤维斑点
    var seed = 777;
    ctx.strokeStyle = 'rgba(232,196,178,0.5)';
    ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    for (var fi = 0; fi < 90; fi++) {
      seed = (seed * 9301 + 49297) % 233280;
      var fx = x + 14 + (seed / 233280) * (w - 28);
      seed = (seed * 9301 + 49297) % 233280;
      var fy = y + 12 + (seed / 233280) * (h - 24);
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 7, fy - 3); ctx.stroke();
    }
    // 缝线边
    ctx.strokeStyle = '#f2a7bb';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([11, 9]);
    roundRect(ctx, x + 13, y + 13, w - 26, h - 26, Math.max(12, r - 13));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawHUD(ctx, layout) {
    var top = layout.safeTop + (layout.feed ? 26 : 12);
    feltPanel(ctx, 86, top, W - 172, 124, 56);

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c08552';
    ctx.font = font(700, 25);
    ctx.textAlign = 'left';
    ctx.fillText('分数', 126, top + 40);
    ctx.fillStyle = '#8a5a44';
    ctx.font = font(800, 42);
    ctx.fillText(String(state.score), 126, top + 86);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8a7a96';
    ctx.font = font(600, 25);
    ctx.fillText('最高', W - 126, top + 40);
    ctx.fillStyle = '#5b4a6e';
    ctx.font = font(800, 42);
    ctx.fillText(String(state.best), W - 126, top + 86);

    // 三颗毛毡爱心
    for (var i = 0; i < 3; i++) {
      var hx = W / 2 + (i - 1) * 58;
      var alive = i < state.lives;
      ctx.save();
      if (alive) {
        ctx.fillStyle = 'rgba(255,107,157,0.30)';
        heartPath(ctx, hx, top + 64, 29);
        ctx.fill();
      }
      ctx.fillStyle = alive ? '#ff6b9d' : '#e6dce8';
      heartPath(ctx, hx, top + 62, 24);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 5]);
      heartPath(ctx, hx, top + 62, 16);
      ctx.stroke();
      ctx.setLineDash([]);
    }

  }

  function drawButton(ctx, rect, text, pressed) {
    ctx.fillStyle = 'rgba(229,107,147,0.32)';
    roundRect(ctx, rect.x, rect.y + (pressed ? 7 : 11), rect.w, rect.h, rect.h / 2);
    ctx.fill();
    ctx.fillStyle = '#f06f97';
    roundRect(ctx, rect.x, rect.y + (pressed ? 4 : 0), rect.w, rect.h, rect.h / 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    roundRect(ctx, rect.x + 6, rect.y + (pressed ? 4 : 0) + 5, rect.w - 12, rect.h * 0.44, rect.h * 0.22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 9]);
    roundRect(ctx, rect.x + 8, rect.y + 8 + (pressed ? 4 : 0), rect.w - 16, rect.h - 16, (rect.h - 16) / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 40);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, rect.x + rect.w / 2, rect.y + rect.h / 2 + 2 + (pressed ? 4 : 0));
  }

  function draw(ctx, layout, pressedAction) {
    drawBackground(ctx, layout.safeTop);

    // 塔：整体随落点软晃，越往上摆幅越大
    var levels = state.floors.length;
    var rideY = 0;
    for (var i = 0; i < levels; i++) {
      var f = state.floors[i];
      var sway = Math.sin(state.wobble * 2.2) * (i / Math.max(6, levels)) * 13 +
        state.wobble * i * 1.5;
      drawHouse(ctx, f.cx + sway, floorTopScreen(i) + rideY, f.w, f.palette, f.seed, f.squash, (f.tilt || 0) + state.wobble * (i / Math.max(6, levels)) * 0.02);
      rideY += f.squash * FLOOR_H * 0.34;
    }

    var cur = state.current;
    if (!cur) drawHook(ctx, null, layout.safeTop);
    if (cur) {
      drawHook(ctx, cur, layout.safeTop);
      var stretch = cur.state === 'falling' ? -clamp(cur.vy / 2400, 0, 0.5)
        : cur.state === 'swinging' ? Math.sin(state.time * 3.2) * 0.045 : 0;
      // 新房子挂上钩：沿绳滑下 + 果冻弹入，不再突然出现
      var spawnT = cur.state === 'swinging' ? (cur.spawnT == null ? 1 : cur.spawnT) : 1;
      var ease = 1 - Math.pow(1 - spawnT, 3);
      var back = 1 + 2.2 * Math.pow(spawnT - 1, 3) + 1.2 * Math.pow(spawnT - 1, 2);
      var popScale = spawnT >= 1 ? 1 : Math.max(0.05, back);
      var spawnYOff = (1 - ease) * -150;
      drawHouse(ctx, cur.cx, cur.y + spawnYOff, cur.w, cur.palette, cur.seed, stretch, cur.rot,
        popScale, spawnT >= 1 ? 1 : clamp(spawnT * 1.6, 0, 1));
    }

    // 完美彩纸
    state.particles.forEach(function (p) {
      ctx.save();
      ctx.globalAlpha = clamp(1 - p.life / p.ttl, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.heart) {
        heartPath(ctx, 0, 0, p.r * 0.8);
        ctx.fill();
      } else {
        roundRect(ctx, -p.r, -p.r * 0.45, p.r * 2, p.r * 0.9, p.r * 0.45);
        ctx.fill();
      }
      ctx.restore();
    });

    drawHUD(ctx, layout);

    state.floaters.forEach(function (f) {
      ctx.save();
      ctx.globalAlpha = clamp(1.25 - f.age, 0, 1);
      ctx.font = font(800, f.size);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    });

    if (state.notice && state.notice.text) {
      ctx.save();
      ctx.globalAlpha = clamp(1.3 - state.notice.age, 0, 1);
      ctx.font = font(800, 40);
      ctx.textAlign = 'center';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText(state.notice.text, W / 2, 560);
      ctx.fillStyle = '#8a6a9e';
      ctx.fillText(state.notice.text, W / 2, 560);
      ctx.restore();
    }

    if (!state.started && state.phase === 'swinging') {
      var bob = Math.sin(state.time * 3) * 6;
      ctx.fillStyle = 'rgba(91,74,110,0.88)';
      ctx.font = font(700, 34);
      ctx.textAlign = 'center';
      ctx.fillText('点一下，放下软糖小屋', W / 2, 612 + bob);
      ctx.font = font(600, 27);
      ctx.fillStyle = 'rgba(122,106,138,0.85)';
      ctx.fillText('对得越准，连击分越高', W / 2, 656 + bob);
    }

    if (layout.entryBtn && state.phase !== 'over') {
      drawButton(ctx, layout.entryBtn, '全屏挑战', pressedAction === 'entry');
    }

    if (state.phase === 'over') {
      ctx.fillStyle = 'rgba(91,64,96,0.34)';
      ctx.fillRect(-80, -160, W + 160, H + 320);
      var panel = { x: 96, y: 370, w: W - 192, h: 520 };
      feltPanel(ctx, panel.x, panel.y, panel.w, panel.h, 44);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e56b93';
      heartPath(ctx, W / 2, panel.y + 70, 30);
      ctx.fill();
      ctx.fillStyle = '#8a5a44';
      ctx.font = font(800, 46);
      ctx.fillText('软糖塔搭好啦', W / 2, panel.y + 142);
      ctx.font = font(600, 29);
      ctx.fillStyle = '#c08552';
      ctx.fillText('叠了 ' + (state.floors.length - 1) + ' 层小屋', W / 2, panel.y + 192);
      ctx.fillStyle = '#e56b93';
      ctx.font = font(800, 76);
      ctx.fillText(String(state.score), W / 2, panel.y + 268);
      ctx.font = font(600, 28);
      ctx.fillStyle = '#c08552';
      ctx.fillText('最高 ' + state.best + ' 分', W / 2, panel.y + 332);
      drawButton(ctx, layout.restartBtn, '再来一局', pressedAction === 'restart');
    }
  }

  /* ---------------- 场景与启动 ---------------- */
  function makeLayout(feed, safeTop, safeBottom) {
    var bottom = H - safeBottom;
    return {
      feed: feed,
      safeTop: safeTop,
      safeBottom: safeBottom,
      entryBtn: feed ? { x: W / 2 - 170, y: bottom - 100, w: 340, h: 92 } : null,
      restartBtn: { x: W / 2 - 160, y: 370 + 520 - 128, w: 320, h: 88 }
    };
  }

  function insideRect(p, r) {
    return r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }
  function insideCircle(p, c) {
    return Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 10;
  }

  /* 一个场景 = 一种布局 + 输入；状态全局共享，切场景不重置。 */
  function createScene(feed) {
    var layout = makeLayout(feed, 0, 0);
    var press = null;
    function target(p) {
      if (state.phase === 'over') return insideRect(p, layout.restartBtn) ? 'restart' : null;
      if (insideRect(p, layout.entryBtn)) return 'entry';
      return 'drop';
    }
    return {
      setSafeArea: function (top, bottom) {
        layout = makeLayout(feed, top, bottom);
        state.spawnY = clamp(top + 332, 354, 472);
      },
      update: function (dt) { tick(dt); },
      render: function (ctx) { draw(ctx, layout, press && press.action); },
      cancelPress: function () { press = null; },
      onPointer: function (type, point, raw) {
        if (raw && raw.isPrimary === false) return null;
        if (type === 'pointerdown') {
          press = {
            id: raw ? raw.pointerId : 0,
            x: raw ? raw.clientX : point.x,
            y: raw ? raw.clientY : point.y,
            time: raw ? raw.timeStamp : 0,
            action: target(point)
          };
          return null;
        }
        if (!press || (raw && press.id !== raw.pointerId)) return null;
        // 信息流里滑动翻页不算点按：移动或久按直接取消
        if (type === 'pointercancel' ||
            (raw && (raw.timeStamp - press.time > 750 ||
              Math.hypot(raw.clientX - press.x, raw.clientY - press.y) > 22))) {
          press = null;
          return null;
        }
        if (type !== 'pointerup') return null;
        var action = press.action;
        press = null;
        if (!action || action !== target(point)) return null;
        if (action === 'entry') {
          if (config.requestDetail) config.requestDetail();
          return 'enter-detail';
        }
        if (action === 'restart') {
          reset(state.best);
          return 'restart';
        }
        release();
        return 'drop';
      }
    };
  }

  export const game = {
    W: W,
    H: H,
    evaluateLanding: evaluateLanding,
    WIDTH_TIERS: WIDTH_TIERS,
    createScene: createScene,
    configure: function (next) {
      Object.keys(next || {}).forEach(function (k) { config[k] = next[k]; });
    },
    getState: function () { return state; },
    setBest: function (v) {
      if (Number.isSafeInteger(v) && v > state.best) state.best = v;
    },
    reset: function () { reset(state.best); },
    stopSounds: stopSounds
  };
