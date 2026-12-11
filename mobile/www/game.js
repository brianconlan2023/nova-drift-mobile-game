(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // UI elements
  const hud = document.getElementById('hud');
  const scoreVal = document.getElementById('scoreVal');
  const waveVal = document.getElementById('waveVal');
  const hpBar = document.getElementById('hpBar');
  const comboPill = document.getElementById('comboPill');
  const bossBarWrap = document.getElementById('bossBarWrap');
  const bossFill = document.getElementById('bossFill');
  const novaBtn = document.getElementById('novaBtn');
  const novaText = document.getElementById('novaText');
  const menuOverlay = document.getElementById('menuOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const overOverlay = document.getElementById('overOverlay');
  const menuBest = document.getElementById('menuBest');
  const menuWave = document.getElementById('menuWave');
  const menuCoins = document.getElementById('menuCoins');
  const overScore = document.getElementById('overScore');
  const overBest = document.getElementById('overBest');
  const overWave = document.getElementById('overWave');
  const newRecordBanner = document.getElementById('newRecordBanner');
  const muteBtn = document.getElementById('muteBtn');

  const SHIPS = {
    viper:   { color: '#38bdf8', glow: '#0ea5e9', hp: 3, fireRate: 170, speed: 1.0, dmg: 1 },
    phantom: { color: '#f43f5e', glow: '#e11d48', hp: 3, fireRate: 125, speed: 1.25, dmg: 0.9 },
    titan:   { color: '#fbbf24', glow: '#d97706', hp: 4, fireRate: 210, speed: 0.9, dmg: 1.45 }
  };

  const STORAGE_KEY = 'nova_drift_save_v1';
  let save = { bestScore: 0, maxWave: 1, coins: 0, ship: 'viper' };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) save = { ...save, ...JSON.parse(raw) };
  } catch {}

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch {}
  }

  let W = 390, H = 760, DPR = Math.min(window.devicePixelRatio || 1, 2);
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    W = Math.max(320, rect.width);
    H = Math.max(480, rect.height);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Background stars
  const stars = Array.from({ length: 75 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.8 + 0.5,
    s: Math.random() * 75 + 28,
    a: Math.random() * 0.65 + 0.25
  }));

  // Game state
  let state = 'menu'; // menu | playing | paused | over
  let score = 0;
  let wave = 1;
  let killsThisWave = 0;
  let combo = 1;
  let comboTimer = 0;
  let novaCharge = 0;
  let screenShake = 0;
  let lastFire = 0;
  let spawnTimer = 0;
  let elapsed = 0;

  let player = null;
  let bullets = [];
  let enemyBullets = [];
  let enemies = [];
  let powerups = [];
  let particles = [];
  let boss = null;

  // Input (1-thumb smooth relative/direct touch + keyboard)
  const keys = {};
  let pointerActive = false;
  let pointerOffsetX = 0;
  let pointerOffsetY = 0;
  let targetX = W / 2;
  let targetY = H * 0.8;

  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : e;
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (state !== 'playing') return;
    window.arcadeAudio.init();
    const p = getPos(e);
    pointerActive = true;
    pointerOffsetX = player.x - p.x;
    pointerOffsetY = player.y - p.y;
    // If finger taps far from ship, smoothly guide toward finger (with slight thumb offset upward)
    if (Math.hypot(pointerOffsetX, pointerOffsetY) > 90) {
      pointerOffsetX = 0;
      pointerOffsetY = -42;
    }
    targetX = p.x + pointerOffsetX;
    targetY = p.y + pointerOffsetY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!pointerActive || state !== 'playing') return;
    const p = getPos(e);
    targetX = p.x + pointerOffsetX;
    targetY = p.y + pointerOffsetY;
  });

  window.addEventListener('pointerup', () => { pointerActive = false; });
  window.addEventListener('pointercancel', () => { pointerActive = false; });

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space' && state === 'playing') triggerNova();
    if (e.code === 'Escape' && (state === 'playing' || state === 'paused')) togglePause();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function updateMenuStats() {
    menuBest.textContent = save.bestScore.toLocaleString();
    menuWave.textContent = save.maxWave;
    menuCoins.textContent = save.coins.toLocaleString();
    document.querySelectorAll('.ship-card').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.ship === save.ship);
    });
  }
  updateMenuStats();

  document.querySelectorAll('.ship-card').forEach(btn => {
    btn.addEventListener('click', () => {
      save.ship = btn.dataset.ship;
      persist();
      updateMenuStats();
      window.arcadeAudio.init();
      window.arcadeAudio.powerup();
    });
  });

  function startMission() {
    window.arcadeAudio.init();
    const spec = SHIPS[save.ship] || SHIPS.viper;
    score = 0;
    wave = 1;
    killsThisWave = 0;
    combo = 1;
    comboTimer = 0;
    novaCharge = 25;
    screenShake = 0;
    elapsed = 0;
    spawnTimer = 0.4;
    bullets = [];
    enemyBullets = [];
    enemies = [];
    powerups = [];
    particles = [];
    boss = null;

    player = {
      x: W / 2,
      y: H * 0.8,
      r: 18,
      hp: spec.hp,
      maxHp: spec.hp,
      shield: 0,
      spreadTimer: 0,
      invuln: 1.2,
      spec
    };
    targetX = player.x;
    targetY = player.y;

    state = 'playing';
    menuOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    overOverlay.classList.add('hidden');
    bossBarWrap.classList.add('hidden');
    hud.classList.remove('hidden');
    syncHud();
  }

  function syncHud() {
    scoreVal.textContent = Math.floor(score).toLocaleString();
    waveVal.textContent = wave;
    let hearts = '';
    for (let i = 0; i < player.maxHp; i++) hearts += i < player.hp ? '❤️' : '🖤';
    if (player.shield > 0) hearts += ' 🛡️';
    hpBar.textContent = hearts;

    if (combo > 1) {
      comboPill.textContent = `x${combo} COMBO`;
      comboPill.classList.remove('hidden');
    } else {
      comboPill.classList.add('hidden');
    }

    const pct = Math.min(100, Math.floor(novaCharge));
    novaText.textContent = pct >= 100 ? '⚡ FIRE NOVA!' : `⚡ NOVA ${pct}%`;
    novaBtn.disabled = pct < 100;
    novaBtn.classList.toggle('ready', pct >= 100);

    if (boss) {
      bossBarWrap.classList.remove('hidden');
      bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      bossBarWrap.classList.add('hidden');
    }
  }

  function spawnParticles(x, y, color, count = 14, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        r: Math.random() * 3.2 + 1.5,
        color
      });
    }
  }

  function triggerNova() {
    if (novaCharge < 100 || state !== 'playing') return;
    novaCharge = 0;
    screenShake = 14;
    window.arcadeAudio.nova();
    if (navigator.vibrate) navigator.vibrate([30, 40, 50]);
    spawnParticles(player.x, player.y, '#38bdf8', 48, 360);
    enemyBullets = [];
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      spawnParticles(e.x, e.y, e.color, 18, 220);
      score += e.pts * combo;
      killsThisWave++;
      enemies.splice(i, 1);
    }
    if (boss) {
      boss.hp -= 18;
      spawnParticles(boss.x, boss.y, '#fbbf24', 28, 260);
      if (boss.hp <= 0) destroyBoss();
    }
    syncHud();
  }

  function spawnEnemy() {
    const roll = Math.random();
    const x = 34 + Math.random() * (W - 68);
    if (roll < 0.5) {
      // Scout drone
      enemies.push({
        type: 'scout', x, y: -24, r: 16,
        hp: 1.5 + wave * 0.35, vx: 0, vy: 115 + wave * 14,
        color: '#f43f5e', pts: 100, shootCd: 1.8
      });
    } else if (roll < 0.82) {
      // Zigzag interceptor
      enemies.push({
        type: 'zigzag', x, y: -26, r: 18,
        hp: 2.2 + wave * 0.45, vx: (Math.random() < 0.5 ? -1 : 1) * 95, vy: 95 + wave * 12,
        phase: Math.random() * 6, color: '#a855f7', pts: 160, shootCd: 1.4
      });
    } else {
      // Heavy cruiser
      enemies.push({
        type: 'heavy', x, y: -32, r: 24,
        hp: 5 + wave * 0.9, vx: 0, vy: 62 + wave * 6,
        color: '#f59e0b', pts: 280, shootCd: 1.2
      });
    }
  }

  function spawnBoss() {
    const maxHp = 45 + wave * 18;
    boss = {
      x: W / 2, y: -70, targetY: 115, r: 46,
      hp: maxHp, maxHp, dir: 1, shootCd: 0.9,
      phase: 0
    };
    syncHud();
  }

  function destroyBoss() {
    spawnParticles(boss.x, boss.y, '#fbbf24', 60, 320);
    spawnParticles(boss.x, boss.y, '#f43f5e', 40, 260);
    window.arcadeAudio.explode();
    screenShake = 18;
    if (navigator.vibrate) navigator.vibrate([50, 30, 80]);
    score += 1500 * wave;
    save.coins += 25 * wave;
    // Drop guaranteed powerup
    powerups.push({ x: boss.x, y: boss.y, kind: 'spread', vy: 90, r: 14 });
    boss = null;
    wave++;
    killsThisWave = 0;
    if (wave > save.maxWave) save.maxWave = wave;
    persist();
    syncHud();
  }

  function damagePlayer() {
    if (player.invuln > 0) return;
    if (player.shield > 0) {
      player.shield = 0;
      player.invuln = 1.0;
      spawnParticles(player.x, player.y, '#38bdf8', 24, 220);
      window.arcadeAudio.hit();
      syncHud();
      return;
    }
    player.hp--;
    player.invuln = 1.5;
    combo = 1;
    screenShake = 12;
    window.arcadeAudio.hurt();
    if (navigator.vibrate) navigator.vibrate(80);
    spawnParticles(player.x, player.y, '#f43f5e', 26, 220);
    syncHud();
    if (player.hp <= 0) endMission();
  }

  function endMission() {
    state = 'over';
    hud.classList.add('hidden');
    const finalScore = Math.floor(score);
    const isRecord = finalScore > save.bestScore;
    if (isRecord) save.bestScore = finalScore;
    if (wave > save.maxWave) save.maxWave = wave;
    save.coins += Math.floor(finalScore / 250);
    persist();

    overScore.textContent = finalScore.toLocaleString();
    overBest.textContent = save.bestScore.toLocaleString();
    overWave.textContent = wave;
    newRecordBanner.classList.toggle('hidden', !isRecord);
    overOverlay.classList.remove('hidden');
    updateMenuStats();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      pauseOverlay.classList.remove('hidden');
    } else if (state === 'paused') {
      state = 'playing';
      pauseOverlay.classList.add('hidden');
    }
  }

  // Buttons
  document.getElementById('playBtn').addEventListener('click', startMission);
  document.getElementById('retryBtn').addEventListener('click', startMission);
  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('quitBtn').addEventListener('click', () => {
    state = 'menu';
    pauseOverlay.classList.add('hidden');
    hud.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    updateMenuStats();
  });
  document.getElementById('menuBtn').addEventListener('click', () => {
    state = 'menu';
    overOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    updateMenuStats();
  });
  novaBtn.addEventListener('click', triggerNova);
  muteBtn.addEventListener('click', () => {
    window.arcadeAudio.init();
    const muted = window.arcadeAudio.toggleMute();
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  // Main 60fps loop
  let prev = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;

    update(dt, now);
    draw();
    requestAnimationFrame(loop);
  }

  function update(dt, now) {
    // Always animate stars
    for (const s of stars) {
      s.y += s.s * dt * (state === 'playing' ? 1.5 : 0.6);
      if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
    }

    if (state !== 'playing') return;

    elapsed += dt;
    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 32);
    if (player.invuln > 0) player.invuln -= dt;
    if (player.spreadTimer > 0) player.spreadTimer -= dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) { combo = 1; syncHud(); }
    }

    // Keyboard movement
    const kbSpeed = 340 * player.spec.speed * dt;
    if (keys['ArrowLeft'] || keys['KeyA']) targetX -= kbSpeed;
    if (keys['ArrowRight'] || keys['KeyD']) targetX += kbSpeed;
    if (keys['ArrowUp'] || keys['KeyW']) targetY -= kbSpeed;
    if (keys['ArrowDown'] || keys['KeyS']) targetY += kbSpeed;

    targetX = Math.max(24, Math.min(W - 24, targetX));
    targetY = Math.max(84, Math.min(H - 64, targetY));

    const lerp = Math.min(1, dt * 16 * player.spec.speed);
    player.x += (targetX - player.x) * lerp;
    player.y += (targetY - player.y) * lerp;

    // Auto-fire
    if (now - lastFire >= player.spec.fireRate) {
      lastFire = now;
      window.arcadeAudio.shoot();
      const dmg = player.spec.dmg;
      if (player.spreadTimer > 0) {
        bullets.push({ x: player.x, y: player.y - 20, vx: 0, vy: -640, dmg, color: '#fde047' });
        bullets.push({ x: player.x - 10, y: player.y - 16, vx: -135, vy: -610, dmg, color: '#38bdf8' });
        bullets.push({ x: player.x + 10, y: player.y - 16, vx: 135, vy: -610, dmg, color: '#38bdf8' });
      } else {
        bullets.push({ x: player.x - 8, y: player.y - 18, vx: 0, vy: -640, dmg, color: player.spec.color });
        bullets.push({ x: player.x + 8, y: player.y - 18, vx: 0, vy: -640, dmg, color: player.spec.color });
      }
    }

    // Spawn waves or Boss
    const waveGoal = 12 + wave * 5;
    if (!boss) {
      if (killsThisWave >= waveGoal) {
        spawnBoss();
      } else {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnEnemy();
          spawnTimer = Math.max(0.32, 1.05 - wave * 0.08);
        }
      }
    }

    // Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -20 || b.x < -20 || b.x > W + 20) bullets.splice(i, 1);
    }

    // Update enemy bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (Math.hypot(b.x - player.x, b.y - player.y) < player.r + 5) {
        enemyBullets.splice(i, 1);
        damagePlayer();
        continue;
      }
      if (b.y > H + 20 || b.x < -20 || b.x > W + 20) enemyBullets.splice(i, 1);
    }

    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.y += e.vy * dt;
      if (e.type === 'zigzag') {
        e.phase += dt * 4;
        e.x += Math.sin(e.phase) * 125 * dt;
      }
      e.x = Math.max(e.r, Math.min(W - e.r, e.x));

      e.shootCd -= dt;
      if (e.shootCd <= 0 && e.y > 40 && e.y < H * 0.65) {
        e.shootCd = Math.max(0.95, 2.2 - wave * 0.12);
        const angle = Math.atan2(player.y - e.y, player.x - e.x);
        const spd = 210 + wave * 18;
        enemyBullets.push({ x: e.x, y: e.y + e.r, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd });
      }

      // Collision with player
      if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 4) {
        spawnParticles(e.x, e.y, e.color, 18, 200);
        enemies.splice(i, 1);
        damagePlayer();
        continue;
      }

      // Collision with player bullets
      let dead = false;
      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 8) {
          e.hp -= b.dmg;
          bullets.splice(j, 1);
          spawnParticles(b.x, b.y, '#ffffff', 4, 90);
          if (e.hp <= 0) {
            dead = true;
            break;
          } else {
            window.arcadeAudio.hit();
          }
        }
      }

      if (dead) {
        window.arcadeAudio.explode();
        spawnParticles(e.x, e.y, e.color, 18, 220);
        score += e.pts * combo;
        combo = Math.min(8, combo + 1);
        comboTimer = 2.8;
        novaCharge = Math.min(100, novaCharge + 7);
        killsThisWave++;
        if (Math.random() < 0.14) {
          const kinds = ['spread', 'shield', 'heal'];
          const kind = kinds[Math.floor(Math.random() * kinds.length)];
          powerups.push({ x: e.x, y: e.y, kind, vy: 110, r: 14 });
        }
        enemies.splice(i, 1);
        syncHud();
        continue;
      }

      if (e.y > H + 40) enemies.splice(i, 1);
    }

    // Update Boss
    if (boss) {
      if (boss.y < boss.targetY) {
        boss.y += 120 * dt;
      } else {
        boss.x += boss.dir * (90 + wave * 12) * dt;
        if (boss.x < 64) { boss.x = 64; boss.dir = 1; }
        if (boss.x > W - 64) { boss.x = W - 64; boss.dir = -1; }

        boss.shootCd -= dt;
        if (boss.shootCd <= 0) {
          boss.shootCd = Math.max(0.55, 1.15 - wave * 0.08);
          for (let k = -2; k <= 2; k++) {
            const a = Math.PI / 2 + k * 0.24;
            enemyBullets.push({ x: boss.x, y: boss.y + 30, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230 });
          }
        }
      }

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(b.x - boss.x, b.y - boss.y) < boss.r + 8) {
          boss.hp -= b.dmg;
          bullets.splice(j, 1);
          spawnParticles(b.x, b.y, '#fde047', 5, 110);
          novaCharge = Math.min(100, novaCharge + 1.5);
          syncHud();
          if (boss.hp <= 0) {
            destroyBoss();
            break;
          }
        }
      }
    }

    // Update Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      p.y += p.vy * dt;
      if (Math.hypot(p.x - player.x, p.y - player.y) < p.r + player.r + 6) {
        window.arcadeAudio.powerup();
        if (p.kind === 'spread') player.spreadTimer = 7.5;
        if (p.kind === 'shield') player.shield = 1;
        if (p.kind === 'heal') player.hp = Math.min(player.maxHp, player.hp + 1);
        score += 250;
        spawnParticles(p.x, p.y, '#34d399', 16, 170);
        powerups.splice(i, 1);
        syncHud();
        continue;
      }
      if (p.y > H + 30) powerups.splice(i, 1);
    }

    // Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
  }

  function draw() {
    ctx.save();
    if (screenShake > 0) {
      ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }
    ctx.clearRect(-20, -20, W + 40, H + 40);

    // Stars
    for (const s of stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state === 'playing' || state === 'paused') {
      // Powerups
      for (const p of powerups) {
        const col = p.kind === 'spread' ? '#fbbf24' : p.kind === 'shield' ? '#38bdf8' : '#34d399';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#050814';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.kind === 'spread' ? '⚡' : p.kind === 'shield' ? '🛡' : '+', p.x, p.y + 1);
      }

      // Player Bullets
      for (const b of bullets) {
        ctx.fillStyle = b.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = b.color;
        ctx.fillRect(b.x - 2.2, b.y - 10, 4.4, 16);
      }
      ctx.shadowBlur = 0;

      // Enemy Bullets
      for (const b of enemyBullets) {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Enemies
      for (const e of enemies) {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.fillStyle = e.color;
        ctx.shadowBlur = 14;
        ctx.shadowColor = e.color;
        ctx.beginPath();
        ctx.moveTo(0, e.r);
        ctx.lineTo(-e.r, -e.r * 0.7);
        ctx.lineTo(0, -e.r * 0.3);
        ctx.lineTo(e.r, -e.r * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Boss
      if (boss) {
        ctx.save();
        ctx.translate(boss.x, boss.y);
        ctx.fillStyle = '#be123c';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.shadowBlur = 24;
        ctx.shadowColor = '#f43f5e';
        ctx.beginPath();
        ctx.moveTo(0, boss.r);
        ctx.lineTo(-boss.r * 1.1, -boss.r * 0.35);
        ctx.lineTo(-boss.r * 0.5, -boss.r * 0.9);
        ctx.lineTo(boss.r * 0.5, -boss.r * 0.9);
        ctx.lineTo(boss.r * 1.1, -boss.r * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Glowing core
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Player Ship
      if (player && (player.invuln <= 0 || Math.floor(elapsed * 16) % 2 === 0)) {
        ctx.save();
        ctx.translate(player.x, player.y);
        // Thruster flame
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(-6, 15);
        ctx.lineTo(0, 26 + Math.random() * 8);
        ctx.lineTo(6, 15);
        ctx.closePath();
        ctx.fill();

        // Ship hull
        ctx.fillStyle = player.spec.color;
        ctx.shadowBlur = 18;
        ctx.shadowColor = player.spec.glow;
        ctx.beginPath();
        ctx.moveTo(0, -22);
        ctx.lineTo(-18, 16);
        ctx.lineTo(0, 9);
        ctx.lineTo(18, 16);
        ctx.closePath();
        ctx.fill();

        // Cockpit
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -3, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Shield aura
        if (player.shield > 0) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, player.r + 9, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Particles
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  // Register Service Worker for offline mobile PWA play
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  requestAnimationFrame(loop);
})();
