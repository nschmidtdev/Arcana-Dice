/*
 * Arcana Dice Tray – 3D dice cup: opaque cup with visible interior particles,
 * manual drag shaking, automatic shake and pour animation, plus an outside
 * "Ablage" bench for held dice. The interior is a lightweight sphere-in-cone
 * simulation (CupInterior), not a full rigid-body simulation.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { TAU, clamp, easeOutCubic, randFloat, reducedMotion } = Rules;

  const CupInterior = Arcana.CupInterior;
  const CupBench = Arcana.CupBench;
  const CupPour = Arcana.CupPour;
  const SettlePop = Arcana.SettlePop;
  const CUP_HEIGHT = 1.04;
  const CUP_RADIUS_TOP = CupBench ? CupBench.CUP_RADIUS_TOP : 0.72;
  const CUP_RADIUS_BOTTOM = CupBench ? CupBench.CUP_RADIUS_BOTTOM : 0.54;
  const CUP_WALL = 0.045;
  const CUP_INNER_TOP = CUP_RADIUS_TOP - CUP_WALL;
  const CUP_INNER_BOTTOM = CUP_RADIUS_BOTTOM - CUP_WALL;
  const CUP_FLOOR_LOCAL_Y = -CUP_HEIGHT / 2 + 0.055;
  const CUP_INNER_HEIGHT = (CUP_HEIGHT / 2 - 0.02) - CUP_FLOOR_LOCAL_Y;
  const INTERIOR_DIE_SCALE = CupInterior.DIE_SCALE;
  const POUR_ANGLE = 1.18;

  class CupSystem {
    constructor(stage) {
      this.stage = stage;
      this.phase = 'idle'; // idle | drag | shake | pour | return
      this.pendingIndices = [];
      this.shakeStart = 0;
      this.shakeDuration = 680;
      this.pourStartAt = 0;
      this.pourDuration = 500;
      this.returnStartAt = 0;
      this.returnDuration = 420;
      this.poured = false;
      this.cupBaseY = CUP_HEIGHT / 2;

      this.dragActive = false;
      this.dragMoved = false;
      this.dragTarget = new THREE.Vector3(-1.5, 0, -1.5);
      this.dragVelX = 0;
      this.dragVelZ = 0;
      this.lastDragMoveAt = 0;
      this.lastDragDirX = 0;
      this.lastDragDirZ = 1;
      this.dragPeakSpeed = 0;
      this.pourPower = 0;
      this.pourProfile = null;
      this.lastPourInfo = null;

      this.basePos = new THREE.Vector3(-1.3, 0, -1.3);
      this.pourFrom = new THREE.Vector3(-1.3, this.cupBaseY + 0.16, -1.3);
      this.pourPos = new THREE.Vector3(-1.0, this.cupBaseY + 0.22, -1.0);
      this.pourDir = new THREE.Vector3(1, 0, 1).normalize();
      this.dir = new THREE.Vector3(1, 0, 1).normalize();
      this._basePosePos = new THREE.Vector3();
      this._pourAxis = new THREE.Vector3(1, 0, 0);
      this._pourQuat = new THREE.Quaternion();
      this._pourStartQuat = new THREE.Quaternion();
      this._identityQ = new THREE.Quaternion();
      this._euler = new THREE.Euler();
      this._tmpV = new THREE.Vector3();
      this._tmpV2 = new THREE.Vector3();
      this._spinQ = new THREE.Quaternion();
      this._wobbleQ = new THREE.Quaternion();
      this._lastRattleAt = 0;

      this.benchTransitions = new Map();
      this._benchLayout = null;
      this.settlePop = SettlePop ? new SettlePop({ reducedMotion }) : null;

      if (!CupInterior) throw new Error('CupInterior ist nicht geladen.');
      if (!CupBench) throw new Error('CupBench ist nicht geladen.');
      if (!CupPour) throw new Error('CupPour ist nicht geladen.');
      this.interior = new CupInterior({
        topR: CUP_INNER_TOP,
        bottomR: CUP_INNER_BOTTOM,
        height: CUP_INNER_HEIGHT,
        gravity: 9.5,
        airDamping: 0.35,
        wallRestitution: 0.48,
        floorRestitution: 0.38,
        maxSpeed: 6.0
      });

      this.initMeshes();
      this.initBench();
      this.layout();
      this.resetPose();
    }

    initMeshes() {
      const scene = this.stage.scene;

      this.group = new THREE.Group();
      this.group.name = 'arcana-cup';
      scene.add(this.group);

      // Opaque exterior: dice are only visible through the open top.
      this.bodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x4a1929,
        roughness: 0.42,
        metalness: 0.22,
        clearcoat: 0.4,
        clearcoatRoughness: 0.3,
        envMapIntensity: 1.0,
        transparent: false,
        opacity: 1,
        depthWrite: true,
        side: THREE.FrontSide
      });
      this.innerMat = new THREE.MeshStandardMaterial({
        color: 0x2b0d16,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.BackSide
      });
      this.bottomMat = new THREE.MeshStandardMaterial({
        color: 0x24101a,
        roughness: 0.68,
        metalness: 0.16
      });
      this.trimMat = new THREE.MeshStandardMaterial({
        color: 0xe3b06a,
        roughness: 0.28,
        metalness: 0.84,
        emissive: 0x3c220b,
        emissiveIntensity: 0.3,
        envMapIntensity: 1.0
      });
      this.handleMat = new THREE.MeshStandardMaterial({
        color: 0x3b1624,
        roughness: 0.5,
        metalness: 0.18
      });

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(CUP_RADIUS_TOP, CUP_RADIUS_BOTTOM, CUP_HEIGHT, 48, 1, true),
        this.bodyMat
      );
      body.castShadow = true;
      body.receiveShadow = true;
      this.group.add(body);
      this.body = body;

      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(
          CUP_RADIUS_TOP - 0.016,
          CUP_RADIUS_BOTTOM - 0.016,
          CUP_HEIGHT - 0.02,
          48,
          1,
          true
        ),
        this.innerMat
      );
      liner.position.y = -0.004;
      this.group.add(liner);

      const bottom = new THREE.Mesh(
        new THREE.CylinderGeometry(CUP_RADIUS_BOTTOM, CUP_RADIUS_BOTTOM, 0.05, 44),
        this.bottomMat
      );
      bottom.position.y = -CUP_HEIGHT / 2 + 0.025;
      bottom.receiveShadow = true;
      this.group.add(bottom);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(CUP_RADIUS_TOP, 0.042, 12, 56),
        this.trimMat
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = CUP_HEIGHT / 2;
      this.group.add(rim);

      const band = new THREE.Mesh(
        new THREE.TorusGeometry(CUP_RADIUS_BOTTOM + 0.016, 0.026, 10, 48),
        this.trimMat
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = -CUP_HEIGHT / 2 + 0.13;
      this.group.add(band);

      const foot = new THREE.Mesh(
        new THREE.TorusGeometry(CUP_RADIUS_BOTTOM - 0.01, 0.018, 8, 44),
        this.handleMat
      );
      foot.rotation.x = Math.PI / 2;
      foot.position.y = -CUP_HEIGHT / 2 + 0.028;
      this.group.add(foot);

      const emblem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.105, 0),
        this.trimMat
      );
      emblem.position.set(0, -0.06, 0.632);
      emblem.scale.set(1, 1.18, 0.28);
      this.group.add(emblem);

      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.175, 0.044, 10, 32),
        this.handleMat
      );
      handle.position.set(-(CUP_RADIUS_TOP + 0.085), 0.015, 0);
      handle.castShadow = true;
      this.group.add(handle);

      const handleGrip = new THREE.Mesh(
        new THREE.TorusGeometry(0.175, 0.014, 8, 32),
        this.trimMat
      );
      handleGrip.position.copy(handle.position);
      handleGrip.position.x += 0.006;
      handleGrip.scale.setScalar(1.08);
      this.group.add(handleGrip);

      this.hitMeshes = [body, rim, handle];
      // No mat rings anymore; held dice live on the outside bench.
      this.syncHeldRings = () => {};
    }

    initBench() {
      const scene = this.stage.scene;
      this.benchGroup = new THREE.Group();
      this.benchGroup.name = 'arcana-cup-bench';
      scene.add(this.benchGroup);
      this.benchMat = new THREE.MeshStandardMaterial({
        color: 0x2a111a,
        roughness: 0.74,
        metalness: 0.16
      });
      this.benchPad = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.benchMat);
      this.benchPad.receiveShadow = true;
      this.benchGroup.add(this.benchPad);
      this.benchTrim = [];
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.trimMat);
        bar.receiveShadow = true;
        this.benchGroup.add(bar);
        this.benchTrim.push(bar);
      }
      // 5x2 slot tiles for the narrow-portrait mobile dock layout.
      this.benchSlotMat = new THREE.MeshStandardMaterial({
        color: 0x3a1420,
        roughness: 0.68,
        metalness: 0.18
      });
      this.benchSlotEdgeMat = new THREE.LineBasicMaterial({
        color: 0x9b7442,
        transparent: true,
        opacity: 0.58
      });
      const slotGeo = new THREE.BoxGeometry(1, 1, 1);
      const slotEdgeGeo = new THREE.EdgesGeometry(slotGeo);
      this.benchSlots = [];
      for (let i = 0; i < CupBench.MAX_SLOTS; i++) {
        const slot = new THREE.Group();
        const tile = new THREE.Mesh(slotGeo, this.benchSlotMat);
        tile.receiveShadow = true;
        slot.add(tile);
        slot.add(new THREE.LineSegments(slotEdgeGeo, this.benchSlotEdgeMat));
        slot.visible = false;
        this.benchGroup.add(slot);
        this.benchSlots.push(slot);
      }
    }

    _isDockAbove() {
      if (this.stage && typeof this.stage.isDockAboveMode === 'function') {
        return !!this.stage.isDockAboveMode();
      }
      return !!(this.stage && typeof this.stage.isMobileDockMode === 'function' && this.stage.isMobileDockMode());
    }

    _dockScale() {
      if (this.stage && typeof this.stage.getDockScale === 'function') {
        return this.stage.getDockScale();
      }
      return this._isDockAbove() ? CupBench.BENCH_SCALE_FULL : CupBench.BENCH_SCALE_EMBED;
    }

    _benchPoolInfo() {
      const pool = this.stage && this.stage.pool;
      const types = pool && Array.isArray(pool.poolDice)
        ? pool.poolDice.map((d) => d && d.type).filter(Boolean)
        : [];
      return { count: types.length, types };
    }

    _benchSpecOptions() {
      const info = this._benchPoolInfo();
      return { count: info.count, types: info.types };
    }

    _benchLayoutFor(count, options) {
      // The bench is always sized for the complete cup pool (slot count =
      // pool dice count, cell size = largest die type in the pool). Held dice
      // occupy the first slots; unused slots remain empty for this throw.
      const info = this._benchPoolInfo();
      const n = info.count || Math.max(0, Math.floor(Number(count) || 0));
      const opts = Object.assign({ types: info.types, count: n }, options && typeof options === 'object' ? options : {});
      opts.count = n;
      if (!opts.types || !opts.types.length) opts.types = info.types;
      if (this._isDockAbove()) {
        if (opts.scale == null) opts.scale = this._dockScale();
        return CupBench.mobileLayout(this.stage.bounds, n, opts);
      }
      return CupBench.layout(this.stage.bounds, n, opts);
    }

    _updateBenchVisual() {
      if (!this.benchGroup) return;
      const bounds = this.stage.bounds;
      const layout = this._benchLayoutFor(0);
      const left = layout.left;
      const right = layout.right;
      const width = right - left;
      const padZMin = layout.zMin;
      const padZMax = layout.zMax;
      const depth = Math.max(0.2, padZMax - padZMin);
      const cz = (padZMin + padZMax) / 2;
      const topY = CupBench.SURFACE_Y;
      const cx = (left + right) / 2;
      this.benchPad.position.set(cx, topY - 0.03, cz);
      this.benchPad.scale.set(width, 0.06, depth);
      const t = 0.022;
      const bars = [
        { x: left + t / 2, z: cz, sx: t, sz: depth + t },
        { x: right - t / 2, z: cz, sx: t, sz: depth + t },
        { x: cx, z: padZMin + t / 2, sx: width, sz: t },
        { x: cx, z: padZMax - t / 2, sx: width, sz: t }
      ];
      bars.forEach((b, i) => {
        const bar = this.benchTrim[i];
        bar.position.set(b.x, topY + 0.004, b.z);
        bar.scale.set(b.sx, 0.018, b.sz);
      });
      if (this.benchSlots) {
        const tileSize = Math.max(0.18, layout.cellSize - 0.08);
        for (let i = 0; i < this.benchSlots.length; i++) {
          const slot = this.benchSlots[i];
          const pos = layout.positions[i];
          if (!pos) {
            slot.visible = false;
            continue;
          }
          slot.visible = true;
          slot.position.set(pos.x, topY + 0.004, pos.z);
          slot.scale.set(tileSize, 0.008, tileSize);
        }
      }
      this.benchGroup.visible = this.stage.uiMode === 'cup';
    }

    layout() {
      const bounds = this.stage.bounds;
      if (this._isDockAbove()) {
        // Dock-above layout (all non-embed viewports): cup parks above-left.
        const dock = CupBench.mobileDock(bounds, this._dockScale(), this._benchSpecOptions());
        this.basePos.set(dock.cup.x, 0, dock.cup.z);
      } else {
        // Embed: parked idle position left of the tray.
        this.basePos.set(CupBench.cupCenterX(bounds), 0, CupBench.cupCenterZ(bounds));
      }
      this.dir.set(-this.basePos.x, 0, -this.basePos.z);
      if (this.dir.lengthSq() < 1e-6) this.dir.set(1, 0, 1);
      this.dir.normalize();
      this._basePosePos.set(this.basePos.x, this.cupBaseY, this.basePos.z);
      this._updateBenchVisual();
      this._relayoutBenchDice();
      if (this.phase === 'idle') this.resetPose();
    }

    _relayoutBenchDice() {
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice || !pool.poolDice.length) return;
      const held = [];
      pool.poolDice.forEach((d, i) => { if (d.cupHeld) held.push(i); });
      const layout = this._benchLayoutFor(held.length);
      this._benchLayout = layout;
      held.forEach((idx, k) => {
        const d = pool.poolDice[idx];
        if (!d || !d.inBench) return;
        const target = this._benchTargetFor(d, layout.positions[k], layout);
        if (!target) return;
        const tr = this.benchTransitions.get(idx);
        if (tr && (tr.kind === 'toBench' || tr.kind === 'slide')) {
          tr.toPos.copy(target.pos);
          tr.toQuat.copy(target.quat);
          tr.toScale = target.scale;
        } else if (!tr) {
          d.mesh.position.copy(target.pos);
          d.mesh.quaternion.copy(target.quat);
          d.mesh.scale.setScalar(target.scale);
          if (d.physics) {
            d.physics.body.p.copy(target.pos);
            d.physics.body.q.copy(target.quat);
          }
        }
      });
    }

    setVisible(visible) {
      this.group.visible = !!visible;
      if (this.benchGroup) this.benchGroup.visible = !!visible;
      if (!visible) {
        this.cancel();
      } else {
        this.syncHeldRings();
      }
    }

    cancel() {
      this.phase = 'idle';
      this.pendingIndices = [];
      this.dragActive = false;
      this.poured = false;
      this.benchTransitions.clear();
      if (this.interior) this.interior.clear();
      if (this.settlePop) this.settlePop.cancel();
      const pool = this.stage.pool;
      if (pool && pool.poolDice) {
        pool.poolDice.forEach((d) => {
          d.inCup = false;
          d.inBench = false;
          d.settleAnim = null;
          d.mesh.visible = true;
          d.mesh.scale.setScalar(d.baseScale || 1);
        });
      }
      this._updateBenchVisual();
      this.resetPose();
    }

    _clearSettlePop() {
      if (this.settlePop) this.settlePop.cancel();
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      pool.poolDice.forEach((d) => {
        if (!d || d.inCup || d.inBench) return;
        d.mesh.scale.setScalar(d.baseScale || 1);
      });
    }

    // Purely visual one-shot scale bump after the thrown tray dice have
    // settled. Physics, body transforms and bench dice stay untouched.
    triggerSettlePop(now) {
      if (!this.settlePop) return false;
      if (this.phase === 'shake' || this.phase === 'pour' || this.phase === 'drag') return false;
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return false;
      const ids = [];
      pool.poolDice.forEach((d) => {
        if (d && !d.inCup && !d.inBench && !d.cupHeld) ids.push(d.index);
      });
      if (!ids.length) return false;
      const t = Number.isFinite(Number(now)) ? Number(now) : performance.now();
      return this.settlePop.trigger(ids, t);
    }

    _applySettlePop(frameNow) {
      if (!this.settlePop) return;
      const wasActive = this.settlePop.active;
      if (wasActive) this.settlePop.update(frameNow);
      if (!wasActive && !this.settlePop.active) return;
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      pool.poolDice.forEach((d) => {
        if (!d || d.inCup || d.inBench) return;
        const factor = this.settlePop.scaleFor(d.index, frameNow);
        d.mesh.scale.setScalar((d.baseScale || 1) * factor);
      });
    }

    resetPose() {
      this.phase = 'idle';
      this.group.position.copy(this._basePosePos);
      this.group.quaternion.copy(this._identityQ);
      this.group.visible = this.stage.uiMode === 'cup';
      if (this.benchGroup) this.benchGroup.visible = this.stage.uiMode === 'cup';
    }

    isAnimating() {
      return this.phase === 'shake' || this.phase === 'pour';
    }

    isDraggingCup() {
      return this.phase === 'drag';
    }

    hitTest(raycaster, clientX, clientY, camera, canvas) {
      if (!this.group.visible) return false;
      this.group.updateMatrixWorld(true);
      if (raycaster.intersectObjects(this.hitMeshes, false).length > 0) return true;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const center = this._tmpV.set(0, 0, 0).applyMatrix4(this.group.matrixWorld).project(camera);
      const sx = rect.left + (center.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-center.y * 0.5 + 0.5) * rect.height;
      const pxPerWorld = rect.width / (camera.right - camera.left);
      const hitR = Math.max(34, CUP_RADIUS_TOP * 1.1 * pxPerWorld);
      return Math.hypot(clientX - sx, clientY - sy) <= hitR;
    }

    _benchTargetFor(d, slot, layout) {
      if (!slot) return null;
      const benchHitR = d.assetHitR || d.hitR || d.R * 0.8;
      const scale = CupBench.scaleFor(benchHitR, layout);
      const base = d.baseScale || 1;
      const restH = Number.isFinite(d.benchRestHeight)
        ? d.benchRestHeight
        : (d.assetInradius || Math.max(d.inradius / base, d.R / base * 0.5));
      const y = CupBench.SURFACE_Y + restH * scale;
      const quat = d.benchQuat ? d.benchQuat.clone() : d.mesh.quaternion.clone();
      return {
        pos: new THREE.Vector3(
          slot.x,
          y + (layout && layout.mobile ? 0.008 : 0),
          slot.z
        ),
        quat,
        scale
      };
    }

    _cupReturnTarget(d, idx) {
      const pool = this.stage.pool;
      const n = pool && pool.poolDice ? pool.poolDice.length : 1;
      const def = this.spawnInteriorDef(idx, d, idx, Math.max(1, n));
      if (!d.cupSpinQ) d.cupSpinQ = new THREE.Quaternion();
      d.cupSpinQ.setFromEuler(new THREE.Euler(
        (randFloat() - 0.5) * 1.4,
        randFloat() * TAU,
        (randFloat() - 0.5) * 1.4
      ));
      const localWorld = new THREE.Vector3(def.x, CUP_FLOOR_LOCAL_Y + def.y, def.z)
        .add(this._basePosePos);
      return {
        pos: localWorld,
        quat: d.cupSpinQ.clone(),
        scale: INTERIOR_DIE_SCALE,
        localDef: def
      };
    }

    _makeTransition(kind, d, now, target, localDef) {
      const duration = reducedMotion
        ? 130
        : kind === 'toBench' ? 300 : kind === 'slide' ? 220 : 340;
      return {
        kind,
        start: now,
        duration,
        fromPos: d.mesh.position.clone(),
        fromQuat: d.mesh.quaternion.clone(),
        fromScale: d.mesh.scale.x || 1,
        toPos: target.pos.clone(),
        toQuat: target.quat.clone(),
        toScale: target.scale,
        localDef: localDef || null
      };
    }

    setHeldFlags(held, options) {
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      const opts = options && typeof options === 'object' ? options : {};
      if (opts.instant) {
        this.benchTransitions.clear();
        pool.poolDice.forEach((d, i) => {
          d.cupHeld = !!(held && held[i]);
        });
        return;
      }
      const now = performance.now();
      const heldIndices = [];
      pool.poolDice.forEach((d, i) => {
        d.cupHeld = !!(held && held[i]);
        if (d.cupHeld) heldIndices.push(i);
      });
      const bounds = this.stage.bounds;
      const layout = this._benchLayoutFor(heldIndices.length);
      this._benchLayout = layout;
      const slotByIndex = new Map();
      heldIndices.forEach((idx, k) => { slotByIndex.set(idx, layout.positions[k]); });

      pool.poolDice.forEach((d, i) => {
        const shouldHold = d.cupHeld;
        const existing = this.benchTransitions.get(i);
        if (shouldHold) {
          const slot = slotByIndex.get(i);
          const wasInCup = d.inCup;
          if (wasInCup) {
            this.interior.remove(i);
            d.inCup = false;
          }
          if (!d.inBench) {
            const base = d.baseScale || 1;
            d.benchRestHeight = wasInCup
              ? (d.assetInradius || d.inradius / base)
              : Math.max(d.assetInradius || 0.001, d.mesh.position.y / base);
            d.benchQuat = d.mesh.quaternion.clone();
            d.inBench = true;
            d.settleAnim = null;
            if (d.physics && d.physics.isActive()) {
              d.physics.holdAt(d.physics.body.p, d.physics.body.q);
            }
            const target = this._benchTargetFor(d, slot, layout);
            if (target) this.benchTransitions.set(i, this._makeTransition('toBench', d, now, target));
          } else {
            const target = this._benchTargetFor(d, slot, layout);
            if (!target) return;
            if (existing && existing.kind === 'fromBench') {
              this.benchTransitions.set(i, this._makeTransition('toBench', d, now, target));
            } else if (existing && (existing.kind === 'toBench' || existing.kind === 'slide')) {
              existing.toPos.copy(target.pos);
              existing.toQuat.copy(target.quat);
              existing.toScale = target.scale;
            } else if (d.mesh.position.distanceToSquared(target.pos) > 1e-4) {
              this.benchTransitions.set(i, this._makeTransition('slide', d, now, target));
            } else {
              d.mesh.position.copy(target.pos);
              d.mesh.quaternion.copy(target.quat);
              d.mesh.scale.setScalar(target.scale);
            }
          }
        } else if (d.inBench) {
          if (existing && existing.kind === 'fromBench') return;
          const target = this._cupReturnTarget(d, i);
          d.mesh.visible = true;
          this.benchTransitions.set(i, this._makeTransition('fromBench', d, now, target, target.localDef));
        }
      });
    }

    _updateBenchTransitions(frameNow) {
      if (!this.benchTransitions.size) return;
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      for (const [idx, tr] of Array.from(this.benchTransitions.entries())) {
        const d = pool.poolDice[idx];
        if (!d) {
          this.benchTransitions.delete(idx);
          continue;
        }
        const t = clamp((frameNow - tr.start) / Math.max(1, tr.duration), 0, 1);
        const e = easeOutCubic(t);
        d.mesh.position.lerpVectors(tr.fromPos, tr.toPos, e);
        d.mesh.quaternion.copy(tr.fromQuat).slerp(tr.toQuat, e);
        d.mesh.scale.setScalar(tr.fromScale + (tr.toScale - tr.fromScale) * e);
        d.mesh.visible = true;
        if (d.physics) {
          d.physics.body.p.copy(d.mesh.position);
          d.physics.body.q.copy(d.mesh.quaternion);
        }
        if (t >= 1) {
          d.mesh.position.copy(tr.toPos);
          d.mesh.quaternion.copy(tr.toQuat);
          d.mesh.scale.setScalar(tr.toScale);
          this.benchTransitions.delete(idx);
          if (tr.kind === 'fromBench') {
            d.inBench = false;
            d.inCup = true;
            d.settleAnim = null;
            if (d.physics && d.physics.isActive()) {
              d.physics.holdAt(d.physics.body.p, d.physics.body.q);
            }
            if (tr.localDef) {
              this.interior.remove(idx);
              this.interior.add(tr.localDef);
            }
          } else {
            d.inBench = true;
            d.inCup = false;
          }
        }
      }
    }

    interiorRadiusForDie(d) {
      return CupInterior.dieCollisionRadius(d.assetRadius || d.R);
    }

    spawnInteriorDef(idx, d, k, count) {
      const r = this.interiorRadiusForDie(d);
      const total = Math.max(1, count);
      const t = total > 1 ? k / (total - 1) : 0.4;
      const usable = Math.max(0, this.interior.height - 2 * r);
      const y = r + usable * (0.08 + 0.55 * t);
      const maxR = Math.max(0.02, this.interior.radiusAt(y) - r);
      const ring = maxR * (0.42 + 0.34 * (((k * 3) % 5) / 4));
      const a = k * 2.399963 + 0.65;
      return {
        id: idx,
        r,
        x: Math.cos(a) * ring,
        y,
        z: Math.sin(a) * ring,
        vx: 0,
        vy: 0,
        vz: 0
      };
    }

    _prepareInterior(indices, keepExisting) {
      const pool = this.stage.pool;
      const prev = {};
      if (keepExisting) {
        this.interior.getParticles().forEach((p) => { prev[p.id] = p; });
      }
      const defs = [];
      indices.forEach((idx, k) => {
        const d = pool.poolDice[idx];
        if (!d) return;
        this.benchTransitions.delete(idx);
        d.inBench = false;
        const r = this.interiorRadiusForDie(d);
        const old = keepExisting ? prev[idx] : null;
        if (old) {
          defs.push({
            id: idx,
            r,
            x: old.x,
            y: old.y,
            z: old.z,
            vx: old.vx,
            vy: old.vy,
            vz: old.vz
          });
        } else {
          defs.push(this.spawnInteriorDef(idx, d, k, indices.length));
        }
      });
      this.interior.reset(defs);
      pool.poolDice.forEach((d, i) => {
        const inside = indices.indexOf(i) !== -1;
        if (inside) {
          d.inCup = true;
          d.inBench = false;
          d.settleAnim = null;
          if (d.physics && d.physics.isActive()) d.physics.holdAt(d.physics.body.p, d.physics.body.q);
          d.mesh.visible = true;
          d.mesh.scale.setScalar(INTERIOR_DIE_SCALE);
          if (!d.cupSpinQ) d.cupSpinQ = new THREE.Quaternion();
        } else if (d.inCup) {
          d.inCup = false;
          d.mesh.scale.setScalar(d.baseScale || 1);
          d.mesh.visible = true;
        }
      });
      this._syncInteriorMeshes(0);
    }

    _syncInteriorMeshes(dt) {
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      const group = this.group;
      const particles = this.interior.particles;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const d = pool.poolDice[p.id];
        if (!d || !d.inCup) continue;
        this._tmpV.set(p.x, CUP_FLOOR_LOCAL_Y + p.y, p.z)
          .applyQuaternion(group.quaternion)
          .add(group.position);
        d.mesh.position.copy(this._tmpV);
        if (!d.cupSpinQ) d.cupSpinQ = new THREE.Quaternion();
        const speed = Math.hypot(p.vx, p.vy, p.vz);
        if (dt > 0 && speed > 0.015) {
          this._tmpV2.set(p.vz, p.vx * 0.35 + p.vy * 0.25 + 0.4, -p.vx);
          if (this._tmpV2.lengthSq() < 1e-6) this._tmpV2.set(1, 0.4, 0.2);
          this._tmpV2.normalize();
          const angle = Math.min(0.6, speed * dt * 4.6);
          this._spinQ.setFromAxisAngle(this._tmpV2, angle);
          d.cupSpinQ.premultiply(this._spinQ).normalize();
        }
        d.mesh.quaternion.copy(group.quaternion).multiply(d.cupSpinQ).normalize();
        d.physics.body.p.copy(d.mesh.position);
        d.physics.body.q.copy(d.mesh.quaternion);
      }
    }

    _handleRattle() {
      const impact = this.interior.consumeImpact();
      if (impact <= 0.75) return;
      const hook = this.stage.hooks && this.stage.hooks.onCupRattle;
      if (typeof hook !== 'function') return;
      const now = performance.now();
      if (now - this._lastRattleAt < 75) return;
      this._lastRattleAt = now;
      hook(clamp(impact / 3.2, 0.05, 1));
    }

    placeAllInCup() {
      const pool = this.stage.pool;
      this.phase = 'idle';
      this.dragActive = false;
      this.poured = false;
      this.benchTransitions.clear();
      this._clearSettlePop();
      if (!pool || !pool.poolDice) {
        this.resetPose();
        return;
      }
      this.resetPose();
      const indices = [];
      const defs = [];
      const n = pool.poolDice.length;
      pool.poolDice.forEach((d, i) => {
        indices.push(i);
        d.inCup = true;
        d.inBench = false;
        d.settleAnim = null;
        d.mesh.visible = true;
        d.mesh.scale.setScalar(INTERIOR_DIE_SCALE);
        if (!d.cupSpinQ) d.cupSpinQ = new THREE.Quaternion();
        d.cupSpinQ.setFromEuler(new THREE.Euler(
          (randFloat() - 0.5) * 1.4,
          randFloat() * TAU,
          (randFloat() - 0.5) * 1.4
        ));
        if (d.physics && d.physics.isActive()) d.physics.holdAt(d.physics.body.p, d.physics.body.q);
        defs.push(this.spawnInteriorDef(i, d, i, n));
      });
      this.interior.reset(defs);
      this._syncInteriorMeshes(0);
    }

    placeOnMat() {
      this.phase = 'idle';
      this.dragActive = false;
      this.poured = false;
      this.benchTransitions.clear();
      this._clearSettlePop();
      this.interior.clear();
      const pool = this.stage.pool;
      if (pool && pool.poolDice) {
        const heldIndices = [];
        pool.poolDice.forEach((d, i) => {
          d.inCup = false;
          d.inBench = false;
          d.settleAnim = null;
          d.mesh.visible = true;
          if (d.cupHeld) heldIndices.push(i);
        });
        const layout = this._benchLayoutFor(heldIndices.length);
        this._benchLayout = layout;
        const slotByIndex = new Map();
        heldIndices.forEach((idx, k) => { slotByIndex.set(idx, layout.positions[k]); });
        pool.poolDice.forEach((d, i) => {
          if (d.cupHeld) {
            const slot = slotByIndex.get(i);
            if (!Number.isFinite(d.benchRestHeight)) {
              const base = d.baseScale || 1;
              d.benchRestHeight = Math.max(d.assetInradius || 0.001, d.mesh.position.y / base);
            }
            if (!d.benchQuat) d.benchQuat = d.mesh.quaternion.clone();
            const target = this._benchTargetFor(d, slot, layout);
            if (target) {
              d.inBench = true;
              d.mesh.position.copy(target.pos);
              d.mesh.quaternion.copy(target.quat);
              d.mesh.scale.setScalar(target.scale);
              if (d.physics) {
                d.physics.body.p.copy(target.pos);
                d.physics.body.q.copy(target.quat);
              }
            }
          } else {
            d.mesh.scale.setScalar(d.baseScale || 1);
            d.mesh.position.copy(d.physics.body.p);
            d.mesh.quaternion.copy(d.physics.body.q);
          }
        });
      }
      this.resetPose();
    }

    startShake(indices) {
      const stage = this.stage;
      if (stage.uiMode !== 'cup') return false;
      if (this.phase === 'shake' || this.phase === 'pour' || this.phase === 'drag') return false;
      const pool = stage.pool;
      if (!pool || !Array.isArray(indices)) return false;
      const now = performance.now();
      if (this.phase === 'return') {
        this.phase = 'idle';
        this.resetPose();
      }
      this.layout();
      this._clearSettlePop();
      const pending = indices.filter((i) => !!pool.poolDice[i]);
      this._prepareInterior(pending, true);
      pool.poolDice.forEach((d, i) => {
        if (pending.indexOf(i) === -1 && d.inCup) {
          d.inCup = false;
          d.mesh.scale.setScalar(d.baseScale || 1);
          d.mesh.visible = true;
        }
      });
      pool.poolRollActive = false;
      pool.poolHardStop = false;
      pool.poolHoverIndex = -1;
      stage.drag.hoveringDie = false;
      stage.dom.canvas.style.cursor = 'default';
      this.pendingIndices = pending;
      this.dragActive = false;
      this.poured = false;
      this.phase = 'shake';
      this.shakeStart = now;
      this.shakeDuration = reducedMotion ? 280 : 680;
      this.pourDuration = reducedMotion ? 220 : 500;
      this.returnDuration = reducedMotion ? 180 : 420;
      return true;
    }

    startManualShake(indices) {
      const stage = this.stage;
      if (stage.uiMode !== 'cup') return false;
      if (this.phase === 'shake' || this.phase === 'pour' || this.phase === 'drag') return false;
      const pool = stage.pool;
      if (!pool || !Array.isArray(indices)) return false;
      const now = performance.now();
      if (this.phase !== 'return') {
        this.phase = 'idle';
        this.resetPose();
        this.layout();
      } else {
        this.phase = 'idle';
      }
      this._clearSettlePop();
      const pending = indices.filter((i) => !!pool.poolDice[i]);
      this._prepareInterior(pending, true);
      pool.poolDice.forEach((d, i) => {
        if (pending.indexOf(i) === -1 && d.inCup) {
          d.inCup = false;
          d.mesh.scale.setScalar(d.baseScale || 1);
          d.mesh.visible = true;
        }
      });
      pool.poolRollActive = false;
      pool.poolHardStop = false;
      pool.poolHoverIndex = -1;
      stage.drag.hoveringDie = false;
      stage.dom.canvas.style.cursor = 'grabbing';
      this.pendingIndices = pending;
      this.phase = 'drag';
      this.dragActive = true;
      this.dragMoved = false;
      this.dragVelX = 0;
      this.dragVelZ = 0;
      this.dragPeakSpeed = 0;
      const initialDir = CupPour.directionFromDrag(
        -this.group.position.x,
        -this.group.position.z,
        this.dir.x,
        this.dir.z
      );
      this.lastDragDirX = initialDir.x;
      this.lastDragDirZ = initialDir.z;
      this.dragTarget.set(this.group.position.x, 0, this.group.position.z);
      this.lastDragMoveAt = now;
      this.poured = false;
      this.pourDuration = reducedMotion ? 220 : 500;
      this.returnDuration = reducedMotion ? 180 : 420;
      return true;
    }

    setDragTarget(x, z) {
      if (this.phase !== 'drag') return;
      const bounds = this.stage.bounds;
      const margin = CUP_RADIUS_TOP * 0.86;
      let minX;
      let maxX;
      let minZ;
      let maxZ;
      if (this._isDockAbove()) {
        const dock = CupBench.mobileDock(bounds, this._dockScale(), this._benchSpecOptions());
        minX = dock.cup.x - 0.20;
        maxX = bounds.x - margin;
        minZ = dock.cup.z - 0.15;
        maxZ = bounds.z - margin;
      } else {
        minX = CupBench.cupCenterX(bounds) - CupBench.CUP_SLACK;
        maxX = bounds.x - margin;
        minZ = -(bounds.z - margin);
        maxZ = bounds.z - margin;
      }
      const nx = clamp(x, minX, maxX);
      const nz = clamp(z, minZ, maxZ);
      if (Math.hypot(nx - this.dragTarget.x, nz - this.dragTarget.z) > 0.002) {
        this.dragMoved = true;
        this.lastDragMoveAt = performance.now();
      }
      this.dragTarget.set(nx, 0, nz);
    }

    _startPour(now, fromPos, dirX, dirZ, power, automatic) {
      this.phase = 'pour';
      this.pourStartAt = now;
      this.poured = false;
      this.dragActive = false;
      this.pourFrom.copy(fromPos);
      let dx = dirX;
      let dz = dirZ;
      let dl = Math.hypot(dx, dz);
      if (dl < 1e-4) {
        dx = -fromPos.x;
        dz = -fromPos.z;
        dl = Math.hypot(dx, dz);
      }
      const dir = CupPour.normalizeDir(dx, dz, 0, 1);
      this.pourDir.set(dir.x, 0, dir.z);
      this.pourPower = clamp(Number(power) || CupPour.AUTO_POWER, 0, CupPour.MAX_POWER);
      this.pourProfile = CupPour.throwProfile(this.pourPower, !!automatic);
      this._pourAxis.set(this.pourDir.z, 0, -this.pourDir.x);
      if (this._pourAxis.lengthSq() < 1e-6) this._pourAxis.set(1, 0, 0);
      this._pourAxis.normalize();
      this._pourQuat.setFromAxisAngle(this._pourAxis, POUR_ANGLE);
      this._pourStartQuat.copy(this.group.quaternion);
      const bounds = this.stage.bounds;
      const pad = 0.56;
      const px = clamp(fromPos.x, -(bounds.x + 1.8), bounds.x - pad);
      const pz = clamp(fromPos.z, -(bounds.z - pad), bounds.z - pad);
      this.pourPos.set(px, this.cupBaseY + 0.22, pz);
    }

    beginPourAfterShake(now) {
      const from = this._tmpV.set(this.basePos.x, this.cupBaseY + 0.16, this.basePos.z).clone();
      this._startPour(now, from, this.dir.x, this.dir.z, CupPour.AUTO_POWER, true);
    }

    releaseManualShake() {
      if (this.phase !== 'drag') return false;
      const now = performance.now();
      this.dragActive = false;
      const from = this.group.position.clone();
      const dir = CupPour.directionFromDrag(
        this.lastDragDirX,
        this.lastDragDirZ,
        -from.x,
        -from.z
      );
      const power = CupPour.manualPower(this.dragPeakSpeed);
      this._startPour(now, from, dir.x, dir.z, power, false);
      return true;
    }

    launchFromCup(now) {
      const stage = this.stage;
      const pool = stage.pool;
      const bounds = stage.bounds;
      const openingLocal = this._tmpV.set(0, CUP_HEIGHT / 2, 0).applyQuaternion(this.group.quaternion);
      const opening = new THREE.Vector3(
        this.group.position.x + openingLocal.x,
        this.group.position.y + openingLocal.y,
        this.group.position.z + openingLocal.z
      );
      const profile = this.pourProfile || CupPour.throwProfile(this.pourPower || CupPour.AUTO_POWER, false);
      const baseAngle = Math.atan2(this.pourDir.z, this.pourDir.x);
      const MAX_SPIN = stage.consts.MAX_SPIN;
      this.lastPourInfo = {
        dirX: this.pourDir.x,
        dirZ: this.pourDir.z,
        power: profile.power,
        speed: profile.speed,
        vy: profile.vy,
        charge: profile.charge,
        automatic: profile.automatic,
        count: this.pendingIndices.length
      };
      this._clearSettlePop();
      if (this.settlePop) this.settlePop.arm();
      this.pendingIndices.forEach((idx) => {
        const d = pool.poolDice[idx];
        if (!d) return;
        const spreadAngle = baseAngle + (randFloat() - 0.5) * profile.spread;
        const speed = profile.speed * (0.90 + randFloat() * 0.20);
        const spreadR = randFloat() * 0.16;
        const sa = randFloat() * TAU;
        const limX = Math.max(0.1, bounds.x - d.R * 1.02);
        const limZ = Math.max(0.1, bounds.z - d.R * 1.02);
        let px = opening.x + Math.cos(sa) * spreadR;
        let pz = opening.z + Math.sin(sa) * spreadR;
        px = clamp(px, -limX, limX);
        pz = clamp(pz, -limZ, limZ);
        // If the cup pours from outside the tray, fan the spawn slightly inward
        // from the wall so the dice do not start stacked on one point.
        if (px <= -limX + 0.002) px = Math.min(limX, px + randFloat() * 0.24);
        if (px >= limX - 0.002) px = Math.max(-limX, px - randFloat() * 0.24);
        const p = new THREE.Vector3(
          px,
          Math.max(d.inradius + 0.22, opening.y + randFloat() * 0.14),
          pz
        );
        const v = new THREE.Vector3(
          Math.cos(spreadAngle) * speed,
          profile.vy * (0.90 + randFloat() * 0.20),
          Math.sin(spreadAngle) * speed
        );
        const q = d.physics.body.q.clone();
        const spinBase = profile.spin * (0.85 + randFloat() * 0.30);
        const w = new THREE.Vector3(
          (v.z / d.R) * 0.45 + (randFloat() * 2 - 1) * spinBase,
          (randFloat() * 2 - 1) * spinBase * 1.25,
          (-v.x / d.R) * 0.45 + (randFloat() * 2 - 1) * spinBase
        );
        if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
        d.inCup = false;
        d.inBench = false;
        d.settleAnim = null;
        d.mesh.scale.setScalar(d.baseScale || 1);
        d.mesh.visible = true;
        d.physics.launch(p, q, v, w, profile.charge);
        d.mesh.position.copy(p);
        d.mesh.quaternion.copy(q);
      });
      this.interior.clear();
      pool.poolRollActive = true;
      pool.poolHardStop = false;
      pool.poolRollStart = now;
      pool.poolHoverIndex = -1;
      stage.ringMesh.visible = false;
      if (stage.hooks && typeof stage.hooks.onCupPour === 'function') stage.hooks.onCupPour(profile);
    }

    updateDrag(dt, frameNow, elapsed) {
      const prevX = this.group.position.x;
      const prevZ = this.group.position.z;
      const tx = this.dragTarget.x;
      const tz = this.dragTarget.z;
      const follow = 1 - Math.exp(-dt * 30);
      const nx = prevX + (tx - prevX) * follow;
      const nz = prevZ + (tz - prevZ) * follow;
      const vx = dt > 1e-4 ? (nx - prevX) / dt : 0;
      const vz = dt > 1e-4 ? (nz - prevZ) / dt : 0;
      this.dragVelX += (vx - this.dragVelX) * Math.min(1, dt * 18);
      this.dragVelZ += (vz - this.dragVelZ) * Math.min(1, dt * 18);
      const speed = Math.hypot(this.dragVelX, this.dragVelZ);
      this.dragPeakSpeed = Math.max(this.dragPeakSpeed, speed);
      if (speed > 0.12) {
        const dir = CupPour.directionFromDrag(this.dragVelX, this.dragVelZ, this.lastDragDirX, this.lastDragDirZ);
        this.lastDragDirX = dir.x;
        this.lastDragDirZ = dir.z;
      }
      this.group.position.set(nx, this.cupBaseY + 0.10, nz);

      const intensity = clamp(speed / 7, 0, 1);
      this._tmpV2.set(this.dragVelZ, 0, -this.dragVelX);
      if (this._tmpV2.lengthSq() < 1e-6) this._tmpV2.set(this.dir.z, 0, -this.dir.x);
      this._tmpV2.normalize();
      this._spinQ.setFromAxisAngle(this._tmpV2, Math.min(0.30, speed * 0.018));
      const t = elapsed;
      this._euler.set(
        Math.sin(t * 22) * 0.045 * intensity,
        Math.sin(t * 17) * 0.05 * intensity,
        Math.cos(t * 25) * 0.045 * intensity
      );
      this._wobbleQ.setFromEuler(this._euler);
      this.group.quaternion.copy(this._spinQ).multiply(this._wobbleQ);

      const amp = reducedMotion ? 0.42 : 1;
      const swirl = Math.sin(frameNow * 0.028) * 14 * (0.35 + intensity);
      this.interior.step(dt, {
        ax: clamp(-this.dragVelX * 7.5, -60, 60) * amp + swirl,
        az: clamp(-this.dragVelZ * 7.5, -60, 60) * amp + Math.cos(frameNow * 0.024) * 12 * (0.35 + intensity) * amp,
        ay: (10 * intensity + Math.max(0, Math.sin(frameNow * 0.02)) * 9) * amp,
        jitter: (10 + 55 * intensity) * amp
      });
      this._syncInteriorMeshes(dt);
      this._handleRattle();

      if (this.dragMoved && frameNow - this.lastDragMoveAt > (reducedMotion ? 320 : 650)) {
        this.releaseManualShake();
      }
    }

    resolveMatDiceObstacle() {
      if (this.stage.uiMode !== 'cup' || this.phase !== 'idle') return;
      const pool = this.stage.pool;
      if (!pool || !pool.poolDice) return;
      const stage = this.stage;
      const bx = this.basePos.x;
      const bz = this.basePos.z;
      for (const d of pool.poolDice) {
        if (d.inCup || d.inBench) continue;
        const body = d.physics.body;
        const dx = body.p.x - bx;
        const dz = body.p.z - bz;
        const dist = Math.hypot(dx, dz);
        const R = CUP_RADIUS_BOTTOM + Math.max(0.3, (d.hitR || d.R * 0.78) * 0.92);
        if (dist >= R - 1e-4) continue;
        let nx;
        let nz;
        if (dist > 1e-5) {
          nx = dx / dist;
          nz = dz / dist;
        } else {
          nx = 1;
          nz = 0;
        }
        const limX = Math.max(0.2, stage.bounds.x - d.R * 0.72);
        const limZ = Math.max(0.2, stage.bounds.z - d.R * 0.72);
        let tx = clamp(bx + nx * R, -limX, limX);
        let tz = clamp(bz + nz * R, -limZ, limZ);
        if (Math.hypot(tx - bx, tz - bz) < R - 1e-4) {
          const candX = bx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, R * R - (tz - bz) * (tz - bz)));
          if (Math.abs(candX) <= limX) {
            tx = candX;
          } else {
            const candZ = bz + (nz >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, R * R - (tx - bx) * (tx - bx)));
            if (Math.abs(candZ) <= limZ) tz = candZ;
          }
        }
        if (Math.hypot(tx - bx, tz - bz) < R - 1e-4) {
          const cl = Math.hypot(bx, bz) || 1;
          tx = clamp(bx - (bx / cl) * R, -limX, limX);
          tz = clamp(bz - (bz / cl) * R, -limZ, limZ);
        }
        body.p.x = tx;
        body.p.z = tz;
        const rx = tx - bx;
        const rz = tz - bz;
        const rl = Math.hypot(rx, rz) || 1;
        const ox = rx / rl;
        const oz = rz / rl;
        const vn = body.v.x * ox + body.v.z * oz;
        if (vn < 0) {
          body.v.x -= 1.45 * vn * ox;
          body.v.z -= 1.45 * vn * oz;
        }
        d.settleAnim = null;
        d.mesh.position.x = tx;
        d.mesh.position.z = tz;
      }
    }

    update(dt, frameNow, elapsed) {
      const visible = this.stage.uiMode === 'cup';
      if (this.group.visible !== visible) this.group.visible = visible;
      if (this.benchGroup && this.benchGroup.visible !== visible) this.benchGroup.visible = visible;
      if (!visible) return;
      this._updateBenchTransitions(frameNow);
      this._applySettlePop(frameNow);
      if (this.phase === 'idle') {
        this.group.position.copy(this._basePosePos);
        this.group.quaternion.copy(this._identityQ);
        if (this.interior.particles.length) this._syncInteriorMeshes(0);
        return;
      }
      if (this.phase === 'drag') {
        this.updateDrag(dt, frameNow, elapsed);
        return;
      }
      if (this.phase === 'shake') {
        const t = (frameNow - this.shakeStart) / 1000;
        const u = clamp((frameNow - this.shakeStart) / this.shakeDuration, 0, 1);
        const decay = 1 - u * 0.2;
        const lift = 0.10 + Math.abs(Math.sin(u * Math.PI)) * 0.08;
        this.group.position.set(
          this.basePos.x + Math.sin(t * 34) * 0.055 * decay,
          this.cupBaseY + lift,
          this.basePos.z + Math.cos(t * 29) * 0.05 * decay
        );
        this._euler.set(
          Math.cos(t * 27) * 0.16 * decay,
          t * 1.3,
          Math.sin(t * 33) * 0.2 * decay
        );
        this.group.quaternion.setFromEuler(this._euler);
        const env = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.05));
        const amp = reducedMotion ? 0.45 : 1;
        this.interior.step(dt, {
          ax: Math.sin(t * 36) * 58 * amp * env,
          az: Math.cos(t * 31) * 58 * amp * env,
          ay: Math.max(0, Math.sin(t * 24)) * 22 * amp * env,
          jitter: 42 * amp * env
        });
        this._syncInteriorMeshes(dt);
        this._handleRattle();
        if (frameNow - this.shakeStart >= this.shakeDuration) {
          this.beginPourAfterShake(frameNow);
        }
        return;
      }
      if (this.phase === 'pour') {
        const u = clamp((frameNow - this.pourStartAt) / this.pourDuration, 0, 1);
        const e = easeOutCubic(u);
        this.group.position.lerpVectors(this.pourFrom, this.pourPos, e);
        this.group.position.y += Math.sin(e * Math.PI) * 0.07;
        this.group.quaternion.copy(this._pourStartQuat).slerp(this._pourQuat, e);
        if (!this.poured) {
          this.interior.step(dt, { jitter: reducedMotion ? 4 : 12 });
          this._syncInteriorMeshes(dt);
        }
        if (!this.poured && u >= 0.3) {
          this.poured = true;
          this.launchFromCup(frameNow);
        }
        if (u >= 1) {
          if (!this.poured) {
            this.poured = true;
            this.launchFromCup(frameNow);
          }
          this.phase = 'return';
          this.returnStartAt = frameNow;
        }
        return;
      }
      if (this.phase === 'return') {
        const u = clamp((frameNow - this.returnStartAt) / this.returnDuration, 0, 1);
        const e = easeOutCubic(u);
        this.group.position.lerpVectors(this.pourPos, this._basePosePos, e);
        this.group.quaternion.copy(this._pourQuat).slerp(this._identityQ, e);
        if (u >= 1) {
          this.phase = 'idle';
          this.resetPose();
        }
        return;
      }
      void dt;
      void elapsed;
    }

    getDebug() {
      const pool = this.stage.pool;
      const v = this.group.position.clone().project(this.stage.camera);
      const rect = this.stage.dom.canvas.getBoundingClientRect();
      const screen = {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
      const dice = pool && pool.poolDice ? pool.poolDice.map((d) => ({
        index: d.index,
        type: d.type,
        inCup: !!d.inCup,
        inBench: !!d.inBench,
        held: !!d.cupHeld,
        position: d.mesh.position.toArray(),
        scale: d.mesh.scale.x,
        baseScale: d.baseScale,
        assetRadius: d.assetRadius,
        radius: d.R
      })) : [];
      const mobilePortrait = !!(this.stage && typeof this.stage.isMobileDockMode === 'function' && this.stage.isMobileDockMode());
      return {
        visible: this.group.visible,
        benchVisible: !!(this.benchGroup && this.benchGroup.visible),
        mobileDock: mobilePortrait,
        dockAbove: this._isDockAbove(),
        dockScale: this._dockScale(),
        phase: this.phase,
        pendingIndices: this.pendingIndices.slice(),
        position: this.group.position.toArray(),
        basePos: this.basePos.toArray(),
        quaternion: this.group.quaternion.toArray(),
        screen,
        heldCount: pool && pool.poolDice ? pool.poolDice.filter((d) => d.cupHeld).length : 0,
        inCup: pool && pool.poolDice ? pool.poolDice.filter((d) => d.inCup).length : 0,
        inBench: pool && pool.poolDice ? pool.poolDice.filter((d) => d.inBench).length : 0,
        benchTransitions: this.benchTransitions.size,
        benchSlotsVisible: this.benchSlots ? this.benchSlots.filter((s) => s.visible).length : 0,
        bench: this._benchLayout,
        pourPower: this.pourPower,
        pourProfile: this.pourProfile,
        lastPourInfo: this.lastPourInfo,
        settlePop: this.settlePop ? Object.assign({}, this.settlePop.getState(), {
          durationMs: this.settlePop.durationMs()
        }) : null,
        basePos: this.basePos.toArray(),
        dice,
        interior: this.interior.getParticles(),
        interiorSettled: this.interior.isSettled()
      };
    }
  }

  Arcana.CupSystem = CupSystem;
})(window);
