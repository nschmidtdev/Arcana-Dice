/*
 * Arcana Dice Tray – Three.js stage: renderer, lights, tray, active die,
 * layout/camera and animation loop. Pool, drag and export are composed
 * collaborators (PoolSystem, DragController, ResultExporter).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { TAU, DICE, clamp, easeOutCubic, randFloat, reducedMotion, EMBED } = Rules;
  const { DieBody, DieMath, DiceCatalog, MatTextureFactory, PoolSystem, CupSystem, DragController, ResultExporter } = Arcana;

  const LIFT = 0.58;               // die hovers high above the felt before release
  const SPIN_BOOST = 4.0;          // whirl charge 0..1 multiplies throw speed by 1..5
  const MAX_LAUNCH_SPEED = 20.5;   // world units per second
  const MAX_SPIN = 30;             // angular speed cap in rad/s
  const TILT = MatTextureFactory.TILT;
  const COS_T = MatTextureFactory.COS_T;
  const SIN_T = MatTextureFactory.SIN_T;
  const WALL_T = 0.24;
  const WALL_H = MatTextureFactory.WALL_H;
  const EDGE_MARGIN = 0.07;
  const FRAME_LIFT = MatTextureFactory.FRAME_LIFT;

  class TrayScene {
    constructor(opts) {
      this.dom = opts.dom;
      this.hooks = opts.hooks;
      this.isRerollLocked = opts.isRerollLocked || (() => false);
      this.consts = { LIFT, SPIN_BOOST, MAX_LAUNCH_SPEED, MAX_SPIN, POOL_ROLL_MAX: 6.5 };

      this.initRenderer();
      this.initScene();
      this.initCamera();
      this.initLights();

      // ----- Dice catalog -----
      this.catalog = new DiceCatalog(this.renderer);
      this.scene.environment = this.catalog.envTexture;

      this.activeType = this.catalog.assets[opts.initialType] ? opts.initialType : 'd20';
      this.initActiveDie();

      // ----- Tray, rings, aim arrow, effects -----
      this.initTray();
      this.initEffects();
      this.bounds = { x: 2.2, z: 2.1 };
      this.settleAnim = null;
      this.physics = null;
      this.body = null;
      this.matTextureFactory = new MatTextureFactory(this.renderer);
      this.matTexture = null;

      // Composed collaborators
      this.pool = new PoolSystem(this);
      this.drag = new DragController(this);
      this.exporter = new ResultExporter(this);
      this.clock = new THREE.Clock();
      this._dbgN = new THREE.Vector3();
      this.uiMode = opts.initialUiMode === 'custom' ? 'custom'
        : opts.initialUiMode === 'cup' ? 'cup' : 'single';
      this.cup = new CupSystem(this);

      // ----- Initial die, resize observer, loop -----
      this.layout();
      this.activateDie(this.activeType, opts.initialValue);
      if (this.uiMode === 'custom') {
        this.setUiMode('custom', opts.initialPoolCounts || {}, opts.initialPoolValues || null);
      } else if (this.uiMode === 'cup') {
        const inCup = opts.initialCupInCup !== false;
        this.setUiMode('cup', opts.initialPoolCounts || {}, opts.initialPoolValues || null, opts.initialPoolHeld || null, { inCup });
      }
      this.resizeObserver = new ResizeObserver(() => this.layout());
      this.resizeObserver.observe(this.dom.stageView);
      this.renderer.setAnimationLoop(() => this.tick());
    }

    initRenderer() {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.dom.canvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
    }

    initScene() {
      this.scene = new THREE.Scene();
    }

    initCamera() {
      // Orthographic camera, mostly top-down with a small tilt for depth.
      const CAMERA_DIST = 20;
      this.camera = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 60);
      this.camera.position.set(0, COS_T * CAMERA_DIST, SIN_T * CAMERA_DIST);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateMatrixWorld();
    }

    initLights() {
      this.scene.add(new THREE.HemisphereLight(0xb6bcff, 0x30151b, 0.74));

      const keyLight = new THREE.DirectionalLight(0xffe2c0, 2.92);
      keyLight.position.set(-4.0, 9.8, -3.6);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -6.2;
      keyLight.shadow.camera.right = 6.2;
      keyLight.shadow.camera.top = 6.2;
      keyLight.shadow.camera.bottom = -6.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.03;
      keyLight.shadow.radius = 5;
      this.scene.add(keyLight);
      this.scene.add(keyLight.target);
      this.keyLight = keyLight;

      const rimLight = new THREE.DirectionalLight(0x8d9cff, 2.05);
      rimLight.position.set(5.4, 4.6, 5.6);
      this.scene.add(rimLight);

      const warmFill = new THREE.PointLight(0xff9356, 15, 16, 2);
      warmFill.position.set(0, 4.6, 1.2);
      this.scene.add(warmFill);
    }

    tuneDieMaterial(mat, anchorList) {
      // Softer specular response on the 100-faced die so its tiny top face never washes out.
      const dense = anchorList.length >= 90;
      mat.roughness = dense ? 0.5 : 0.33;
      mat.metalness = dense ? 0.12 : 0.2;
      mat.clearcoat = dense ? 0.4 : 0.9;
      mat.clearcoatRoughness = dense ? 0.52 : 0.2;
      mat.envMapIntensity = dense ? 0.68 : 1.05;
      mat.needsUpdate = true;
    }

    makePoolDieMaterial(assetD) {
      const mat = new THREE.MeshPhysicalMaterial({
        map: assetD.texture,
        sheen: 0.3,
        sheenColor: new THREE.Color(0xffad63),
        sheenRoughness: 0.55
      });
      this.tuneDieMaterial(mat, assetD.anchors);
      return mat;
    }

    initActiveDie() {
      const asset = this.catalog.assets[this.activeType];
      this.asset = asset;
      this.R = asset.radius;
      this.inradius = asset.inradius;
      this.vertices = asset.vertices;
      this.anchors = asset.anchors;
      this.uiMode = 'single';

      const dieMaterial = new THREE.MeshPhysicalMaterial({
        map: asset.texture,
        sheen: 0.3,
        sheenColor: new THREE.Color(0xffad63),
        sheenRoughness: 0.55
      });
      this.tuneDieMaterial(dieMaterial, asset.anchors);
      this.dieMaterial = dieMaterial;

      const die = new THREE.Mesh(asset.geometry, dieMaterial);
      die.castShadow = true;
      die.receiveShadow = true;
      die.position.set(0, asset.inradius, 0);
      die.renderOrder = 2;
      this.scene.add(die);
      this.die = die;
    }

    initTray() {
      const scene = this.scene;

      // ----- Tray: felt mat + walls + gold inlays -----
      this.matMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.03 })
      );
      this.matMesh.rotation.x = -Math.PI / 2;
      this.matMesh.position.set(0, 0, 0);
      this.matMesh.receiveShadow = true;
      scene.add(this.matMesh);

      const wallMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x261716,
        roughness: 0.42,
        metalness: 0.44,
        clearcoat: 0.35,
        clearcoatRoughness: 0.35,
        envMapIntensity: 0.9
      });
      const trimMaterial = new THREE.MeshStandardMaterial({
        color: 0xdfa95e,
        roughness: 0.3,
        metalness: 0.82,
        emissive: 0x4a2a0e,
        emissiveIntensity: 0.32,
        envMapIntensity: 1.0
      });
      const unitBox = new THREE.BoxGeometry(1, 1, 1);
      this.unitBox = unitBox;

      const walls = {
        n: new THREE.Mesh(unitBox, wallMaterial),
        s: new THREE.Mesh(unitBox, wallMaterial),
        w: new THREE.Mesh(unitBox, wallMaterial),
        e: new THREE.Mesh(unitBox, wallMaterial)
      };
      const trims = {
        n: new THREE.Mesh(unitBox, trimMaterial),
        s: new THREE.Mesh(unitBox, trimMaterial),
        w: new THREE.Mesh(unitBox, trimMaterial),
        e: new THREE.Mesh(unitBox, trimMaterial)
      };
      Object.values(walls).forEach((m) => {
        // Tall walls otherwise cast asymmetric dark bands over the felt.
        // Dice still cast shadows; only the enclosing frame is excluded.
        m.castShadow = false;
        m.receiveShadow = true;
        scene.add(m);
      });
      Object.values(trims).forEach((m) => {
        m.receiveShadow = true;
        scene.add(m);
      });
      this.walls = walls;
      this.trims = trims;

      // ----- Ring under the die (grab affordance), scaled per die radius -----
      this.ringMaterial = new THREE.MeshBasicMaterial({
        color: 0xffcf8e,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      });
      this.ringMesh = new THREE.Mesh(new THREE.RingGeometry(1.16, 1.205, 72), this.ringMaterial);
      this.ringMesh.rotation.x = -Math.PI / 2;
      this.ringMesh.position.set(0, 0.022, 0);
      this.ringMesh.renderOrder = 1;
      scene.add(this.ringMesh);

      // Thin halo around the whole pool while it is being moved as a group.
      this.groupRingMaterial = new THREE.MeshBasicMaterial({
        color: 0xffcf8e,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      });
      this.groupRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.982, 1.0, 96), this.groupRingMaterial);
      this.groupRingMesh.rotation.x = -Math.PI / 2;
      this.groupRingMesh.position.set(0, 0.024, 0);
      this.groupRingMesh.visible = false;
      this.groupRingMesh.renderOrder = 1;
      scene.add(this.groupRingMesh);

      // ----- Bumper rail glow (flashes when a die hits the rim) -----
      this.railGlow = {};
      this.railFlash = { N: 0, S: 0, W: 0, E: 0 };
      ['N', 'S', 'W', 'E'].forEach((side) => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffd18a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false
        });
        const mesh = new THREE.Mesh(unitBox, mat);
        mesh.visible = false;
        mesh.renderOrder = 1;
        scene.add(mesh);
        this.railGlow[side] = { mesh, mat };
      });

      // ----- Drag aim arrow (points in the throw direction) -----
      const aimShape = new THREE.Shape();
      {
        const x0 = 1.28, x1 = 1.72, x2 = 2.2, hw = 0.06, hh = 0.17;
        aimShape.moveTo(x0, -hw);
        aimShape.lineTo(x1, -hw);
        aimShape.lineTo(x1, -hh);
        aimShape.lineTo(x2, 0);
        aimShape.lineTo(x1, hh);
        aimShape.lineTo(x1, hw);
        aimShape.lineTo(x0, hw);
        aimShape.closePath();
      }
      this.aimMaterial = new THREE.MeshBasicMaterial({
        color: 0xffc97d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide
      });
      this.aimMesh = new THREE.Mesh(new THREE.ShapeGeometry(aimShape), this.aimMaterial);
      this.aimMesh.rotation.x = -Math.PI / 2;
      this.aimGroup = new THREE.Group();
      this.aimGroup.add(this.aimMesh);
      this.aimGroup.position.y = 0.03;
      this.aimGroup.visible = false;
      scene.add(this.aimGroup);
    }

    initEffects() {
      const scene = this.scene;
      // ----- Spark texture, floating motes, burst particles -----
      const sparkTex = this.catalog.createSparkTexture();
      const pixelRatio = this.renderer.getPixelRatio();

      const DUST_COUNT = 34;
      const dustGeometry = new THREE.BufferGeometry();
      const dustPositions = new Float32Array(DUST_COUNT * 3);
      const dustColors = new Float32Array(DUST_COUNT * 3);
      const dustSeeds = [];
      const colorA = new THREE.Color(0xffc47c);
      const colorB = new THREE.Color(0xa7a0ff);
      for (let i = 0; i < DUST_COUNT; i++) {
        const x = (randFloat() * 2 - 1) * 2.3;
        const y = 0.4 + randFloat() * 1.9;
        const z = (randFloat() * 2 - 1) * 2.2;
        dustPositions[i * 3] = x;
        dustPositions[i * 3 + 1] = y;
        dustPositions[i * 3 + 2] = z;
        const col = colorA.clone().lerp(colorB, randFloat() * 0.55);
        dustColors[i * 3] = col.r;
        dustColors[i * 3 + 1] = col.g;
        dustColors[i * 3 + 2] = col.b;
        dustSeeds.push({
          baseX: x,
          baseZ: z,
          speed: 0.025 + randFloat() * 0.055,
          sway: 0.05 + randFloat() * 0.14,
          phase: randFloat() * TAU
        });
      }
      dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
      const dustMaterial = new THREE.PointsMaterial({
        size: 3.4 * pixelRatio,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: false,
        toneMapped: false
      });
      const dust = new THREE.Points(dustGeometry, dustMaterial);
      dust.frustumCulled = false;
      scene.add(dust);

      this.DUST_COUNT = DUST_COUNT;
      this.dustGeometry = dustGeometry;
      this.dustSeeds = dustSeeds;

      const BURST_MAX = 110;
      const burstPositions = new Float32Array(BURST_MAX * 3);
      const burstGeometry = new THREE.BufferGeometry();
      burstGeometry.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
      burstGeometry.setDrawRange(0, 0);
      const burstMaterial = new THREE.PointsMaterial({
        size: 8.5 * pixelRatio,
        map: sparkTex,
        color: 0xffd07a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: false,
        toneMapped: false
      });
      const burstPoints = new THREE.Points(burstGeometry, burstMaterial);
      burstPoints.frustumCulled = false;
      scene.add(burstPoints);

      this.BURST_MAX = BURST_MAX;
      this.burstPositions = burstPositions;
      this.burstGeometry = burstGeometry;
      this.burstMaterial = burstMaterial;
      this.burstFx = null;
    }

    triggerBurst(colorHex, count, speedScale, origin) {
      if (reducedMotion) return;
      const n = Math.min(count, this.BURST_MAX);
      let ox, oy, oz;
      if (origin) {
        ox = origin.x; oy = origin.y; oz = origin.z;
      } else if ((this.uiMode === 'custom' || this.uiMode === 'cup') && this.pool.poolDice.length) {
        let sx = 0, sy = 0, sz = 0;
        this.pool.poolDice.forEach((d) => { sx += d.mesh.position.x; sy += d.mesh.position.y; sz += d.mesh.position.z; });
        ox = sx / this.pool.poolDice.length; oy = sy / this.pool.poolDice.length + 0.35; oz = sz / this.pool.poolDice.length;
      } else {
        ox = this.physics.body.p.x;
        oy = this.physics.body.p.y + 0.35 * this.R;
        oz = this.physics.body.p.z;
      }
      this.burstFx = { start: performance.now(), life: 1350, count: n, items: [] };
      this.burstMaterial.color.setHex(colorHex);
      for (let i = 0; i < n; i++) {
        const angle = randFloat() * TAU;
        const speed = (1.0 + randFloat() * 2.7) * speedScale;
        const p0 = new THREE.Vector3(
          ox + (randFloat() - 0.5) * 0.7,
          oy + (randFloat() - 0.5) * 0.4,
          oz + (randFloat() - 0.5) * 0.7
        );
        this.burstFx.items.push({
          p0,
          vx: Math.cos(angle) * speed,
          vy: 0.9 + randFloat() * 2.3 * speedScale,
          vz: Math.sin(angle) * speed
        });
        this.burstPositions[i * 3] = p0.x;
        this.burstPositions[i * 3 + 1] = p0.y;
        this.burstPositions[i * 3 + 2] = p0.z;
      }
      this.burstGeometry.setDrawRange(0, n);
      this.burstGeometry.attributes.position.needsUpdate = true;
    }

    isMobileDockMode() {
      if (this.uiMode !== 'cup' || EMBED) return false;
      const Bench = Arcana.CupBench;
      if (!Bench) return false;
      const w = Number(global.innerWidth) || 0;
      const h = Number(global.innerHeight) || 0;
      return Bench.isMobileDockViewport(w, h, false);
    }

    isDockAboveMode() {
      if (this.uiMode !== 'cup' || EMBED) return false;
      return !!(Arcana.CupBench && Arcana.CupBench.isDockAboveViewport(false));
    }

    getDockScale() {
      const Bench = Arcana.CupBench;
      if (!Bench) return 1;
      const w = Number(global.innerWidth) || 0;
      const h = Number(global.innerHeight) || 0;
      const s = Bench.dockScaleFor(w, h, EMBED);
      return s == null ? Bench.BENCH_SCALE_FULL : s;
    }

    getCupBenchSpec() {
      const dice = this.pool && Array.isArray(this.pool.poolDice) ? this.pool.poolDice : [];
      const types = dice.map((d) => d && d.type).filter(Boolean);
      return { count: types.length, types };
    }

    fitCameraToBounds() {
      // Compact embeds crop the outer margins so dice stay large and readable
      // inside a small iframe viewport.
      const compact = EMBED;
      const aspect = this.camera.aspect;
      const baseHc = Math.max(compact ? 2.12 : 2.55, (compact ? 1.9 : 2.25) / aspect);
      const Bench = Arcana.CupBench;
      let Hc = baseHc;
      let Wx;
      let centerX = 0;
      if (this.uiMode === 'cup' && Bench && this.isDockAboveMode()) {
        // All non-embed viewports: dock (cup left, dynamic bench right) sits
        // ABOVE the tray; maximize tray size, keep uniform projection.
        const spec = this.getCupBenchSpec();
        const mf = Bench.mobileStageFit(aspect, Object.assign({ scale: this.getDockScale() }, spec));
        return {
          mobileFit: mf,
          Hc: Math.max(mf.top, mf.bottom),
          halfW: mf.halfW,
          Wx: mf.Wx,
          Wz: mf.Wz,
          centerX: 0
        };
      }
      if (this.uiMode === 'cup' && Bench) {
        // Embed only: keep the established 3-zone layout (cup left, tray center,
        // bench right) while the right bench follows the actual pool.
        const spec = this.getCupBenchSpec();
        const leftStrip = Bench.CUP_STRIP_WIDTH;
        const rightStrip = Bench.stripWidth(compact, spec);
        const benchHeight = Bench.metrics(Bench.defaultScale(compact), spec).height;
        const margin = compact ? 0.08 : 0.12;
        const benchMarginY = compact ? 0.10 : 0.12;
        if (Hc < benchHeight / 2 + benchMarginY) Hc = benchHeight / 2 + benchMarginY;
        const desiredWx = compact ? 1.55 : 1.65;
        const neededHalfW = desiredWx + WALL_T + (leftStrip + rightStrip) / 2 + margin;
        if (Hc * aspect < neededHalfW) Hc = neededHalfW / aspect;
        const halfW0 = Hc * aspect;
        Wx = Math.max(desiredWx, (2 * halfW0 - 2 * margin - 2 * WALL_T - leftStrip - rightStrip) / 2);
        const leftEdge = -(Wx + WALL_T + leftStrip);
        const rightEdge = Wx + WALL_T + rightStrip;
        centerX = (leftEdge + rightEdge) / 2;
      } else {
        Wx = Math.max(compact ? 2.2 : 1.78, (Hc * aspect) - WALL_T - 0.10);
      }
      const halfW = Hc * aspect;
      const Wz = Math.max(compact ? 1.8 : 1.9, (Hc - EDGE_MARGIN - WALL_H * SIN_T) / COS_T - WALL_T);
      return { Hc, halfW, Wx, Wz, centerX };
    }

    handleImpact(strength, kind) {
      if (kind !== 'table') {
        const side = kind.slice(4); // wallE -> E, wallN -> N, ...
        if (this.railFlash[side] !== undefined) {
          this.railFlash[side] = Math.max(this.railFlash[side], clamp(strength / 7, 0.35, 1));
        }
      }
      this.hooks.onImpact(strength, kind);
    }

    buildActivePhysics() {
      this.physics = new DieBody({
        vertices: this.vertices,
        anchors: this.anchors,
        R: this.R,
        inradius: this.inradius,
        onImpact: (strength, kind) => this.handleImpact(strength, kind),
        onRest: (rest) => {
          this.settleAnim = {
            start: performance.now(),
            duration: reducedMotion ? 140 : 380,
            qFrom: this.physics.body.q.clone(),
            qTo: rest.qTarget,
            pFrom: this.physics.body.p.clone(),
            pTo: rest.pTarget,
            result: rest.result
          };
          this.ringMesh.visible = false;
          this.aimGroup.visible = false;
        }
      });
      this.body = this.physics.body;
    }

    setTopFace(value) {
      this.settleAnim = null;
      const asset = this.asset;
      const anchor = asset.byValue.get(value) || asset.byValue.get(asset.cfg.start) || asset.anchors[0];
      const p = new THREE.Vector3(0, this.inradius, 0);
      const q = DieMath.quaternionForAnchor(anchor);
      this.physics.holdAt(p, q);
      this.die.position.copy(p);
      this.die.quaternion.copy(q);
      this.ringMesh.visible = true;
      this.ringMesh.position.set(0, 0.022, 0);
      this.ringMesh.scale.setScalar(this.R);
      this.ringMaterial.opacity = 0.12;
      this.aimGroup.visible = false;
      this.aimMaterial.opacity = 0;
    }

    setDie(typeId, topValue) {
      this.activateDie(typeId, topValue);
    }

    activateDie(typeId, topValue) {
      const nextType = DICE[typeId] ? typeId : 'd20';
      const asset = this.catalog.assets[nextType];
      this.activeType = nextType;
      this.asset = asset;
      this.R = asset.radius;
      this.inradius = asset.inradius;
      this.vertices = asset.vertices;
      this.anchors = asset.anchors;

      this.die.geometry = asset.geometry;
      this.dieMaterial.map = asset.texture;
      this.tuneDieMaterial(this.dieMaterial, this.anchors);

      this.buildActivePhysics();
      this.physics.setBounds(this.bounds.x, this.bounds.z);
      this.setTopFace(topValue);
      this.drag.hoveringDie = false;
      this.dom.canvas.style.cursor = 'default';
    }

    setUiMode(mode, counts, values, held, options) {
      const next = mode === 'custom' ? 'custom' : mode === 'cup' ? 'cup' : 'single';
      const drag = this.drag.drag;
      if (drag.active && drag.kind === 'group') this.drag.resetGroupDragState();
      this.uiMode = next;
      drag.active = false;
      drag.pointerId = null;
      drag.dieIndex = -1;
      drag.kind = 'single';
      drag.groupOffsets = [];
      this.drag.hoveringDie = false;
      this.pool.poolHoverIndex = -1;
      this.settleAnim = null;
      this.aimGroup.visible = false;
      this.aimMaterial.opacity = 0;
      this.groupRingMesh.visible = false;
      this.groupRingMaterial.opacity = 0;
      this.dom.canvas.style.cursor = 'default';
      this.layout();
      if (next === 'single') {
        this.pool.poolGroup.visible = false;
        this.die.visible = true;
        this.ringMesh.visible = true;
        if (this.cup) this.cup.setVisible(false);
      } else {
        this.die.visible = false;
        this.pool.poolGroup.visible = true;
        this.ringMesh.visible = false;
        this.pool.sync(counts || {}, values || null, next === 'cup' ? (held || null) : null);
        if (next === 'cup') {
          // Re-run layout now that the actual cup pool (count/types) is known:
          // bench metrics and camera fit depend on it.
          this.layout();
        }
        if (this.cup) {
          if (next === 'cup') {
            this.cup.setVisible(true);
            this.cup.setHeldFlags(held || null, { instant: true });
            if (options && options.inCup) this.cup.placeAllInCup();
            else this.cup.placeOnMat();
          } else {
            this.cup.setVisible(false);
          }
        }
      }
    }

    layout() {
      const w = this.dom.stageView.clientWidth;
      const h = this.dom.stageView.clientHeight;
      if (!w || !h) return;

      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      const fit = this.fitCameraToBounds();
      const Hc = Number.isFinite(fit.Hc) && fit.Hc > 0 ? fit.Hc : 2.55;
      const halfW = Number.isFinite(fit.halfW) && fit.halfW > 0 ? fit.halfW : 2.55;
      // Defensive floor: no fit result may ever feed zero/negative dimensions
      // into the mat texture generator and abort 3D initialization.
      const MIN_LAYOUT_WX = 1.0;
      const MIN_LAYOUT_WZ = 1.0;
      const Wx = Math.max(MIN_LAYOUT_WX, Number.isFinite(fit.Wx) ? fit.Wx : 0);
      const Wz = Math.max(MIN_LAYOUT_WZ, Number.isFinite(fit.Wz) ? fit.Wz : 0);
      const centerX = fit.centerX || 0;
      const mf = fit.mobileFit || null;

      if (mf) {
        this.camera.left = mf.left;
        this.camera.right = mf.right;
        this.camera.top = mf.top;
        this.camera.bottom = -mf.bottom;
      } else {
        this.camera.left = centerX - halfW;
        this.camera.right = centerX + halfW;
        this.camera.top = Hc + FRAME_LIFT;
        this.camera.bottom = -Hc + FRAME_LIFT;
      }
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      this.bounds.x = Wx;
      this.bounds.z = Wz;
      if (this.physics) this.physics.setBounds(Wx, Wz);

      this.matMesh.scale.set(Wx * 2, Wz * 2, 1);
      const tex = this.matTextureFactory.create(Wx, Wz);
      if (this.matTexture) this.matTexture.dispose();
      this.matTexture = tex;
      this.matMesh.material.map = tex;
      this.matMesh.material.needsUpdate = true;

      const lenNS = 2 * (Wx + WALL_T);
      this.walls.n.scale.set(lenNS, WALL_H, WALL_T);
      this.walls.n.position.set(0, WALL_H / 2, -(Wz + WALL_T / 2));
      this.walls.s.scale.set(lenNS, WALL_H, WALL_T);
      this.walls.s.position.set(0, WALL_H / 2, +(Wz + WALL_T / 2));
      this.walls.w.scale.set(WALL_T, WALL_H, 2 * Wz);
      this.walls.w.position.set(-(Wx + WALL_T / 2), WALL_H / 2, 0);
      this.walls.e.scale.set(WALL_T, WALL_H, 2 * Wz);
      this.walls.e.position.set(+(Wx + WALL_T / 2), WALL_H / 2, 0);

      this.trims.n.scale.set(Math.max(0.1, lenNS - 0.36), 0.03, 0.05);
      this.trims.n.position.set(0, WALL_H + 0.015, -(Wz + WALL_T / 2));
      this.trims.s.scale.set(Math.max(0.1, lenNS - 0.36), 0.03, 0.05);
      this.trims.s.position.set(0, WALL_H + 0.015, +(Wz + WALL_T / 2));
      this.trims.w.scale.set(0.05, 0.03, Math.max(0.1, 2 * Wz - 0.36));
      this.trims.w.position.set(-(Wx + WALL_T / 2), WALL_H + 0.015, 0);
      this.trims.e.scale.set(0.05, 0.03, Math.max(0.1, 2 * Wz - 0.36));
      this.trims.e.position.set(+(Wx + WALL_T / 2), WALL_H + 0.015, 0);

      // Place flashes on the visible upper inner lip. Floor-level strips are
      // hidden by the near wall and appear displaced from the far rail.
      const glowY = WALL_H + 0.04;
      this.railGlow.N.mesh.position.set(0, glowY, -Wz - 0.06);
      this.railGlow.N.mesh.scale.set(Math.max(0.2, 2 * Wx - 0.12), 0.012, 0.09);
      this.railGlow.S.mesh.position.set(0, glowY, Wz + 0.06);
      this.railGlow.S.mesh.scale.set(Math.max(0.2, 2 * Wx - 0.12), 0.012, 0.09);
      this.railGlow.W.mesh.position.set(-Wx - 0.06, glowY, 0);
      this.railGlow.W.mesh.scale.set(0.09, 0.012, Math.max(0.2, 2 * Wz - 0.12));
      this.railGlow.E.mesh.position.set(Wx + 0.06, glowY, 0);
      this.railGlow.E.mesh.scale.set(0.09, 0.012, Math.max(0.2, 2 * Wz - 0.12));

      const drag = this.drag.drag;
      if (this.physics && this.body && !(drag.active && drag.kind === 'pool')) {
        const limX = Math.max(0.2, Wx - this.R * 0.72);
        const limZ = Math.max(0.2, Wz - this.R * 0.72);
        if (!this.physics.isActive() && !this.settleAnim) {
          this.body.p.x = clamp(this.body.p.x, -limX, limX);
          this.body.p.z = clamp(this.body.p.z, -limZ, limZ);
          if (drag.active) {
            drag.target.x = clamp(drag.target.x, -limX, limX);
            drag.target.z = clamp(drag.target.z, -limZ, limZ);
          } else {
            this.die.position.x = this.body.p.x;
            this.die.position.z = this.body.p.z;
          }
        }
      }

      this.pool.layout();
      if (this.cup) this.cup.layout();
    }

    tick() {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;
      const frameNow = performance.now();
      const bounds = this.bounds;
      const dom = this.dom;

      // Dust / embers drifting above the tray.
      const dp = this.dustGeometry.attributes.position.array;
      for (let i = 0; i < this.DUST_COUNT; i++) {
        const seed = this.dustSeeds[i];
        let y = dp[i * 3 + 1] + seed.speed * dt;
        if (y > 2.6) y = 0.35;
        dp[i * 3 + 1] = y;
        let x = seed.baseX + Math.sin(elapsed * 0.22 + seed.phase) * seed.sway;
        let z = seed.baseZ + Math.cos(elapsed * 0.17 + seed.phase) * seed.sway;
        const limX = Math.max(0.4, bounds.x - 0.18);
        const limZ = Math.max(0.4, bounds.z - 0.18);
        x = ((x + limX) % (2 * limX) + 2 * limX) % (2 * limX) - limX;
        z = ((z + limZ) % (2 * limZ) + 2 * limZ) % (2 * limZ) - limZ;
        dp[i * 3] = x;
        dp[i * 3 + 2] = z;
      }
      this.dustGeometry.attributes.position.needsUpdate = true;

      // Bumper rail glows fade out after rim impacts.
      ['N', 'S', 'W', 'E'].forEach((side) => {
        if (this.railFlash[side] > 0.002) {
          this.railFlash[side] *= Math.exp(-dt * 6.5);
          this.railGlow[side].mesh.visible = true;
          this.railGlow[side].mat.opacity = Math.min(1, this.railFlash[side]) * 0.95;
        } else if (this.railGlow[side].mesh.visible) {
          this.railFlash[side] = 0;
          this.railGlow[side].mesh.visible = false;
          this.railGlow[side].mat.opacity = 0;
        }
      });

      // Burst particles.
      if (this.burstFx) {
        const t = (frameNow - this.burstFx.start) / 1000;
        const lifeSec = this.burstFx.life / 1000;
        if (t >= lifeSec) {
          this.burstFx = null;
          this.burstMaterial.opacity = 0;
          this.burstGeometry.setDrawRange(0, 0);
        } else {
          const u = t / lifeSec;
          const gravity = 3.1;
          for (let i = 0; i < this.burstFx.count; i++) {
            const it = this.burstFx.items[i];
            this.burstPositions[i * 3] = it.p0.x + it.vx * t * (1 - 0.2 * t);
            this.burstPositions[i * 3 + 1] = it.p0.y + it.vy * t - 0.5 * gravity * t * t;
            this.burstPositions[i * 3 + 2] = it.p0.z + it.vz * t * (1 - 0.2 * t);
          }
          this.burstGeometry.attributes.position.needsUpdate = true;
          this.burstMaterial.opacity = Math.pow(1 - u, 1.45) * 0.95;
        }
      }

      if (this.drag.drag.active) {
        this.drag.update(dt, frameNow, elapsed);
      } else if (this.uiMode === 'custom') {
        this.pool.update(dt, frameNow, elapsed);
      } else if (this.uiMode === 'cup') {
        if (this.cup) this.cup.update(dt, frameNow, elapsed);
        this.pool.update(dt, frameNow, elapsed);
        if (this.cup) this.cup.resolveMatDiceObstacle();
      } else if (this.settleAnim) {
        this.ringMesh.visible = false;
        if (this.aimGroup.visible) {
          this.aimMaterial.opacity += (0 - this.aimMaterial.opacity) * Math.min(1, dt * 16);
          if (this.aimMaterial.opacity < 0.012) this.aimGroup.visible = false;
        }

        const a = this.settleAnim;
        const tt = clamp((frameNow - a.start) / a.duration, 0, 1);
        const e = easeOutCubic(tt);
        this.die.quaternion.slerpQuaternions(a.qFrom, a.qTo, e);
        this.die.position.lerpVectors(a.pFrom, a.pTo, e);

        if (tt >= 1) {
          this.body.q.copy(a.qTo);
          this.body.p.copy(a.pTo);
          this.die.quaternion.copy(a.qTo);
          this.die.position.copy(a.pTo);
          const result = a.result;
          this.settleAnim = null;
          this.hooks.onSettle(result);
        }
      } else {
        this.physics.update(dt);
        this.die.position.copy(this.body.p);
        this.die.quaternion.copy(this.body.q);

        if (this.physics.isActive()) {
          this.ringMesh.visible = false;
          if (this.aimGroup.visible) {
            this.aimMaterial.opacity += (0 - this.aimMaterial.opacity) * Math.min(1, dt * 16);
            if (this.aimMaterial.opacity < 0.012) this.aimGroup.visible = false;
          }
        } else {
          const hoveringDie = this.drag.hoveringDie;
          this.ringMesh.visible = true;
          this.ringMesh.position.set(this.body.p.x, 0.022, this.body.p.z);
          const hoverPulse = hoveringDie ? 0.48 + 0.06 * Math.sin(elapsed * 5) : 0.085 + 0.035 * Math.sin(elapsed * 2.1);
          const pulse = reducedMotion ? (hoveringDie ? 0.42 : 0.09) : hoverPulse;
          this.ringMaterial.opacity += (pulse - this.ringMaterial.opacity) * Math.min(1, dt * 10);
          this.ringMesh.scale.setScalar(this.R * (reducedMotion ? 1 : (hoveringDie ? 1.025 + 0.01 * Math.sin(elapsed * 5) : 1 + 0.01 * Math.sin(elapsed * 2.1))));
        }
      }

      this.renderer.render(this.scene, this.camera);
      void dom;
    }

    screenCenter() {
      const v = this.die.position.clone().project(this.camera);
      const rect = this.dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    poolScreenCenter() {
      return this.pool.screenCenter();
    }

    getDebug() {
      let top = null;
      let topY = -Infinity;
      for (const anchor of this.anchors) {
        this._dbgN.copy(anchor.dir).applyQuaternion(this.body.q);
        if (this._dbgN.y > topY) { topY = this._dbgN.y; top = anchor; }
      }
      const drag = this.drag.drag;
      return {
        dieType: this.activeType,
        mode: drag.active ? 'dragging' : this.physics.isActive() ? 'flying' : this.settleAnim ? 'settling' : 'asleep',
        topValue: top ? top.value : null,
        topY,
        radius: this.R,
        position: this.body.p.toArray(),
        quaternion: this.body.q.toArray(),
        velocity: this.body.v.toArray(),
        angular: this.body.w.toArray(),
        bounds: { x: this.bounds.x, z: this.bounds.z },
        dieScreen: this.screenCenter(),
        physicsAwake: this.physics.isActive(),
        rails: { N: this.railFlash.N, S: this.railFlash.S, W: this.railFlash.W, E: this.railFlash.E },
        internals: this.physics.getInternals(),
        aim: {
          visible: this.aimGroup.visible,
          opacity: this.aimMaterial.opacity,
          speed: drag.speedSmoothed,
          rotation: this.aimGroup.rotation.y,
          spin: drag.spin,
          boost: 1 + drag.spin * SPIN_BOOST,
          heldSpin: drag.active ? drag.holdSpeed : 0,
          heldAxis: drag.active ? [drag.holdAxisX, drag.holdAxisY, drag.holdAxisZ] : null
        }
      };
    }

    getPoolDebug() {
      return this.pool.getDebug();
    }

    startCupThrow(indices) {
      return this.cup ? this.cup.startShake(indices) : false;
    }

    startCupManualShake(indices) {
      return this.cup ? this.cup.startManualShake(indices) : false;
    }

    resetCupDiceToCup() {
      if (this.cup && this.uiMode === 'cup') this.cup.placeAllInCup();
    }

    setCupHeld(held, options) {
      if (this.cup) this.cup.setHeldFlags(held, options);
    }

    triggerCupSettlePop(now) {
      return this.cup ? this.cup.triggerSettlePop(now) : false;
    }

    getCupDebug() {
      return this.cup ? this.cup.getDebug() : null;
    }

    getLayoutDebug() {
      return {
        uiMode: this.uiMode,
        mobileDock: this.isMobileDockMode(),
        bounds: { x: this.bounds.x, z: this.bounds.z },
        camera: {
          left: this.camera.left,
          right: this.camera.right,
          top: this.camera.top,
          bottom: this.camera.bottom,
          aspect: this.camera.aspect
        }
      };
    }

    autoThrow() {
      return this.drag.autoThrow();
    }

    autoThrowPool() {
      return this.pool.autoThrow();
    }

    captureResultImage(options) {
      return this.exporter.captureResultImage(options);
    }

    getUiMode() {
      return this.uiMode;
    }

    burst(...args) {
      this.triggerBurst(...args);
    }

    cancelDragSafe() {
      if (this.drag.cupDrag && this.drag.cupDrag.active) {
        this.drag.endCupDrag();
      } else if (this.drag.drag.active) {
        this.drag.releaseDrag(null);
      }
    }
  }

  Arcana.TrayScene = TrayScene;
})(window);
