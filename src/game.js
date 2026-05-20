(() => {
  const app = document.getElementById('app');
  const sceneCanvas = document.getElementById('scene');
  const overlayCanvas = document.getElementById('overlay');
  const overlay = overlayCanvas.getContext('2d');

  const renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030510);
  scene.fog = new THREE.FogExp2(0x030510, 0.018);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 180);
  camera.position.set(0, 9, 13);
  camera.lookAt(0, 0, -18);

  scene.add(new THREE.HemisphereLight(0xa9c9ff, 0x050616, 1.35));
  const key = new THREE.DirectionalLight(0xffffff, 1.25);
  key.position.set(5, 10, 7);
  scene.add(key);
  const pulseLight = new THREE.PointLight(0x36e7ff, 2.5, 34);
  pulseLight.position.set(0, 2, -4);
  scene.add(pulseLight);

  const world = new THREE.Group();
  scene.add(world);

  const bounds = { x: 6.4, zNear: 4.5, zFar: -44 };
  const saveKey = 'nebulaTideSaveV1';
  const testDropGrant = 8000;

  const ships = [
    { name: 'Comet Wisp', color: '#36e7ff', accent: '#ff5aae', price: 0, trait: 'Light handling and quick pulse recharge.', handling: 1.0, pulse: 1.08 },
    { name: 'Amber Ray', color: '#ffd56a', accent: '#ff8652', price: 420, trait: 'Wider pickup field.', handling: 0.94, pickup: 1.2 },
    { name: 'Violet Kite', color: '#9a7cff', accent: '#36e7ff', price: 760, trait: 'Fast steering, fragile feel.', handling: 1.2, pickup: 1.0 },
    { name: 'Aurora Finch', color: '#62f5a7', accent: '#ffd56a', price: 1100, trait: 'Extra hull at launch.', handling: 0.96, hull: 1 },
    { name: 'Crimson Skip', color: '#ff5068', accent: '#ffd56a', price: 1550, trait: 'Pulse clears a wider area.', handling: 1.02, pulseRadius: 1.18 },
    { name: 'Deepglass Manta', color: '#7eefff', accent: '#9a7cff', price: 2200, trait: 'Heavy ship with strong collection net.', handling: 0.86, pickup: 1.45, hull: 1 }
  ];

  const upgrades = [
    { id: 'hull', name: 'Hull Plating', desc: 'Start each mission with more hull.', base: 320 },
    { id: 'pulse', name: 'Pulse Core', desc: 'Recharge the pulse ability faster.', base: 380 },
    { id: 'magnet', name: 'Signal Net', desc: 'Collect drops and pods from farther away.', base: 420 }
  ];

  const defaultSave = {
    best: 0,
    drops: 0,
    pods: 0,
    ship: 0,
    ownedShips: [0],
    upgrades: { hull: 0, pulse: 0, magnet: 0 },
    leaderboard: [],
    muted: false,
    settings: { difficulty: 'normal' }
  };

  const save = loadSave();
  if (save.drops < testDropGrant) {
    save.drops = testDropGrant;
    persist();
  }
  const dom = bindDom();

  let W = 0;
  let H = 0;
  let state = 'home';
  let isPaused = false;
  let ship = null;
  let objects = [];
  let particles = [];
  let starField = null;
  let nebula = [];
  let currents = [];
  let score = 0;
  let runDrops = 0;
  let runPods = 0;
  let hull = 3;
  let pulse = 1;
  let distance = 0;
  let tideSpeed = 13;
  let spawnClock = 0;
  let target = new THREE.Vector3(0, 0, -4);
  let dragging = false;
  let lastTap = 0;
  let toastTime = 0;
  let shake = 0;
  let last = performance.now();

  function bindDom() {
    return {
      screens: [...document.querySelectorAll('.screen')],
      hud: document.getElementById('hud'),
      score: document.querySelector('[data-score]'),
      drops: document.querySelector('[data-drops]'),
      pods: document.querySelector('[data-pods]'),
      hull: document.querySelector('[data-hull]'),
      pulse: document.querySelector('[data-pulse]'),
      best: document.querySelector('[data-best]'),
      totalDrops: document.querySelector('[data-total-drops]'),
      totalPods: document.querySelector('[data-total-pods]'),
      shipName: document.querySelector('[data-ship-name]'),
      shipTrait: document.querySelector('[data-ship-trait]'),
      shipList: document.getElementById('ship-list'),
      upgradeList: document.getElementById('upgrade-list'),
      finalScore: document.querySelector('[data-final-score]'),
      finalText: document.querySelector('[data-final-text]'),
      toast: document.getElementById('toast')
    };
  }

  function loadSave() {
    try {
      const parsed = JSON.parse(localStorage.getItem(saveKey));
      if (!parsed) return structuredClone(defaultSave);
      return {
        ...structuredClone(defaultSave),
        ...parsed,
        ownedShips: parsed.ownedShips || [0],
        upgrades: { ...structuredClone(defaultSave.upgrades), ...(parsed.upgrades || {}) }
      };
    } catch {
      return structuredClone(defaultSave);
    }
  }

  function persist() {
    localStorage.setItem(saveKey, JSON.stringify(save));
  }

  // Audio utilities
  const audio = { ctx: null };
  function ensureAudioContext() {
    if (audio.ctx) return;
    try {
      audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      audio.ctx = null;
    }
  }
  function playTone(freq = 440, time = 0.08, type = 'sine', gain = 0.12) {
    if (save.muted) return;
    ensureAudioContext();
    if (!audio.ctx) return;
    const ctx = audio.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + time);
    o.stop(ctx.currentTime + time + 0.02);
  }
  function sfxPickup() { playTone(880, 0.12, 'triangle', 0.08); }
  function sfxPulse() { playTone(520 + Math.random() * 80, 0.18, Math.random() > 0.5 ? 'sine' : 'triangle', 0.14); }
  function sfxHit() { playTone(120 + Math.random() * 80, 0.18, Math.random() > 0.5 ? 'sawtooth' : 'square', 0.18); }

  // Background music - simple evolving pad
  let music = { osc: null, gain: null, running: false };
  function startMusic() {
    if (save.muted) return;
    ensureAudioContext();
    if (!audio.ctx || music.running) return;
    const ctx = audio.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 80;
    g.gain.value = 0.02;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    music.osc = o; music.gain = g; music.running = true;
  }
  function stopMusic() {
    if (!music.running || !audio.ctx) return;
    try { music.osc.stop(); } catch {}
    music.osc.disconnect();
    music.gain.disconnect();
    music.osc = null; music.gain = null; music.running = false;
  }

  function togglePause() {
    isPaused = !isPaused;
    const overlay = document.getElementById('pause-overlay');
    if (overlay) overlay.classList.toggle('visible', isPaused);
    app.dataset.paused = isPaused ? 'true' : 'false';
    if (isPaused) toast('Game paused'); else toast('Resuming');
  }

  function setMuted(v) {
    save.muted = !!v;
    persist();
    const muteBtn = document.getElementById('mute-btn');
    if (muteBtn) muteBtn.textContent = save.muted ? 'Unmute' : 'Mute';
    toast(save.muted ? 'Muted' : 'Sound on');
  }

  function resize() {
    W = app.clientWidth;
    H = app.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();

    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    overlayCanvas.width = Math.round(W * ratio);
    overlayCanvas.height = Math.round(H * ratio);
    overlayCanvas.style.width = W + 'px';
    overlayCanvas.style.height = H + 'px';
    overlay.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function color(value) {
    return new THREE.Color(value).getHex();
  }

  function material(base, emissive = base, intensity = 0.12, metal = 0.2, rough = 0.42) {
    return new THREE.MeshStandardMaterial({
      color: base,
      emissive,
      emissiveIntensity: intensity,
      metalness: metal,
      roughness: rough
    });
  }

  function buildWorld() {
    while (world.children.length) world.remove(world.children[0]);
    nebula = [];
    currents = [];

    const stars = new THREE.BufferGeometry();
    const count = 520;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const p = i * 3;
      pos[p] = (Math.random() - 0.5) * 90;
      pos[p + 1] = -2 + Math.random() * 44;
      pos[p + 2] = 8 - Math.random() * 145;
      const c = 0.72 + Math.random() * 0.28;
      col[p] = c * 0.8;
      col[p + 1] = c * 0.9;
      col[p + 2] = 1;
    }
    stars.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    stars.setAttribute('color', new THREE.BufferAttribute(col, 3));
    starField = new THREE.Points(stars, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, opacity: 0.9 }));
    world.add(starField);

    const currentMat = new THREE.MeshBasicMaterial({ color: 0x36e7ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4 + Math.random() * 3, 0.018, 6, 48), currentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set((Math.random() - 0.5) * 4, -0.1, -i * 7);
      world.add(ring);
      currents.push(ring);
    }

    for (let i = 0; i < 7; i++) {
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(1.8 + Math.random() * 2.4, 12, 8),
        new THREE.MeshBasicMaterial({
          color: Math.random() > 0.5 ? 0x3759ff : 0xff5aae,
          transparent: true,
          opacity: 0.045,
          depthWrite: false
        })
      );
      cloud.scale.set(1.8 + Math.random() * 2, 0.55, 0.9 + Math.random());
      cloud.position.set((Math.random() - 0.5) * 24, 1 + Math.random() * 7, -Math.random() * 100);
      world.add(cloud);
      nebula.push(cloud);
    }

    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 20, 12),
      material(0x223b91, 0x0d1e5c, 0.12, 0.1, 0.56)
    );
    planet.position.set(10, 6.2, -44);
    world.add(planet);
  }

  function createShip() {
    const spec = ships[save.ship] || ships[0];
    const group = new THREE.Group();
    const bodyMat = material(color(spec.color), color(spec.color), 0.2, 0.36, 0.28);
    const accentMat = new THREE.MeshBasicMaterial({ color: color(spec.accent), transparent: true, opacity: 0.88 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.48, 20, 12), bodyMat);
    shell.scale.set(1.16, 0.42, 1.55);
    group.add(shell);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 18), bodyMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.78;
    group.add(nose);

    [-0.58, 0.58].forEach(x => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.055, 0.38), bodyMat);
      wing.position.set(x, -0.03, 0.05);
      wing.rotation.z = x > 0 ? -0.22 : 0.22;
      wing.rotation.y = x > 0 ? 0.34 : -0.34;
      group.add(wing);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), accentMat);
      tip.position.set(x * 1.52, -0.02, -0.08);
      group.add(tip);
    });

    const cockpit = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 8),
      new THREE.MeshStandardMaterial({ color: 0xf7fbff, emissive: 0x8eefff, emissiveIntensity: 0.18, roughness: 0.16, metalness: 0.08 })
    );
    cockpit.scale.set(0.8, 0.42, 1);
    cockpit.position.set(0, 0.22, -0.1);
    group.add(cockpit);

    const trail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.25, 14), accentMat);
    trail.rotation.x = Math.PI / 2;
    trail.position.z = 0.9;
    trail.name = 'trail';
    group.add(trail);

    group.position.set(0, 0.3, -2);
    scene.add(group);
    return group;
  }

  function startGame() {
    clearRun();
    if (ship) scene.remove(ship);
    ship = createShip();
    const spec = ships[save.ship] || ships[0];
    hull = 3 + save.upgrades.hull + (spec.hull || 0);
    pulse = 1;
    score = 0;
    runDrops = 0;
    runPods = 0;
    distance = 0;
    tideSpeed = 13;
    spawnClock = 0.4;
    target.set(0, 0, -4);
    switchScreen('play');
    app.dataset.mode = 'play';
    toast('Drag to steer. Double tap or Space for pulse.');
  }

  function clearRun() {
    objects.forEach(o => scene.remove(o.mesh));
    objects = [];
    particles = [];
  }

  function createObject(type, x, z) {
    const group = new THREE.Group();
    if (type === 'drop') {
      const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), material(0xffd56a, 0xffbd40, 0.65, 0.3, 0.16));
      group.add(drop);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 24), new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.58 }));
      halo.rotation.x = Math.PI / 2;
      group.add(halo);
    } else if (type === 'pod') {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 8), material(0x7eefff, 0x36e7ff, 0.5, 0.18, 0.26));
      pod.scale.set(0.9, 1.15, 0.9);
      group.add(pod);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), new THREE.MeshBasicMaterial({ color: 0x7eefff, transparent: true, opacity: 0.34 }));
      beacon.position.y = 0.68;
      group.add(beacon);
    } else {
      const mine = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), material(0xff5068, 0x8f1020, 0.42, 0.44, 0.28));
      group.add(mine);
      const warning = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.022, 6, 28), new THREE.MeshBasicMaterial({ color: 0xff5068, transparent: true, opacity: 0.48 }));
      warning.rotation.x = Math.PI / 2;
      warning.name = 'warningRing';
      group.add(warning);
      for (let i = 0; i < 4; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 6), new THREE.MeshBasicMaterial({ color: 0xff8a9a }));
        spike.position.set(Math.cos(i * Math.PI / 2) * 0.44, 0, Math.sin(i * Math.PI / 2) * 0.44);
        spike.rotation.z = Math.PI / 2;
        spike.rotation.y = i * Math.PI / 2;
        group.add(spike);
      }
    }
    group.position.set(x, 0.25 + Math.random() * 1.2, z);
    scene.add(group);
    objects.push({ type, mesh: group, radius: type === 'mine' ? 0.55 : 0.6, hit: false, drift: (Math.random() - 0.5) * 0.9 });
  }

  function spawnWave() {
    const baseZ = -52;
    const streamX = rand(-bounds.x * 0.75, bounds.x * 0.75);
    for (let i = 0; i < 5; i++) {
      createObject('drop', streamX + Math.sin(i * 1.2) * 1.1, baseZ - i * 3.0);
    }
    if (Math.random() < 0.78) createObject('pod', rand(-bounds.x * 0.78, bounds.x * 0.78), baseZ - 16);
    const mineCount = Math.min(5, 2 + Math.floor(score / 3200));
    for (let i = 0; i < mineCount; i++) {
      const sideBias = i % 2 === 0 ? -1 : 1;
      createObject('mine', rand(bounds.x * 0.18, bounds.x) * sideBias, baseZ - 8 - i * 7.2);
    }
  }

  function update(dt) {
    animateSpace(dt);
    if (state !== 'play') return;
    if (isPaused) return;

    const spec = ships[save.ship] || ships[0];
    tideSpeed = Math.min(27, tideSpeed + dt * 0.34);
    score += tideSpeed * dt * 6;
    distance += tideSpeed * dt;
    pulse = Math.min(1, pulse + dt * (0.07 + save.upgrades.pulse * 0.018) * (spec.pulse || 1));
    spawnClock -= dt;
    if (spawnClock <= 0) {
      spawnWave();
      const diff = (save.settings && save.settings.difficulty) || 'normal';
      const modifier = diff === 'easy' ? 1.18 : diff === 'hard' ? 0.85 : 1.0;
      spawnClock = Math.max(0.48, (Math.max(0.72, 1.5 - score / 18000)) * modifier);
    }

    const handling = (spec.handling || 1) * (1 + save.upgrades.magnet * 0.02);
    ship.position.x += (target.x - ship.position.x) * Math.min(1, dt * 5.6 * handling);
    ship.position.z += (target.z - ship.position.z) * Math.min(1, dt * 5.2 * handling);
    ship.position.y = 0.4 + Math.sin(performance.now() * 0.004) * 0.12;
    ship.rotation.z = (target.x - ship.position.x) * -0.12;
    ship.rotation.x = (target.z - ship.position.z) * 0.035;
    const trail = ship.getObjectByName('trail');
    if (trail) trail.scale.setScalar(0.78 + Math.sin(performance.now() * 0.02) * 0.15);

    for (const obj of objects) {
      if (obj.hit) continue;
      obj.mesh.position.z += tideSpeed * dt;
      obj.mesh.position.x += Math.sin(performance.now() * 0.0015 + obj.mesh.position.z) * obj.drift * dt;
      obj.mesh.rotation.y += dt * (obj.type === 'mine' ? 2.2 : 3.6);
      obj.mesh.rotation.x += dt * 0.6;
      const warning = obj.mesh.getObjectByName('warningRing');
      if (warning) {
        const pulseScale = 1 + Math.sin(performance.now() * 0.006 + obj.mesh.position.z) * 0.12;
        warning.scale.setScalar(pulseScale);
        warning.material.opacity = 0.38 + Math.sin(performance.now() * 0.008) * 0.12;
      }

      const magnetRange = 1.75 + save.upgrades.magnet * 0.36 + ((spec.pickup || 1) - 1);
      if (obj.type !== 'mine' && obj.mesh.position.distanceTo(ship.position) < magnetRange + 1.8) {
        obj.mesh.position.lerp(ship.position, Math.min(1, dt * 2.8));
      }

      const dist = obj.mesh.position.distanceTo(ship.position);
      if (dist < obj.radius + 0.5) collide(obj);
    }

    objects = objects.filter(obj => {
      if (obj.hit || obj.mesh.position.z > 9) {
        scene.remove(obj.mesh);
        return false;
      }
      return true;
    });

    updateHud();
  }

  function animateSpace(dt) {
    const drift = (state === 'play' ? tideSpeed : 7) * dt;
    if (starField) {
      starField.position.z += drift * 0.16;
      starField.rotation.y += dt * 0.006;
      if (starField.position.z > 22) starField.position.z = 0;
    }
    currents.forEach((ring, i) => {
      ring.position.z += drift * 0.58;
      ring.rotation.z += dt * (0.14 + i * 0.003);
      if (ring.position.z > 8) ring.position.z -= currents.length * 7;
    });
    nebula.forEach((cloud, i) => {
      cloud.position.z += drift * 0.12;
      cloud.rotation.y += dt * (0.02 + i * 0.001);
      if (cloud.position.z > 14) cloud.position.z = -100;
    });
    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      camera.position.x = (Math.random() - 0.5) * shake * 0.25;
      camera.position.y = 9 + (Math.random() - 0.5) * shake * 0.2;
    } else {
      camera.position.x += ((ship?.position.x || 0) * 0.12 - camera.position.x) * Math.min(1, dt * 2.5);
      camera.position.y += (9 - camera.position.y) * Math.min(1, dt * 2.5);
    }
    camera.lookAt((ship?.position.x || 0) * 0.25, 0, -18);
  }

  function collide(obj) {
    obj.hit = true;
    if (obj.type === 'drop') {
      runDrops += 1;
      save.drops += 1;
      score += 80;
      burst(obj.mesh.position, '#ffd56a');
      sfxPickup();
    } else if (obj.type === 'pod') {
      runPods += 1;
      save.pods += 1;
      score += 260;
      burst(obj.mesh.position, '#7eefff');
      toast('Signal pod rescued');
      sfxPickup();
    } else {
      hull -= 1;
      shake = 0.8;
      burst(obj.mesh.position, '#ff5068');
      sfxHit();
      if (navigator.vibrate) navigator.vibrate(80);
      if (hull <= 0) endGame();
    }
    persist();
  }

  function firePulse() {
    if (state !== 'play' || pulse < 1) return;
    pulse = 0;
    const origin = ship.position.clone();
    burst(origin, '#36e7ff', 38);
    sfxPulse();
    let cleared = 0;
    const radiusBonus = (ships[save.ship]?.pulseRadius || 1);
    objects.forEach(obj => {
      const d = obj.mesh.position.distanceTo(origin);
      if (d < 4.2 * radiusBonus) {
        if (obj.type === 'mine') {
          obj.hit = true;
          cleared += 1;
          score += 120;
          burst(obj.mesh.position, '#ff5aae', 18);
        } else {
          obj.mesh.position.lerp(origin, 0.72);
        }
      }
    });
    toast(cleared ? `Pulse cleared ${cleared} mines` : 'Pulse wave fired');
  }

  function endGame() {
    const final = Math.floor(score);
    save.best = Math.max(save.best, final);
    addToLeaderboard(final);
    persist();
    dom.finalScore.textContent = Math.floor(score);
    dom.finalText.textContent = `${runDrops} stardrops and ${runPods} signal pods recovered`;
    switchScreen('gameover');
  }

  function addToLeaderboard(value) {
    if (!save.leaderboard) save.leaderboard = [];
    save.leaderboard.push({ score: Math.floor(value), at: Date.now() });
    save.leaderboard.sort((a, b) => b.score - a.score);
    save.leaderboard = save.leaderboard.slice(0, 5);
  }

  function burst(pos, color, count = 22) {
    const screen = project(pos);
    for (let i = 0; i < count; i++) {
      particles.push({
        x: screen.x,
        y: screen.y,
        vx: (Math.random() - 0.5) * 210,
        vy: (Math.random() - 0.5) * 210,
        life: 0.35 + Math.random() * 0.45,
        color
      });
    }
  }

  function project(vec) {
    const p = vec.clone().project(camera);
    return { x: (p.x + 1) * W / 2, y: (-p.y + 1) * H / 2 };
  }

  function drawOverlay(dt) {
    overlay.clearRect(0, 0, W, H);
    if (state === 'play') {
      overlay.strokeStyle = 'rgba(54,231,255,0.28)';
      overlay.lineWidth = 1.5;
      overlay.beginPath();
      overlay.arc(W / 2, H * 0.61, Math.min(W, H) * 0.31, 0, Math.PI * 2);
      overlay.stroke();
    }
    particles = particles.filter(p => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
      overlay.globalAlpha = Math.min(1, p.life * 2.2);
      overlay.fillStyle = p.color;
      overlay.beginPath();
      overlay.arc(p.x, p.y, 3 + p.life * 4, 0, Math.PI * 2);
      overlay.fill();
      overlay.globalAlpha = 1;
      return true;
    });
  }

  function updateHud() {
    dom.score.textContent = Math.floor(score);
    dom.drops.textContent = runDrops;
    dom.pods.textContent = runPods;
    dom.hull.textContent = hull;
    dom.pulse.style.width = Math.round(pulse * 100) + '%';
    app.dataset.runScore = String(Math.floor(score));
    app.dataset.hull = String(hull);
    const pulseBtn = document.getElementById('pulse-btn');
    if (pulseBtn) {
      if (pulse >= 1) {
        pulseBtn.removeAttribute('disabled');
        pulseBtn.textContent = 'Pulse';
      } else {
        pulseBtn.setAttribute('disabled', '');
        pulseBtn.textContent = 'Charging';
      }
    }
  }

  function refreshUi() {
    const spec = ships[save.ship] || ships[0];
    dom.best.textContent = save.best;
    dom.totalDrops.textContent = save.drops;
    dom.totalPods.textContent = save.pods;
    dom.shipName.textContent = spec.name;
    dom.shipTrait.textContent = spec.trait;
    renderShips();
    renderUpgrades();
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const container = document.getElementById('leaderboard');
    if (!container) return;
    container.innerHTML = '';
    const title = document.createElement('h4');
    title.textContent = 'Top Runs';
    container.appendChild(title);
    const ol = document.createElement('ol');
    const list = (save.leaderboard || []).length ? save.leaderboard : [];
    if (list.length === 0) {
      const li = document.createElement('div');
      li.textContent = 'No runs yet';
      li.style.color = 'var(--muted)';
      container.appendChild(li);
      return;
    }
    list.forEach(item => {
      const li = document.createElement('li');
      const date = new Date(item.at || Date.now());
      li.textContent = `${item.score} — ${date.toLocaleDateString()}`;
      ol.appendChild(li);
    });
    container.appendChild(ol);
  }

  function renderShips() {
    dom.shipList.innerHTML = '';
    ships.forEach((item, index) => {
      const owned = save.ownedShips.includes(index);
      const card = document.createElement('article');
      card.className = 'card' + (save.ship === index ? ' selected' : '');
      card.innerHTML = `
        <div class="ship-art" style="color:${item.color}"><i></i></div>
        <h3>${item.name}</h3>
        <p>${item.trait}</p>
        <button>${owned ? (save.ship === index ? 'Selected' : 'Equip') : `${item.price} Drops`}</button>
      `;
      card.querySelector('button').addEventListener('click', () => buyShip(index));
      dom.shipList.appendChild(card);
    });
  }

  function renderUpgrades() {
    dom.upgradeList.innerHTML = '';
    upgrades.forEach(item => {
      const level = save.upgrades[item.id] || 0;
      const price = item.base + level * 260;
      const row = document.createElement('article');
      row.className = 'upgrade';
      row.innerHTML = `
        <h3>${item.name} Lv.${level}</h3>
        <p>${item.desc}</p>
        <button>${level >= 5 ? 'Max Level' : `${price} Drops`}</button>
      `;
      row.querySelector('button').addEventListener('click', () => buyUpgrade(item));
      dom.upgradeList.appendChild(row);
    });
  }

  function buyShip(index) {
    const item = ships[index];
    if (save.ownedShips.includes(index)) {
      save.ship = index;
      persist();
      if (ship) {
        scene.remove(ship);
        ship = createShip();
      }
      refreshUi();
      return toast(`${item.name} equipped`);
    }
    if (save.drops < item.price) return toast('Not enough stardrops');
    save.drops -= item.price;
    save.ownedShips.push(index);
    save.ship = index;
    persist();
    refreshUi();
    toast(`${item.name} unlocked`);
  }

  function buyUpgrade(item) {
    const level = save.upgrades[item.id] || 0;
    if (level >= 5) return toast('Upgrade is already maxed');
    const price = item.base + level * 260;
    if (save.drops < price) return toast('Not enough stardrops');
    save.drops -= price;
    save.upgrades[item.id] = level + 1;
    persist();
    refreshUi();
    toast(`${item.name} upgraded`);
  }

  function switchScreen(next) {
    state = next;
    app.dataset.mode = next;
    dom.screens.forEach(s => s.classList.toggle('active', s.id === next));
    dom.hud.classList.toggle('visible', next === 'play');
    refreshUi();
  }

  function toast(text) {
    dom.toast.textContent = text;
    dom.toast.classList.add('visible');
    toastTime = 2.6;
  }

  function updateToast(dt) {
    if (toastTime <= 0) return;
    toastTime -= dt;
    if (toastTime <= 0) dom.toast.classList.remove('visible');
  }

  function pointerToTarget(clientX, clientY) {
    const rect = app.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    target.x = THREE.MathUtils.clamp(nx * bounds.x, -bounds.x, bounds.x);
    target.z = THREE.MathUtils.clamp(-8 + ny * 18, bounds.zFar * 0.5, bounds.zNear);
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function loop(now) {
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    app.dataset.tick = String(Number(app.dataset.tick || '0') + 1);
    update(dt);
    updateToast(dt);
    drawOverlay(dt);
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
  app.addEventListener('pointerdown', e => {
    dragging = true;
    pointerToTarget(e.clientX, e.clientY);
    const now = performance.now();
    if (now - lastTap < 320) firePulse();
    lastTap = now;
  });
  app.addEventListener('pointermove', e => {
    if (dragging) pointerToTarget(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      if (state === 'play') firePulse();
      else startGame();
    }
    if (e.key === 'Enter' && state !== 'play') startGame();
  });

  document.getElementById('play').addEventListener('click', startGame);
  document.getElementById('retry').addEventListener('click', startGame);
  document.querySelectorAll('[data-open]').forEach(btn => btn.addEventListener('click', () => switchScreen(btn.dataset.open)));
  document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => switchScreen('home')));

  window.NebulaTide = {
    start: startGame,
    pulse: firePulse,
    state: () => ({ state, score: Math.floor(score), runDrops, runPods, hull, pulse: Math.round(pulse * 100) })
  };

  // Wire UI buttons added in the markup
  function setupUiBindings() {
    const pulseBtn = document.getElementById('pulse-btn');
    if (pulseBtn) pulseBtn.addEventListener('click', () => { if (state === 'play') firePulse(); else startGame(); });

    const pauseBtn = document.getElementById('pause-btn');
    const muteBtn = document.getElementById('mute-btn');
    const diffSelect = document.getElementById('difficulty');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => togglePause());
      pauseBtn.classList.add('control-btn');
      pauseBtn.textContent = 'Pause';
    }
    if (muteBtn) {
      muteBtn.addEventListener('click', () => setMuted(!save.muted));
      muteBtn.classList.add('control-btn');
      muteBtn.textContent = save.muted ? 'Unmute' : 'Mute';
    }
    if (diffSelect) {
      diffSelect.value = (save.settings && save.settings.difficulty) || 'normal';
      diffSelect.addEventListener('change', () => {
        save.settings = save.settings || {};
        save.settings.difficulty = diffSelect.value;
        persist();
        toast(`Difficulty set to ${diffSelect.value}`);
      });
    }

    const resumeBtn = document.getElementById('resume-btn');
    const restartBtn = document.getElementById('restart-btn');
    const homeBtn = document.getElementById('home-btn');
    if (resumeBtn) resumeBtn.addEventListener('click', () => { if (isPaused) togglePause(); });
    if (restartBtn) restartBtn.addEventListener('click', () => { if (isPaused) togglePause(); startGame(); });
    if (homeBtn) homeBtn.addEventListener('click', () => { if (isPaused) togglePause(); switchScreen('home'); });

    const exportBtn = document.getElementById('export-save');
    const importBtn = document.getElementById('import-save');
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json';
    importInput.style.display = 'none';
    importInput.id = 'import-input';
    document.body.appendChild(importInput);

    if (exportBtn) exportBtn.addEventListener('click', exportSave);
    if (importBtn) importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', handleImportFile);
  }

  function exportSave() {
    const data = JSON.stringify(save, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nebula_tide_save.json';
    a.click();
    URL.revokeObjectURL(url);
    toast('Save exported');
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        // Basic validation
        if (typeof parsed !== 'object' || parsed === null) throw new Error('Invalid save');
        // Merge into save and persist
        Object.assign(save, parsed);
        save.ownedShips = parsed.ownedShips || save.ownedShips;
        save.upgrades = { ...save.upgrades, ...(parsed.upgrades || {}) };
        save.leaderboard = parsed.leaderboard || save.leaderboard || [];
        persist();
        refreshUi();
        toast('Save imported');
      } catch (err) {
        toast('Failed to import save');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  resize();
  buildWorld();
  ship = createShip();
  refreshUi();
  setupUiBindings();
  app.dataset.ready = 'true';
  app.dataset.mode = 'home';

  // Start background music when appropriate
  if (!save.muted) startMusic();

  // Swap setInterval for requestAnimationFrame for smoother rendering
  function rafLoop(now) {
    loop(now);
    requestAnimationFrame(rafLoop);
  }
  requestAnimationFrame(rafLoop);
})();
