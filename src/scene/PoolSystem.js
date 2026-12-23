/*
 * Arcana Dice Tray – custom pool: dice creation, home layout, hitbox collisions,
 * compact hand cluster and settle deadline.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { TAU, clamp, easeOutCubic, randFloat, reducedMotion } = Rules;
  const { DieMath, DieBody } = Arcana;

  class PoolSystem {
    constructor(stage) {
      this.stage = stage;
      this.poolGroup = new THREE.Group();
      this.poolGroup.visible = false;
      stage.scene.add(this.poolGroup);

      this.poolDice = [];
      this.poolRollActive = false;
      this.poolHoverIndex = -1;
      this.poolLastImpactAt = 0;
      this.poolImpactCount = 0;
      this.poolCollisionPairs = 0;
      this.poolRollStart = 0;
      this.poolHardStop = false;

      this._pcN = new THREE.Vector3();
      this._pcRv = new THREE.Vector3();
      this._pcT = new THREE.Vector3();
      this._pcRa = new THREE.Vector3();
      this._pcRb = new THREE.Vector3();
      this._pcImp = new THREE.Vector3();
      this._pcWa = new THREE.Vector3();
      this._pcWb = new THREE.Vector3();
      this._pcMid = new THREE.Vector3();
    }

    poolHomePositions(n, maxR, area) {
      const bounds = this.stage.bounds;
      if (!n) return [];
      const minX = area && Number.isFinite(area.minX) ? area.minX : -bounds.x;
      const maxX = area && Number.isFinite(area.maxX) ? area.maxX : bounds.x;
      const minZ = area && Number.isFinite(area.minZ) ? area.minZ : -bounds.z;
      const maxZ = area && Number.isFinite(area.maxZ) ? area.maxZ : bounds.z;
      const centerX = (minX + maxX) / 2;
      const centerZ = (minZ + maxZ) / 2;
      const halfX = Math.max(0.15, (maxX - minX) / 2);
      const halfZ = Math.max(0.15, (maxZ - minZ) / 2);
      const availX = Math.max(0.15, halfX - maxR * 0.92 - 0.10);
      const availZ = Math.max(0.15, halfZ - maxR * 0.92 - 0.10);
      let best = null;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const sx = cols > 1 ? (2 * availX) / (cols - 1) : Infinity;
        const sz = rows > 1 ? (2 * availZ) / (rows - 1) : Infinity;
        const spacing = Math.min(sx, sz);
        const score = spacing - Math.abs(cols - rows) * 0.012;
        if (!best || score > best.score) best = { cols, rows, spacing, score };
      }
      const cols = best.cols;
      const rows = Math.ceil(n / cols);
      const sx = cols > 1 ? Math.min((2 * availX) / (cols - 1), 1.55) : 0;
      const sz = rows > 1 ? Math.min((2 * availZ) / (rows - 1), 1.55) : 0;
      const usedZ = (rows - 1) * sz;
      const out = [];
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const inRow = Math.min(cols, n - r * cols);
        const usedX = (inRow - 1) * sx;
        out.push(new THREE.Vector3(centerX - usedX / 2 + c * sx, 0, centerZ - usedZ / 2 + r * sz));
      }
      return out;
    }

    clear() {
      const stage = this.stage;
      if (stage.drag) {
        if (stage.drag.drag.active && stage.drag.drag.kind === 'group') stage.drag.resetGroupDragState();
        else if (stage.drag.drag.active && stage.drag.drag.kind === 'pool') {
          stage.drag.drag.active = false;
          stage.drag.drag.pointerId = null;
          stage.drag.drag.kind = 'single';
          stage.drag.drag.dieIndex = -1;
        }
      }
      this.poolDice.forEach((d) => {
        this.poolGroup.remove(d.mesh);
        if (d.mesh.material) d.mesh.material.dispose();
        d.settleAnim = null;
      });
      this.poolDice = [];
      while (this.poolGroup.children.length) this.poolGroup.remove(this.poolGroup.children[0]);
      this.poolRollActive = false;
      this.poolHardStop = false;
      this.poolRollStart = 0;
      this.poolHoverIndex = -1;
    }

    onDieRest(d, rest) {
      // Snap the simulated body to the aligned resting pose right away. The
      // mesh animates over a few frames; if another die hits it meanwhile the
      // animation is cancelled and the freshly woken body keeps rolling.
      d.physics.body.p.copy(rest.pTarget);
      d.physics.body.q.copy(rest.qTarget);
      d.settleAnim = {
        start: performance.now(),
        duration: reducedMotion ? 110 : 300,
        pFrom: d.mesh.position.clone(),
        pTo: rest.pTarget.clone(),
        qFrom: d.mesh.quaternion.clone(),
        qTo: rest.qTarget.clone()
      };
    }

    resolvePeers(self) {
      if (!this.poolRollActive || this.poolHardStop) return;
      if (self.cupHeld || self.inCup || self.inBench) return;
      const stage = this.stage;
      const MAX_LAUNCH_SPEED = stage.consts.MAX_LAUNCH_SPEED;
      const MAX_SPIN = stage.consts.MAX_SPIN;
      const a = self.physics.body;
      for (let j = 0; j < this.poolDice.length; j++) {
        if (j === self.index) continue;
        const peer = this.poolDice[j];
        if (peer.cupHeld || peer.inCup || peer.inBench) continue;
        const peerActive = peer.physics.isActive();
        // If both bodies are awake, the lower index resolves the pair during
        // its substep. A sleeping/settling peer is handled by the awake die.
        if (self.index > j && peerActive) continue;
        const b = peer.physics.body;
        this._pcN.subVectors(b.p, a.p);
        const dist = this._pcN.length();
        const minDist = self.hitR + peer.hitR;
        if (dist >= minDist || dist < 1e-6) continue;
        this._pcN.multiplyScalar(1 / dist);
        const overlap = minDist - dist;
        if (!peerActive) {
          if (peer.settleAnim) {
            peer.settleAnim = null;
            peer.mesh.position.copy(b.p);
            peer.mesh.quaternion.copy(b.q);
          }
          peer.physics.wake();
        }
        // Split the overlap so the hitboxes do not stay interpenetrated.
        const corr = overlap * 0.84 * 0.5;
        a.p.addScaledVector(this._pcN, -corr);
        b.p.addScaledVector(this._pcN, corr);

        // Relative velocity at the contact points (off-centre lever arms give
        // glancing blows some torque).
        this._pcRa.copy(this._pcN).multiplyScalar(self.hitR * 0.72);
        this._pcRb.copy(this._pcN).multiplyScalar(-peer.hitR * 0.72);
        this._pcWa.crossVectors(a.w, this._pcRa);
        this._pcWb.crossVectors(b.w, this._pcRb);
        this._pcRv.copy(b.v).add(this._pcWb).sub(a.v).sub(this._pcWa);
        const vn = this._pcRv.dot(this._pcN);
        if (vn >= 0) continue;

        const invIa = 1 / ((2 / 3) * self.R * self.R);
        const invIb = 1 / ((2 / 3) * peer.R * peer.R);
        const e = vn < -1.15 ? 0.62 : 0;
        const jn = -(1 + e) * vn / 2; // equal unit masses, lever along normal
        if (jn <= 0) continue;
        this._pcImp.copy(this._pcN).multiplyScalar(jn);
        b.v.add(this._pcImp);
        a.v.sub(this._pcImp);

        // Tangential friction impulse: keeps glancing hits lively and adds spin.
        this._pcT.copy(this._pcRv).addScaledVector(this._pcN, -vn);
        const tl = this._pcT.length();
        if (tl > 1e-4) {
          this._pcT.multiplyScalar(1 / tl);
          this._pcWa.crossVectors(this._pcRa, this._pcT);
          this._pcWb.crossVectors(this._pcRb, this._pcT);
          const denomT = 2 + invIa * this._pcWa.lengthSq() + invIb * this._pcWb.lengthSq();
          let jt = tl / denomT;
          const maxF = 0.16 * jn;
          if (jt > maxF) jt = maxF;
          if (jt > 0) {
            // Impulse on B is -jt * tangent; on A +jt * tangent.
            b.v.addScaledVector(this._pcT, -jt);
            a.v.addScaledVector(this._pcT, jt);
            b.w.addScaledVector(this._pcWb, -jt * invIb);
            a.w.addScaledVector(this._pcWa, jt * invIa);
          }
        }

        // Hard impacts inject chaotic spin so both dice tumble away vividly.
        if (vn < -1.05) {
          const strength = Math.min(6.8, -vn * 0.95);
          a.w.x += (randFloat() * 2 - 1) * strength * 0.7;
          a.w.y += (randFloat() * 2 - 1) * strength;
          a.w.z += (randFloat() * 2 - 1) * strength * 0.7;
          b.w.x += (randFloat() * 2 - 1) * strength;
          b.w.y += (randFloat() * 2 - 1) * strength * 1.15;
          b.w.z += (randFloat() * 2 - 1) * strength;
          const lenA = a.w.length();
          if (lenA > MAX_SPIN) a.w.multiplyScalar(MAX_SPIN / lenA);
          const lenB = b.w.length();
          if (lenB > MAX_SPIN) b.w.multiplyScalar(MAX_SPIN / lenB);
          const nowMs = performance.now();
          if (nowMs - this.poolLastImpactAt > 48) {
            this.poolLastImpactAt = nowMs;
            stage.handleImpact(-vn, 'die');
            this._pcMid.addVectors(a.p, b.p).multiplyScalar(0.5);
            stage.triggerBurst(0xffe2ae, 12, 0.55, this._pcMid);
          }
        }
        // Keep velocities bounded after an energetic pile-up.
        const maxLin = MAX_LAUNCH_SPEED + 2.5;
        if (a.v.lengthSq() > maxLin * maxLin) a.v.setLength(maxLin);
        if (b.v.lengthSq() > maxLin * maxLin) b.v.setLength(maxLin);
        if (a.v.y > 11) a.v.y = 11;
        if (b.v.y > 11) b.v.y = 11;
        this.poolCollisionPairs += 1;
        if (vn < -0.6) { self.hits += 1; peer.hits += 1; this.poolImpactCount += 1; }
      }
    }

    createDie(type, index, homePos, value, cupHeld) {
      const stage = this.stage;
      const assetD = stage.catalog.assets[type];
      const baseScale = stage.uiMode === 'cup'
        ? (Rules.CUP_TRAY_DIE_SCALE || 0.75)
        : 1;
      const scaled = baseScale !== 1;
      const R = assetD.radius * baseScale;
      const inradius = assetD.inradius * baseScale;
      const hitR = assetD.hitR * baseScale;
      const vertices = scaled
        ? assetD.vertices.map((v) => new THREE.Vector3(v.x * baseScale, v.y * baseScale, v.z * baseScale))
        : assetD.vertices;
      const mesh = new THREE.Mesh(assetD.geometry, stage.makePoolDieMaterial(assetD));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      mesh.scale.setScalar(baseScale);
      this.poolGroup.add(mesh);
      const d = {
        index,
        type,
        asset: assetD,
        mesh,
        R,
        inradius,
        hitR,
        vertices,
        anchors: assetD.anchors,
        assetRadius: assetD.radius,
        assetHitR: assetD.hitR,
        assetInradius: assetD.inradius,
        baseScale,
        physics: null,
        settleAnim: null,
        hits: 0,
        cupHeld: !!cupHeld,
        inCup: false,
        inBench: false
      };
      d.physics = new DieBody({
        vertices,
        anchors: assetD.anchors,
        R,
        inradius,
        onImpact: (strength, kind) => stage.handleImpact(strength, kind),
        onRest: (rest) => this.onDieRest(d, rest),
        onSubstep: () => this.resolvePeers(d)
      });
      d.physics.setBounds(stage.bounds.x, stage.bounds.z);
      const anchor = assetD.byValue.get(value) || assetD.byValue.get(assetD.cfg.start) || assetD.anchors[0];
      const p = new THREE.Vector3(homePos.x, inradius, homePos.z);
      const q = DieMath.quaternionForAnchor(anchor);
      d.physics.holdAt(p, q);
      mesh.position.copy(p);
      mesh.quaternion.copy(q);
      return d;
    }

    sync(counts, values, held) {
      this.clear();
      const types = Rules.poolTypes(counts);
      const bounds = this.stage.bounds;
      const cupMode = this.stage.uiMode === 'cup';
      const cupArea = cupMode ? {
        minX: Math.min(bounds.x - 0.35, -bounds.x + 1.95),
        maxX: bounds.x - 0.10,
        minZ: -bounds.z + 0.22,
        maxZ: bounds.z - 0.22
      } : null;
      const homes = this.poolHomePositions(types.length, 0.72, cupArea);
      types.forEach((type, i) => {
        const raw = values && values[i] != null ? values[i] : Rules.DICE[type].start;
        const isHeld = !!(held && held[i]);
        this.poolDice.push(this.createDie(type, i, homes[i], raw, isHeld));
      });
      this.poolGroup.visible = this.stage.uiMode === 'custom' || this.stage.uiMode === 'cup';
      this.poolRollActive = false;
      this.poolHoverIndex = -1;
    }

    autoThrow() {
      const stage = this.stage;
      const { TAU, randFloat } = Rules;
      const MAX_SPIN = stage.consts.MAX_SPIN;
      if (stage.uiMode !== 'custom' || stage.drag.drag.active || this.poolRollActive || !this.poolDice.length) return false;
      if (this.poolDice.some((d) => d.physics.isActive() || d.settleAnim)) return false;
      // Aim every die toward a loose cluster around the tray centre so they
      // meet in mid-air / on the felt and knock each other around.
      const bounds = stage.bounds;
      const cx = (randFloat() - 0.5) * bounds.x * 0.34;
      const cz = (randFloat() - 0.5) * bounds.z * 0.34;
      this.poolDice.forEach((d, i) => {
        const start = d.physics.body.p.clone();
        let dx = cx + (randFloat() - 0.5) * bounds.x * 0.34 - start.x;
        let dz = cz + (randFloat() - 0.5) * bounds.z * 0.34 - start.z;
        let dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          const a = randFloat() * TAU;
          dx = Math.cos(a); dz = Math.sin(a); dist = 1;
        }
        const ux = dx / dist, uz = dz / dist;
        const speed = 5.0 + randFloat() * 2.4;
        const jitter = (randFloat() - 0.5) * 0.42;
        const cj = Math.cos(jitter), sj = Math.sin(jitter);
        const v = new THREE.Vector3(
          (ux * cj - uz * sj) * speed,
          4.0 + randFloat() * 1.25 + (i % 3) * 0.14,
          (ux * sj + uz * cj) * speed
        );
        const p = start.clone();
        p.y = Math.max(p.y, d.inradius + 0.10);
        const q = d.physics.body.q.clone();
        const spinBase = 2.7 + speed * 0.82;
        const w = new THREE.Vector3(
          (v.z / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
          (randFloat() * 2 - 1) * spinBase * 1.2,
          (-v.x / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
        );
        if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
        d.settleAnim = null;
        d.physics.launch(p, q, v, w);
      });
      this.poolRollActive = true;
      this.poolHardStop = false;
      this.poolRollStart = performance.now();
      this.poolHoverIndex = -1;
      stage.drag.hoveringDie = false;
      stage.dom.canvas.style.cursor = 'default';
      return true;
    }

    topValue(d) {
      return DieMath.topAnchorFor(d.anchors, d.physics.body.q).value;
    }

    screenCenter() {
      const stage = this.stage;
      if (!this.poolDice.length) return stage.screenCenter();
      const c = new THREE.Vector3();
      this.poolDice.forEach((d) => c.add(d.mesh.position));
      c.multiplyScalar(1 / this.poolDice.length);
      const v = c.project(stage.camera);
      const rect = stage.dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    dieScreen(d) {
      const stage = this.stage;
      const v = d.mesh.position.clone().project(stage.camera);
      const rect = stage.dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    getDebug() {
      const stage = this.stage;
      const drag = stage.drag.drag;
      const pxPerWorld = stage.dom.canvas.getBoundingClientRect().width / (stage.camera.right - stage.camera.left);
      return {
        mode: 'custom',
        rolling: this.poolRollActive,
        hardStop: this.poolHardStop,
        heldSpin: drag.active && (drag.kind === 'pool' || drag.kind === 'group') ? drag.holdSpeed : 0,
        heldIndex: drag.active && drag.kind === 'pool' ? drag.dieIndex : -1,
        dragging: drag.active && drag.kind === 'group',
        dragOffset: drag.active && drag.kind === 'group' ? [drag.groupCurX - drag.groupStartX, drag.groupCurZ - drag.groupStartZ] : null,
        groupSpin: drag.active && drag.kind === 'group' ? drag.spin : 0,
        groupHeldSpin: drag.active && drag.kind === 'group'
          ? drag.groupOffsets.reduce((sum, o) => sum + (o.speed || 0), 0) / Math.max(1, drag.groupOffsets.length)
          : 0,
        bounds: { x: stage.bounds.x, z: stage.bounds.z },
        count: this.poolDice.length,
        collisions: this.poolImpactCount,
        pairContacts: this.poolCollisionPairs,
        dice: this.poolDice.map((d) => {
          const top = DieMath.topAnchorFor(d.anchors, d.physics.body.q);
          return {
            index: d.index,
            type: d.type,
            value: top.value,
            topY: top.topY,
            position: d.physics.body.p.toArray(),
            quaternion: d.physics.body.q.toArray(),
            velocity: d.physics.body.v.toArray(),
            angular: d.physics.body.w.toArray(),
            charge: d.physics.getInternals().charge,
            radius: d.R,
            hitRadius: d.hitR,
            pickRadius: Math.max(32, d.R * 1.16 * pxPerWorld),
            screen: this.dieScreen(d),
            active: d.physics.isActive(),
            settling: !!d.settleAnim,
            inCup: !!d.inCup,
            inBench: !!d.inBench,
            hits: d.hits
          };
        })
      };
    }

    // Tightest free packing for the pool hand: greedily place every die
    // tangent to the already placed cluster, always keeping it as compact as
    // possible. Returns center offsets for each pool die (~footprint radii).
    layoutCluster() {
      const items = this.poolDice.map((d, i) => ({ i, r: Math.max(0.12, d.hitR * 0.86) }));
      const order = items.slice().sort((a, b) => b.r - a.r || a.i - b.i);
      const placed = [];
      const gap = 0.012;
      for (const item of order) {
        if (!placed.length) {
          placed.push({ i: item.i, r: item.r, x: 0, z: 0 });
          continue;
        }
        let best = null;
        let bestScore = Infinity;
        for (const anchor of placed) {
          const ring = item.r + anchor.r + gap;
          const samples = 72;
          for (let s = 0; s < samples; s++) {
            const a = (s / samples) * TAU;
            const x = anchor.x + Math.cos(a) * ring;
            const z = anchor.z + Math.sin(a) * ring;
            let ok = true;
            for (const other of placed) {
              if (other === anchor) continue;
              const minD = item.r + other.r + gap;
              if (Math.hypot(x - other.x, z - other.z) < minD - 1e-4) { ok = false; break; }
            }
            if (!ok) continue;
            let mx = 0, mz = 0;
            for (const p of placed) { mx += p.x; mz += p.z; }
            mx = (mx + x) / (placed.length + 1);
            mz = (mz + z) / (placed.length + 1);
            let score = Math.hypot(x - mx, z - mz) + item.r;
            for (const p of placed) score = Math.max(score, Math.hypot(p.x - mx, p.z - mz) + p.r);
            if (score < bestScore) { bestScore = score; best = { x, z }; }
          }
        }
        if (!best) {
          let rad = 0.3;
          for (const p of placed) rad = Math.max(rad, Math.hypot(p.x, p.z) + p.r + item.r + gap);
          best = { x: rad, z: 0 };
        }
        placed.push({ i: item.i, r: item.r, x: best.x, z: best.z });
      }
      // Center the finished cluster on its bounding box (= the pointer anchor).
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of placed) {
        minX = Math.min(minX, p.x - p.r);
        maxX = Math.max(maxX, p.x + p.r);
        minZ = Math.min(minZ, p.z - p.r);
        maxZ = Math.max(maxZ, p.z + p.r);
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const out = new Array(this.poolDice.length);
      for (const p of placed) out[p.i] = { ox: p.x - cx, oz: p.z - cz };
      return out;
    }

    layout() {
      const stage = this.stage;
      if (!this.poolDice.length) return;
      const drag = stage.drag ? stage.drag.drag : null;
      this.poolDice.forEach((d) => {
        d.physics.setBounds(stage.bounds.x, stage.bounds.z);
        if (d.inCup || d.inBench) return;
        const limX = Math.max(0.2, stage.bounds.x - d.R * 0.72);
        const limZ = Math.max(0.2, stage.bounds.z - d.R * 0.72);
        if (drag && drag.active && drag.kind === 'pool' && drag.dieIndex === d.index) {
          drag.target.x = clamp(drag.target.x, -limX, limX);
          drag.target.z = clamp(drag.target.z, -limZ, limZ);
        } else if (!d.physics.isActive() && !d.settleAnim && !this.poolRollActive) {
          const nx = clamp(d.physics.body.p.x, -limX, limX);
          const nz = clamp(d.physics.body.p.z, -limZ, limZ);
          d.physics.body.p.x = nx;
          d.physics.body.p.z = nz;
          d.mesh.position.x = nx;
          d.mesh.position.z = nz;
        }
      });
    }

    update(dt, frameNow, elapsed) {
      const stage = this.stage;
      const dom = stage.dom;
      // Custom pool: run every die, animate settle snaps, wait for all to rest.
      for (const d of this.poolDice) {
        if (d.inCup || d.inBench) continue;
        if (d.settleAnim) {
          const a = d.settleAnim;
          const tt = clamp((frameNow - a.start) / a.duration, 0, 1);
          const e = easeOutCubic(tt);
          d.mesh.quaternion.slerpQuaternions(a.qFrom, a.qTo, e);
          d.mesh.position.lerpVectors(a.pFrom, a.pTo, e);
          if (tt >= 1) {
            d.mesh.quaternion.copy(a.qTo);
            d.mesh.position.copy(a.pTo);
            d.settleAnim = null;
          }
        } else {
          d.physics.update(dt);
          d.mesh.position.copy(d.physics.body.p);
          d.mesh.quaternion.copy(d.physics.body.q);
        }
      }

      if (stage.aimGroup.visible) {
        stage.aimMaterial.opacity += (0 - stage.aimMaterial.opacity) * Math.min(1, dt * 16);
        if (stage.aimMaterial.opacity < 0.012) stage.aimGroup.visible = false;
      }

      if (this.poolRollActive) {
        stage.ringMesh.visible = false;
        stage.groupRingMesh.visible = false;
        stage.groupRingMaterial.opacity = 0;
        if (!this.poolHardStop && frameNow - this.poolRollStart > stage.consts.POOL_ROLL_MAX * 1000) {
          // Graceful deadline: dice still tumbling after a long pile-up are
          // aligned to their current top anchor so a pool never drags on.
          this.poolHardStop = true;
          this.poolDice.forEach((d) => { if (d.physics.isActive()) d.physics.forceRest(); });
        }
        const allRest = this.poolDice.length > 0 && this.poolDice.every((d) => !d.physics.isActive() && !d.settleAnim);
        if (allRest) {
          this.poolRollActive = false;
          this.poolHardStop = false;
          this.poolHoverIndex = -1;
          const results = this.poolDice.map((d) => ({ type: d.type, value: this.topValue(d) }));
          this.stage.hooks.onPoolSettle(results);
        }
      } else {
        if (stage.groupRingMesh.visible) {
          stage.groupRingMaterial.opacity += (0 - stage.groupRingMaterial.opacity) * Math.min(1, dt * 12);
          if (stage.groupRingMaterial.opacity < 0.012) {
            stage.groupRingMesh.visible = false;
            stage.groupRingMaterial.opacity = 0;
          }
        }
        const hovered = this.poolHoverIndex >= 0 ? this.poolDice[this.poolHoverIndex] : null;
        if (hovered && stage.drag.hoveringDie) {
          stage.ringMesh.visible = true;
          stage.ringMesh.position.set(hovered.mesh.position.x, 0.022, hovered.mesh.position.z);
          const targetOp = reducedMotion ? 0.32 : 0.24 + 0.045 * Math.sin(elapsed * 5);
          stage.ringMaterial.opacity += (targetOp - stage.ringMaterial.opacity) * Math.min(1, dt * 12);
          const targetScale = hovered.R * (reducedMotion ? 1.02 : 1.035 + 0.012 * Math.sin(elapsed * 5));
          stage.ringMesh.scale.setScalar(targetScale);
        } else if (stage.ringMesh.visible) {
          stage.ringMaterial.opacity += (0 - stage.ringMaterial.opacity) * Math.min(1, dt * 12);
          if (stage.ringMaterial.opacity < 0.012) {
            stage.ringMesh.visible = false;
            stage.ringMaterial.opacity = 0;
          }
        }
      }
      void dom;
    }
  }

  Arcana.PoolSystem = PoolSystem;
})(window);
