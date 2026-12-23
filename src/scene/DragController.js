/*
 * Arcana Dice Tray – pointer interaction and drag strategies for the single die,
 * one pool die and the whole custom pool (gather, whirl, throw).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { TAU, clamp, randFloat, reducedMotion } = Rules;

  class DragController {
    constructor(stage) {
      this.stage = stage;
      this.raycaster = new THREE.Raycaster();
      this.ndc = new THREE.Vector2();
      this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this.hitPoint = new THREE.Vector3();
      this.hoveringDie = false;
      this.cupDrag = null;
      this.lastSpinPct = -1;
      this.lastSpinTenths = -1;
      this._dragSpinAxis = new THREE.Vector3();
      this._dragSpinQuat = new THREE.Quaternion();
      this.drag = {
        active: false,
        pointerId: null,
        kind: 'single', // single | pool | group
        dieIndex: -1,
        offsetX: 0,
        offsetZ: 0,
        target: new THREE.Vector3(),
        samples: [],
        lastDirX: 0,
        lastDirZ: 0,
        startX: 0,
        startZ: 0,
        speed: 0,
        speedSmoothed: 0,
        dirX: 0,
        dirZ: 0,
        spin: 0,
        spinDirX: 0,
        spinDirZ: 0,
        spinDirValid: false,
        lastMoveAt: 0,
        holdAxisX: 0,
        holdAxisY: 1,
        holdAxisZ: 0,
        holdBase: 4.6,
        holdSpeed: 4.6,
        groupCurX: 0,
        groupCurZ: 0,
        groupStartX: 0,
        groupStartZ: 0,
        groupMinX: -Infinity,
        groupMaxX: Infinity,
        groupMinZ: -Infinity,
        groupMaxZ: Infinity,
        groupPlaneY: 0.98,
        groupGatherAt: 0,
        groupOffsets: []
      };
      this.bindEvents();
    }

    bindEvents() {
      const stage = this.stage;
      const canvas = stage.dom.canvas;
      canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
      canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
      canvas.addEventListener('pointerup', (event) => this.releaseDrag(event));
      canvas.addEventListener('pointercancel', (event) => this.releaseDrag(event));
      canvas.addEventListener('lostpointercapture', (event) => {
        if (this.drag.active) this.releaseDrag(event);
      });
      canvas.addEventListener('pointerleave', () => {
        this.hoveringDie = false;
        stage.pool.poolHoverIndex = -1;
        if (!this.drag.active) canvas.style.cursor = 'default';
      });
    }

    setRay(clientX, clientY) {
      const rect = this.stage.dom.canvas.getBoundingClientRect();
      this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    }

    pointerOnPlane(clientX, clientY, planeY, out) {
      this.setRay(clientX, clientY);
      this.dragPlane.constant = -planeY;
      return this.raycaster.ray.intersectPlane(this.dragPlane, out);
    }

    pointerHitsDie(clientX, clientY) {
      const stage = this.stage;
      this.setRay(clientX, clientY);
      if (this.raycaster.intersectObject(stage.die, false).length > 0) return true;

      // Generous grab radius around the compact die, especially on touch.
      const v = stage.die.position.clone().project(stage.camera);
      const rect = stage.dom.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      const pxPerWorld = rect.width / (stage.camera.right - stage.camera.left);
      const hitRadius = Math.max(34, stage.R * 1.22 * pxPerWorld);
      return Math.hypot(clientX - sx, clientY - sy) <= hitRadius;
    }

    pointerHitsCup(clientX, clientY) {
      const stage = this.stage;
      const cup = stage.cup;
      if (!cup || !cup.hitTest) return false;
      this.setRay(clientX, clientY);
      return cup.hitTest(this.raycaster, clientX, clientY, stage.camera, stage.dom.canvas);
    }

    beginCupDrag(event) {
      const stage = this.stage;
      if (this.cupDrag && this.cupDrag.active) return false;
      if (this.drag.active) return false;
      const cup = stage.cup;
      if (!cup) return false;
      if (!stage.hooks || typeof stage.hooks.onCupDragStart !== 'function') return false;
      const planeY = cup.group.position.y;
      if (!this.pointerOnPlane(event.clientX, event.clientY, planeY, this.hitPoint)) return false;
      const hitX = this.hitPoint.x;
      const hitZ = this.hitPoint.z;
      if (!stage.hooks.onCupDragStart()) return false;
      if (cup.phase !== 'drag') {
        if (cup.releaseManualShake) cup.releaseManualShake();
        return false;
      }
      this.cupDrag = {
        active: true,
        pointerId: event.pointerId,
        planeY,
        offsetX: cup.group.position.x - hitX,
        offsetZ: cup.group.position.z - hitZ
      };
      try { stage.dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      stage.dom.canvas.style.cursor = 'grabbing';
      return true;
    }

    endCupDrag() {
      const cd = this.cupDrag;
      if (!cd || !cd.active) return;
      const stage = this.stage;
      cd.active = false;
      this.cupDrag = null;
      try { stage.dom.canvas.releasePointerCapture(cd.pointerId); } catch (_) { /* ignore */ }
      stage.dom.canvas.style.cursor = 'default';
      if (stage.cup && stage.cup.releaseManualShake) stage.cup.releaseManualShake();
    }

    cupDragActive() {
      return !!(this.cupDrag && this.cupDrag.active);
    }

    pickPoolDie(clientX, clientY) {
      const stage = this.stage;
      const poolDice = stage.pool.poolDice;
      if (!poolDice.length) return null;
      this.setRay(clientX, clientY);
      const meshes = poolDice.map((d) => d.mesh);
      const hits = this.raycaster.intersectObjects(meshes, false);
      if (hits.length) {
        return poolDice.find((d) => d.mesh === hits[0].object) || null;
      }
      // Generous screen-space radius around each die (touch friendly).
      const rect = stage.dom.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const pxPerWorld = rect.width / (stage.camera.right - stage.camera.left);
      let best = null;
      let bestDist = Infinity;
      const proj = new THREE.Vector3();
      for (const d of poolDice) {
        proj.copy(d.mesh.position).project(stage.camera);
        const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        const meshScale = d.mesh && d.mesh.scale ? d.mesh.scale.x || 1 : 1;
        const hitRadius = d.inBench
          ? Math.max(22, d.R * meshScale * 1.3 * pxPerWorld)
          : Math.max(32, d.R * 1.16 * pxPerWorld);
        const dist = Math.hypot(clientX - sx, clientY - sy);
        if (dist <= hitRadius && dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
      return best;
    }

    beginDragState(mesh, physicsObj, event) {
      const drag = this.drag;
      const curP = mesh.position.clone();
      const curQ = mesh.quaternion.clone();
      drag.active = true;
      drag.pointerId = event.pointerId;
      drag.offsetX = curP.x - this.hitPoint.x;
      drag.offsetZ = curP.z - this.hitPoint.z;
      drag.target.set(curP.x, this.hitPoint.y, curP.z);
      drag.startX = curP.x;
      drag.startZ = curP.z;
      const grabNow = performance.now();
      drag.samples.length = 0;
      drag.samples.push({ x: curP.x, z: curP.z, t: grabNow });
      drag.lastDirX = 0;
      drag.lastDirZ = 0;
      drag.speed = 0;
      drag.speedSmoothed = 0;
      drag.dirX = 0;
      drag.dirZ = 0;
      drag.spin = 0;
      drag.spinDirX = 0;
      drag.spinDirZ = 0;
      drag.spinDirValid = false;
      drag.lastMoveAt = grabNow;
      // Self-spin while held: a random tilted axis (vertical-heavy) + speed,
      // so the die immediately starts turning on its own in the hand.
      const ax = (randFloat() * 2 - 1) * 0.42;
      const az = (randFloat() * 2 - 1) * 0.42;
      const ay = 0.7 + randFloat() * 0.3;
      const al = Math.hypot(ax, ay, az) || 1;
      const dir = randFloat() < 0.5 ? -1 : 1;
      drag.holdAxisX = (ax / al) * dir;
      drag.holdAxisY = (ay / al) * dir;
      drag.holdAxisZ = (az / al) * dir;
      drag.holdBase = 4.1 + randFloat() * 1.2;
      drag.holdSpeed = drag.holdBase;
      this.lastSpinPct = -1;
      this.lastSpinTenths = -1;
      physicsObj.holdAt(curP, curQ);
      drag.target.y = this.hitPoint.y;
      return { curP, curQ };
    }

    resetGroupDragState() {
      const stage = this.stage;
      const drag = this.drag;
      if (!(drag.active && drag.kind === 'group')) return;
      const pointerId = drag.pointerId;
      drag.active = false;
      drag.pointerId = null;
      drag.kind = 'single';
      drag.dieIndex = -1;
      drag.groupOffsets = [];
      try { stage.dom.canvas.releasePointerCapture(pointerId); } catch (_) { /* ignore */ }
      this.hoveringDie = false;
      stage.pool.poolHoverIndex = -1;
      stage.dom.canvas.style.cursor = 'default';
      stage.groupRingMesh.visible = false;
      stage.groupRingMaterial.opacity = 0;
      stage.ringMesh.visible = false;
      stage.ringMaterial.opacity = 0;
      stage.aimGroup.visible = false;
      stage.aimMaterial.opacity = 0;
    }

    startPoolGroupGrab(event) {
      const stage = this.stage;
      const drag = this.drag;
      const pool = stage.pool;
      const dom = stage.dom;
      if (drag.active || pool.poolRollActive || stage.uiMode !== 'custom' || !pool.poolDice.length) return false;
      if (pool.poolDice.some((d) => d.physics.isActive() || d.settleAnim)) return false;
      let avgIn = 0;
      for (const d of pool.poolDice) avgIn += d.inradius;
      avgIn /= pool.poolDice.length;
      const planeY = avgIn + stage.consts.LIFT;
      if (!this.pointerOnPlane(event.clientX, event.clientY, planeY, this.hitPoint)) return false;

      drag.active = true;
      drag.kind = 'group';
      drag.pointerId = event.pointerId;
      drag.dieIndex = -1;
      drag.groupPlaneY = planeY;
      const grabNow = performance.now();
      drag.groupGatherAt = grabNow;
      drag.samples.length = 0;
      drag.lastDirX = 0;
      drag.lastDirZ = 0;
      drag.speed = 0;
      drag.speedSmoothed = 0;
      drag.dirX = 0;
      drag.dirZ = 0;
      drag.spin = 0;
      drag.spinDirX = 0;
      drag.spinDirZ = 0;
      drag.spinDirValid = false;
      drag.lastMoveAt = grabNow;

      const compact = pool.layoutCluster();
      let minX = -Infinity, maxX = Infinity, minZ = -Infinity, maxZ = Infinity;
      drag.groupOffsets = pool.poolDice.map((d, i) => {
        if (d.settleAnim) {
          d.settleAnim = null;
          d.mesh.position.copy(d.physics.body.p);
          d.mesh.quaternion.copy(d.physics.body.q);
        }
        d.physics.holdAt(d.mesh.position.clone(), d.mesh.quaternion.clone());
        const c = compact[i] || { ox: 0, oz: 0 };
        const margin = d.R * 0.58;
        minX = Math.max(minX, -(stage.bounds.x - margin) - c.ox);
        maxX = Math.min(maxX, (stage.bounds.x - margin) - c.ox);
        minZ = Math.max(minZ, -(stage.bounds.z - margin) - c.oz);
        maxZ = Math.min(maxZ, (stage.bounds.z - margin) - c.oz);
        const ax0 = (randFloat() * 2 - 1) * 0.42;
        const az0 = (randFloat() * 2 - 1) * 0.42;
        const ay0 = 0.7 + randFloat() * 0.3;
        const al = Math.hypot(ax0, ay0, az0) || 1;
        const spinDir = randFloat() < 0.5 ? -1 : 1;
        const base = 4.1 + randFloat() * 1.2;
        return {
          ox: c.ox,
          oz: c.oz,
          startOx: d.mesh.position.x - this.hitPoint.x,
          startOz: d.mesh.position.z - this.hitPoint.z,
          ax: (ax0 / al) * spinDir,
          ay: (ay0 / al) * spinDir,
          az: (az0 / al) * spinDir,
          base,
          speed: base,
          phase: randFloat() * TAU
        };
      });
      drag.holdSpeed = drag.groupOffsets.reduce((sum, o) => sum + o.base, 0) / drag.groupOffsets.length;
      if (minX > maxX) { const mid = (minX + maxX) * 0.5; minX = maxX = mid; }
      if (minZ > maxZ) { const mid = (minZ + maxZ) * 0.5; minZ = maxZ = mid; }
      drag.groupMinX = minX;
      drag.groupMaxX = maxX;
      drag.groupMinZ = minZ;
      drag.groupMaxZ = maxZ;

      // Anchor the compact cluster at the pointer, clamped so it fits the tray.
      const tx = clamp(this.hitPoint.x, minX, maxX);
      const tz = clamp(this.hitPoint.z, minZ, maxZ);
      drag.groupCurX = tx;
      drag.groupCurZ = tz;
      drag.groupStartX = tx;
      drag.groupStartZ = tz;
      drag.target.set(tx, planeY, tz);
      drag.startX = tx;
      drag.startZ = tz;
      drag.samples.push({ x: tx, z: tz, t: grabNow });

      this.hoveringDie = false;
      pool.poolHoverIndex = -1;
      this.lastSpinPct = -1;
      this.lastSpinTenths = -1;
      try { dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      dom.canvas.style.cursor = 'grabbing';
      stage.hooks.onDragStart('group');
      return true;
    }

    grabDie(event) {
      const stage = this.stage;
      const drag = this.drag;
      if (drag.active || !stage.physics) return false;
      if (!this.pointerHitsDie(event.clientX, event.clientY)) return false;
      const dragHeight = stage.inradius + stage.consts.LIFT;
      if (!this.pointerOnPlane(event.clientX, event.clientY, dragHeight, this.hitPoint)) return false;

      drag.kind = 'single';
      drag.dieIndex = -1;
      const { curP, curQ } = this.beginDragState(stage.die, stage.physics, event);
      stage.settleAnim = null;
      stage.body.p.copy(curP);
      stage.body.q.copy(curQ);

      this.hoveringDie = true;
      try { stage.dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      stage.dom.canvas.style.cursor = 'grabbing';
      stage.hooks.onDragStart('single');
      return true;
    }

    grabPoolDie(event) {
      const stage = this.stage;
      const drag = this.drag;
      const pool = stage.pool;
      if (drag.active || pool.poolRollActive || !pool.poolDice.length) return false;
      const d = this.pickPoolDie(event.clientX, event.clientY);
      if (!d) return false;
      const dragHeight = d.inradius + stage.consts.LIFT;
      if (!this.pointerOnPlane(event.clientX, event.clientY, dragHeight, this.hitPoint)) return false;

      drag.kind = 'pool';
      drag.dieIndex = d.index;
      const { curP, curQ } = this.beginDragState(d.mesh, d.physics, event);
      if (d.settleAnim) {
        d.settleAnim = null;
        d.mesh.position.copy(curP);
        d.mesh.quaternion.copy(curQ);
      }
      d.physics.body.p.copy(curP);
      d.physics.body.q.copy(curQ);

      this.hoveringDie = true;
      pool.poolHoverIndex = d.index;
      try { stage.dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      stage.dom.canvas.style.cursor = 'grabbing';
      stage.hooks.onDragStart('pool');
      return true;
    }

    getDragActor() {
      const stage = this.stage;
      const drag = this.drag;
      if (drag.kind === 'pool') {
        const d = stage.pool.poolDice[drag.dieIndex];
        if (!d) return null;
        return { mesh: d.mesh, physics: d.physics, body: d.physics.body, R: d.R, inradius: d.inradius, die: d };
      }
      if (!stage.physics || !stage.body) return null;
      return { mesh: stage.die, physics: stage.physics, body: stage.body, R: stage.R, inradius: stage.inradius, die: null };
    }

    pushDragSample(x, z, t) {
      const s = this.drag.samples;
      const last = s.length ? s[s.length - 1] : null;
      if (last) {
        const dx = x - last.x;
        const dz = z - last.z;
        const moved = Math.hypot(dx, dz);
        if (moved > 0.004) {
          this.drag.lastDirX = dx / moved;
          this.drag.lastDirZ = dz / moved;
          this.drag.lastMoveAt = t;
        }
        if (moved < 0.0005) {
          last.t = t;
          return;
        }
      }
      s.push({ x, z, t });
      if (s.length > 18) s.shift();
      while (s.length > 2 && t - s[0].t > 180) s.shift();
    }

    computeDragVelocity(nowMs, windowMs) {
      const s = this.drag.samples;
      if (s.length < 2) return { vx: 0, vz: 0 };
      if (nowMs - s[s.length - 1].t > 95) return { vx: 0, vz: 0 };
      let i0 = s.length - 1;
      for (let i = 0; i < s.length; i++) {
        if (nowMs - s[i].t <= windowMs) { i0 = i; break; }
      }
      const a = s[i0];
      const b = s[s.length - 1];
      const dtS = (b.t - a.t) / 1000;
      if (dtS < 0.008) return { vx: 0, vz: 0 };
      return { vx: (b.x - a.x) / dtS, vz: (b.z - a.z) / dtS };
    }

    updateHeldSpinAxis(vx, vz, turn, dt) {
      const speed = Math.hypot(vx, vz);
      if (speed < 0.55) return;
      // Pointer direction controls pitch/roll; signed turns control yaw.
      const target = new THREE.Vector3(vz / speed, clamp(turn * 1.5, -1, 1), -vx / speed).normalize();
      const d = this.drag;
      const blend = 1 - Math.exp(-dt * 16);
      const axis = this._dragSpinAxis.set(d.holdAxisX, d.holdAxisY, d.holdAxisZ).normalize();
      const delta = new THREE.Quaternion().setFromUnitVectors(axis, target);
      const eased = new THREE.Quaternion().slerp(delta, blend);
      axis.applyQuaternion(eased).normalize();
      d.holdAxisX = axis.x;
      d.holdAxisY = axis.y;
      d.holdAxisZ = axis.z;
    }

    releasePoolGroupThrow() {
      const stage = this.stage;
      const drag = this.drag;
      const pool = stage.pool;
      const { LIFT, SPIN_BOOST, MAX_LAUNCH_SPEED, MAX_SPIN } = stage.consts;
      const nowMs = performance.now();
      const vel = this.computeDragVelocity(nowMs, 130);
      const rawSpeed = Math.hypot(vel.vx, vel.vz);
      const dragDist = Math.hypot(drag.groupCurX - drag.groupStartX, drag.groupCurZ - drag.groupStartZ);

      let dirX, dirZ, baseSpeed;
      if (rawSpeed >= 0.9) {
        dirX = vel.vx / rawSpeed;
        dirZ = vel.vz / rawSpeed;
        baseSpeed = clamp(rawSpeed * 1.04, 3.0, 11.5);
      } else if (dragDist > 0.3 && Math.hypot(drag.lastDirX, drag.lastDirZ) > 0.1) {
        dirX = drag.lastDirX;
        dirZ = drag.lastDirZ;
        baseSpeed = 3.3 + randFloat() * 0.6;
      } else {
        const a = randFloat() * TAU;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
        baseSpeed = 4.0 + randFloat() * 0.7;
      }

      const charge = drag.spin;
      const spinBonus = 1 + charge * SPIN_BOOST;
      let speed = clamp(baseSpeed * spinBonus, 2.8, MAX_LAUNCH_SPEED);
      const jitter = (randFloat() - 0.5) * 0.07;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const jx = dirX * cj - dirZ * sj;
      const jz = dirX * sj + dirZ * cj;
      speed = Math.min(speed * (0.975 + randFloat() * 0.05), MAX_LAUNCH_SPEED + 0.4);
      const upKick = 2.9 + randFloat() * 0.6 + Math.min(1, charge) * 0.7;
      const offsets = drag.groupOffsets;

      // Launch every pool die in the same instant, each with a slightly
      // different fan angle/speed so the group spreads and collides.
      for (let i = 0; i < pool.poolDice.length; i++) {
        const d = pool.poolDice[i];
        const off = offsets[i] || { ax: 0, ay: 1, az: 0, speed: 4.6, ox: 0, oz: 0 };
        const p = d.mesh.position.clone();
        p.y = Math.max(p.y, d.inradius + LIFT * 0.9);
        const q = d.mesh.quaternion.clone();
        const spread = (randFloat() - 0.5) * 0.26;
        const cs = Math.cos(spread), ss = Math.sin(spread);
        const sdx = jx * cs - jz * ss;
        const sdz = jx * ss + jz * cs;
        const sSpeed = Math.min(MAX_LAUNCH_SPEED + 0.4, speed * (0.94 + randFloat() * 0.12));
        const sVy = upKick * (0.92 + randFloat() * 0.16);
        const v = new THREE.Vector3(sdx * sSpeed, sVy, sdz * sSpeed);
        const spinBase = 2.3 + sSpeed * 0.86;
        const holdCarry = Math.min(22, (off.speed || 4.6) * 0.7);
        const w = new THREE.Vector3(
          off.ax * holdCarry + (v.z / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
          off.ay * holdCarry + (randFloat() * 2 - 1) * spinBase * 1.2,
          off.az * holdCarry + (-v.x / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
        );
        if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
        d.settleAnim = null;
        d.physics.launch(p, q, v, w, charge);
      }
      pool.poolRollActive = true;
      pool.poolHardStop = false;
      pool.poolRollStart = performance.now();
      pool.poolHoverIndex = -1;
      this.hoveringDie = false;
      stage.groupRingMesh.visible = false;
      stage.groupRingMaterial.opacity = 0;
      stage.ringMesh.visible = false;
      stage.ringMaterial.opacity = 0;
      stage.aimGroup.visible = false;
      stage.aimMaterial.opacity = 0;
      drag.kind = 'single';
      drag.dieIndex = -1;
      drag.groupOffsets = [];
      stage.dom.canvas.style.cursor = 'default';
      stage.hooks.onRelease(charge);
    }

    releaseDrag(event) {
      if (this.cupDrag && this.cupDrag.active) {
        if (event && event.pointerId !== undefined && event.pointerId !== this.cupDrag.pointerId) return;
        this.endCupDrag();
        return;
      }
      if (!this.drag.active) return;
      if (event && event.pointerId !== undefined && event.pointerId !== this.drag.pointerId) return;
      const stage = this.stage;
      const drag = this.drag;
      const { LIFT, SPIN_BOOST, MAX_LAUNCH_SPEED, MAX_SPIN } = stage.consts;

      const pointerId = drag.pointerId;
      const kind = drag.kind;
      const actor = kind === 'group' ? null : this.getDragActor();
      drag.active = false;
      drag.pointerId = null;
      try { stage.dom.canvas.releasePointerCapture(pointerId); } catch (_) { /* ignore */ }
      if (kind === 'group') {
        this.releasePoolGroupThrow();
        return;
      }
      if (!actor) {
        drag.kind = 'single';
        drag.dieIndex = -1;
        this.hoveringDie = false;
        stage.dom.canvas.style.cursor = 'default';
        return;
      }

      const nowMs = performance.now();
      const vel = this.computeDragVelocity(nowMs, 130);
      const rawSpeed = Math.hypot(vel.vx, vel.vz);
      const dragDist = Math.hypot(actor.mesh.position.x - drag.startX, actor.mesh.position.z - drag.startZ);

      let dirX, dirZ, baseSpeed;
      if (rawSpeed >= 0.9) {
        dirX = vel.vx / rawSpeed;
        dirZ = vel.vz / rawSpeed;
        baseSpeed = clamp(rawSpeed * 1.04, 3.0, 11.5);
      } else if (dragDist > 0.3 && Math.hypot(drag.lastDirX, drag.lastDirZ) > 0.1) {
        dirX = drag.lastDirX;
        dirZ = drag.lastDirZ;
        baseSpeed = 3.3 + randFloat() * 0.6;
      } else {
        const a = randFloat() * TAU;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
        baseSpeed = 4.0 + randFloat() * 0.7;
      }

      // Whirl charge: the more the die was circled before release, the faster it launches.
      const spinBonus = 1 + drag.spin * SPIN_BOOST;
      let speed = clamp(baseSpeed * spinBonus, 2.8, MAX_LAUNCH_SPEED);

      const jitter = (randFloat() - 0.5) * 0.07;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const jx = dirX * cj - dirZ * sj;
      const jz = dirX * sj + dirZ * cj;
      speed = Math.min(speed * (0.975 + randFloat() * 0.05), MAX_LAUNCH_SPEED + 0.4);

      const p = actor.mesh.position.clone();
      p.y = Math.max(p.y, actor.inradius + LIFT * 0.9);
      const q = actor.mesh.quaternion.clone();
      // High arc: extra airtime lets the die tumble thoroughly before landing.
      const upKick = 2.9 + randFloat() * 0.6 + Math.min(1, drag.spin) * 0.7;
      const v = new THREE.Vector3(jx * speed, upKick, jz * speed);

      // The held self-spin carries over into the throw as angular momentum.
      const holdCarry = Math.min(22, drag.holdSpeed * 0.7);
      const spinBase = 2.3 + speed * 0.86;
      const w = new THREE.Vector3(
        drag.holdAxisX * holdCarry + (v.z / actor.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
        drag.holdAxisY * holdCarry + (randFloat() * 2 - 1) * spinBase * 1.2,
        drag.holdAxisZ * holdCarry + (-v.x / actor.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
      );
      if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);

      if (kind === 'pool') {
        const pool = stage.pool;
        pool.poolRollActive = true;
        pool.poolHardStop = false;
        pool.poolRollStart = performance.now();
        pool.poolHoverIndex = -1;
        if (actor.die) actor.die.settleAnim = null;
      }
      actor.physics.launch(p, q, v, w, drag.spin);
      this.hoveringDie = false;
      stage.pool.poolHoverIndex = -1;
      drag.kind = 'single';
      drag.dieIndex = -1;
      stage.dom.canvas.style.cursor = 'default';
      stage.hooks.onRelease(drag.spin);
    }

    onPointerDown(event) {
      const stage = this.stage;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (this.drag.active) return;
      if (stage.isRerollLocked()) return;
      if (stage.uiMode === 'cup') {
        if (stage.cup && this.pointerHitsCup(event.clientX, event.clientY)) {
          if (this.beginCupDrag(event)) event.preventDefault();
          return;
        }
        if (stage.cup && stage.cup.isAnimating && stage.cup.isAnimating()) return;
        const cupDie = this.pickPoolDie(event.clientX, event.clientY);
        if (cupDie) {
          event.preventDefault();
          if (stage.hooks && typeof stage.hooks.onCupDieClick === 'function') {
            stage.hooks.onCupDieClick(cupDie.index);
          }
        }
        return;
      }
      if (stage.uiMode === 'custom') {
        if (this.grabPoolDie(event)) event.preventDefault();
        else if (this.startPoolGroupGrab(event)) event.preventDefault();
      } else if (this.grabDie(event)) {
        event.preventDefault();
      }
    }

    onPointerMove(event) {
      const stage = this.stage;
      const drag = this.drag;
      const pool = stage.pool;
      const dom = stage.dom;
      if (this.cupDrag && this.cupDrag.active) {
        if (event.pointerId !== this.cupDrag.pointerId) return;
        event.preventDefault();
        if (!this.pointerOnPlane(event.clientX, event.clientY, this.cupDrag.planeY, this.hitPoint)) return;
        const tx = this.hitPoint.x + this.cupDrag.offsetX;
        const tz = this.hitPoint.z + this.cupDrag.offsetZ;
        if (stage.cup) stage.cup.setDragTarget(tx, tz);
        return;
      }
      if (drag.active) {
        if (event.pointerId !== drag.pointerId) return;
        event.preventDefault();
        if (drag.kind === 'group') {
          if (!this.pointerOnPlane(event.clientX, event.clientY, drag.groupPlaneY, this.hitPoint)) return;
          const nowMs = performance.now();
          const tx = clamp(this.hitPoint.x, drag.groupMinX, drag.groupMaxX);
          const tz = clamp(this.hitPoint.z, drag.groupMinZ, drag.groupMaxZ);
          drag.target.x = tx;
          drag.target.z = tz;
          drag.groupCurX = tx;
          drag.groupCurZ = tz;
          this.pushDragSample(tx, tz, nowMs);
          return;
        }
        const actor = this.getDragActor();
        if (!actor) return;
        if (!this.pointerOnPlane(event.clientX, event.clientY, actor.inradius + stage.consts.LIFT, this.hitPoint)) return;
        const nowMs = performance.now();
        const margin = actor.R * 0.58;
        const tx = clamp(this.hitPoint.x + drag.offsetX, -(stage.bounds.x - margin), stage.bounds.x - margin);
        const tz = clamp(this.hitPoint.z + drag.offsetZ, -(stage.bounds.z - margin), stage.bounds.z - margin);
        drag.target.x = tx;
        drag.target.z = tz;
        this.pushDragSample(tx, tz, nowMs);
        return;
      }
      const locked = stage.isRerollLocked();
      if (stage.uiMode === 'cup') {
        const animating = stage.cup && stage.cup.isAnimating && stage.cup.isAnimating();
        const canAct = !locked && !animating;
        if (stage.cup && canAct && this.pointerHitsCup(event.clientX, event.clientY)) {
          pool.poolHoverIndex = -1;
          this.hoveringDie = false;
          dom.canvas.style.cursor = 'grab';
          return;
        }
        const d = canAct ? this.pickPoolDie(event.clientX, event.clientY) : null;
        pool.poolHoverIndex = d ? d.index : -1;
        this.hoveringDie = !!d;
        dom.canvas.style.cursor = d ? 'pointer' : 'default';
        return;
      }
      if (stage.uiMode === 'custom') {
        const d = !locked && !pool.poolRollActive ? this.pickPoolDie(event.clientX, event.clientY) : null;
        pool.poolHoverIndex = d ? d.index : -1;
        this.hoveringDie = !!d;
        const canGroupDrag = !d && !locked && !pool.poolRollActive && pool.poolDice.length > 0 &&
          pool.poolDice.every((pd) => !pd.physics.isActive() && !pd.settleAnim);
        dom.canvas.style.cursor = (d || canGroupDrag) ? 'grab' : 'default';
        return;
      }
      if (locked) {
        this.hoveringDie = false;
        dom.canvas.style.cursor = 'default';
        return;
      }
      this.hoveringDie = this.pointerHitsDie(event.clientX, event.clientY);
      dom.canvas.style.cursor = this.hoveringDie ? 'grab' : 'default';
    }

    autoThrow() {
      const stage = this.stage;
      const { SPIN_BOOST, MAX_LAUNCH_SPEED, MAX_SPIN } = stage.consts;
      const physics = stage.physics;
      const body = stage.body;
      const bounds = stage.bounds;
      if (!physics || this.drag.active || physics.isActive() || stage.settleAnim) return false;
      const R = stage.R;
      const inradius = stage.inradius;
      const margin = R * 1.0;
      const sx = body.p.x, sz = body.p.z;
      let dx = 0, dz = -1, dist = 0;
      for (let attempt = 0; attempt < 10; attempt++) {
        const tx = -bounds.x + margin + randFloat() * (2 * bounds.x - 2 * margin);
        const tz = -bounds.z + margin + randFloat() * (2 * bounds.z - 2 * margin);
        dx = tx - sx;
        dz = tz - sz;
        dist = Math.hypot(dx, dz);
        if (dist > Math.min(bounds.x, bounds.z) * 0.95) break;
      }
      if (dist < 0.3) {
        dx = 0;
        dz = sz > 0 ? -1 : 1;
        dist = Math.abs(dz);
      }

      const ux = dx / dist, uz = dz / dist;
      const jitter = (randFloat() - 0.5) * 0.08;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const speed = 4.2 + randFloat() * 1.6;
      const v = new THREE.Vector3(
        (ux * cj - uz * sj) * speed,
        3.2 + randFloat() * 0.7,
        (ux * sj + uz * cj) * speed
      );

      const p = body.p.clone();
      p.y = inradius + 0.12;
      const q = body.q.clone();

      const spinBase = 2.1 + speed * 0.82;
      const w = new THREE.Vector3(
        (v.z / R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
        (randFloat() * 2 - 1) * spinBase * 1.2,
        (-v.x / R) * 0.35 + (randFloat() * 2 - 1) * spinBase
      );
      if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
      void SPIN_BOOST;
      void MAX_LAUNCH_SPEED;
      physics.launch(p, q, v, w);
      return true;
    }

    update(dt, frameNow, elapsed) {
      const stage = this.stage;
      const drag = this.drag;
      const pool = stage.pool;
      const dom = stage.dom;
      const { LIFT, SPIN_BOOST } = stage.consts;

      if (drag.active && drag.kind === 'group') {
        // Whole pool held in the hand: every die follows the pointer with its
        // compact formation, spins on its own axis and winds up together.
        const follow = 1 - Math.exp(-dt * 26);
        const vel = this.computeDragVelocity(frameNow, 110);
        const sp = Math.hypot(vel.vx, vel.vz);
        drag.speed = sp;
        drag.speedSmoothed += (sp - drag.speedSmoothed) * Math.min(1, dt * 12);
        if (sp > 0.55) {
          const ux = vel.vx / sp;
          const uz = vel.vz / sp;
          const turn = drag.spinDirValid ? drag.spinDirX * uz - drag.spinDirZ * ux : 0;
          this.updateHeldSpinAxis(vel.vx, vel.vz, turn, dt);
          if (drag.spinDirValid) {
            const cross = drag.spinDirX * uz - drag.spinDirZ * ux;
            const dot = drag.spinDirX * ux + drag.spinDirZ * uz;
            const dTheta = Math.abs(Math.atan2(cross, dot));
            if (sp > 0.72) {
              const speedFactor = clamp(sp / 5.5, 0, 1);
              drag.spin = Math.min(1, drag.spin + (dTheta / TAU) * (0.3 + 0.5 * speedFactor));
            }
          }
          drag.spinDirX = ux;
          drag.spinDirZ = uz;
          drag.spinDirValid = true;
          drag.dirX = ux;
          drag.dirZ = uz;
        }
        if (frameNow - drag.lastMoveAt > 110) {
          drag.spin *= Math.exp(-dt * 1.25);
          if (drag.spin < 0.004) drag.spin = 0;
          drag.spinDirValid = false;
        }

        const boost = 1 + drag.spin * SPIN_BOOST;
        const heat = drag.spin;
        const gatherT = clamp((frameNow - drag.groupGatherAt) / 260, 0, 1);
        const gatherE = 1 - Math.pow(1 - gatherT, 3);
        let gx = 0, gz = 0, gr = 0, avgHold = 0;
        for (let i = 0; i < pool.poolDice.length; i++) {
          const d = pool.poolDice[i];
          const off = drag.groupOffsets[i];
          if (!off) continue;
          const hover = reducedMotion ? 0 : Math.sin(elapsed * 7.5 + off.phase) * 0.018;
          const ox = off.startOx + (off.ox - off.startOx) * gatherE;
          const oz = off.startOz + (off.oz - off.startOz) * gatherE;
          const tx = drag.target.x + ox;
          const tz = drag.target.z + oz;
          d.mesh.position.x += (tx - d.mesh.position.x) * follow;
          d.mesh.position.z += (tz - d.mesh.position.z) * follow;
          d.mesh.position.y += ((d.inradius + LIFT + hover) - d.mesh.position.y) * Math.min(1, 1 - Math.exp(-dt * 16));
          const holdSpeed = Math.min(40, (off.base + Math.min(4, drag.speedSmoothed) * 0.55) * (1 + heat * 3.7));
          off.speed = holdSpeed;
          avgHold += holdSpeed;
          off.ax = drag.holdAxisX;
          off.ay = drag.holdAxisY;
          off.az = drag.holdAxisZ;
          this._dragSpinAxis.set(off.ax, off.ay, off.az);
          this._dragSpinQuat.setFromAxisAngle(this._dragSpinAxis, holdSpeed * dt);
          d.mesh.quaternion.premultiply(this._dragSpinQuat).normalize();
          d.physics.body.p.copy(d.mesh.position);
          d.physics.body.q.copy(d.mesh.quaternion);
          gx += d.mesh.position.x;
          gz += d.mesh.position.z;
        }
        if (pool.poolDice.length) {
          gx /= pool.poolDice.length;
          gz /= pool.poolDice.length;
          drag.holdSpeed = avgHold / pool.poolDice.length;
        }
        for (const d of pool.poolDice) gr = Math.max(gr, Math.hypot(d.mesh.position.x - gx, d.mesh.position.z - gz) + d.R * 1.03);

        const spinPct = Math.round(drag.spin * 100);
        if (spinPct !== this.lastSpinPct) {
          dom.spinFill.style.width = spinPct + '%';
          this.lastSpinPct = spinPct;
        }
        const spinTenths = Math.round(boost * 10);
        if (spinTenths !== this.lastSpinTenths) {
          dom.spinMult.textContent = '×' + (spinTenths / 10).toFixed(1);
          this.lastSpinTenths = spinTenths;
        }

        stage.ringMesh.visible = false;
        stage.ringMaterial.opacity = 0;
        stage.groupRingMesh.visible = true;
        stage.groupRingMesh.position.set(gx, 0.024, gz);
        const rPulse = reducedMotion ? 1 : 1 + 0.018 * Math.sin(elapsed * 7);
        const rScale = (gr * 1.02 + heat * 0.08) * rPulse;
        stage.groupRingMesh.scale.set(
          Math.min(rScale, stage.bounds.x * 0.95),
          Math.min(rScale, stage.bounds.z * 0.93),
          1
        );
        stage.groupRingMaterial.opacity += ((0.17 + 0.3 * heat) - stage.groupRingMaterial.opacity) * Math.min(1, dt * 14);
        stage.groupRingMaterial.color.setRGB(1.0, 0.7 + 0.2 * heat, 0.38 + 0.28 * heat);

        const power = clamp((drag.speedSmoothed / 9.0) * 0.8 + heat * 0.62, 0, 1);
        if (drag.speedSmoothed > 0.8 || drag.spin > 0.025) {
          stage.aimGroup.visible = true;
          stage.aimGroup.position.set(gx, 0.03, gz);
          stage.aimGroup.rotation.y = Math.atan2(-drag.dirZ, drag.dirX);
          stage.aimMesh.scale.setScalar(Math.max(0.5, (gr + 0.42) / 2.2) * (1 + 0.1 * power));
          stage.aimMaterial.opacity += ((0.3 + 0.6 * power) - stage.aimMaterial.opacity) * Math.min(1, dt * 16);
          stage.aimMaterial.color.setRGB(1.0, 0.79 + 0.13 * heat, 0.49 + 0.23 * heat);
        } else {
          stage.aimMaterial.opacity += (0 - stage.aimMaterial.opacity) * Math.min(1, dt * 14);
          if (stage.aimMaterial.opacity < 0.012) stage.aimGroup.visible = false;
        }
      } else if (drag.active) {
        const actor = this.getDragActor();
        if (actor) {
          const aMesh = actor.mesh;
          const aBody = actor.body;
          const aR = actor.R;
          const aIn = actor.inradius;
          const follow = 1 - Math.exp(-dt * 26);
          const hover = reducedMotion ? 0 : Math.sin(elapsed * 7.5) * 0.018;
          aMesh.position.x += (drag.target.x - aMesh.position.x) * follow;
          aMesh.position.z += (drag.target.z - aMesh.position.z) * follow;
          aMesh.position.y += ((aIn + LIFT + hover) - aMesh.position.y) * Math.min(1, 1 - Math.exp(-dt * 16));
          aBody.p.copy(aMesh.position);
          aBody.q.copy(aMesh.quaternion);

          // Smoothed velocity for the aim arrow and whirl charge.
          const vel = this.computeDragVelocity(frameNow, 110);
          const sp = Math.hypot(vel.vx, vel.vz);
          drag.speed = sp;
          drag.speedSmoothed += (sp - drag.speedSmoothed) * Math.min(1, dt * 12);
          if (sp > 0.55) {
            const ux = vel.vx / sp;
            const uz = vel.vz / sp;
            const turn = drag.spinDirValid ? drag.spinDirX * uz - drag.spinDirZ * ux : 0;
            this.updateHeldSpinAxis(vel.vx, vel.vz, turn, dt);
            if (drag.spinDirValid) {
              const cross = drag.spinDirX * uz - drag.spinDirZ * ux;
              const dot = drag.spinDirX * ux + drag.spinDirZ * uz;
              const dTheta = Math.abs(Math.atan2(cross, dot));
              if (sp > 0.72) {
                const speedFactor = clamp(sp / 5.5, 0, 1);
                drag.spin = Math.min(1, drag.spin + (dTheta / TAU) * (0.3 + 0.5 * speedFactor));
              }
            }
            drag.spinDirX = ux;
            drag.spinDirZ = uz;
            drag.spinDirValid = true;
            drag.dirX = ux;
            drag.dirZ = uz;
          }
          if (frameNow - drag.lastMoveAt > 110) {
            drag.spin *= Math.exp(-dt * 1.25);
            if (drag.spin < 0.004) drag.spin = 0;
            drag.spinDirValid = false;
          }

          const boost = 1 + drag.spin * SPIN_BOOST;
          const heat = drag.spin;

          // Self-spin in the hand from the very first moment; circling/dragging
          // charges it up further. Rotation is copied to the physics body so
          // the release continues from the visible orientation + momentum.
          const holdSpeed = Math.min(40, (drag.holdBase + Math.min(4, drag.speedSmoothed) * 0.55) * (1 + heat * 3.7));
          drag.holdSpeed = holdSpeed;
          this._dragSpinAxis.set(drag.holdAxisX, drag.holdAxisY, drag.holdAxisZ);
          this._dragSpinQuat.setFromAxisAngle(this._dragSpinAxis, holdSpeed * dt);
          aMesh.quaternion.premultiply(this._dragSpinQuat).normalize();
          aBody.q.copy(aMesh.quaternion);

          const spinPct = Math.round(drag.spin * 100);
          if (spinPct !== this.lastSpinPct) {
            dom.spinFill.style.width = spinPct + '%';
            this.lastSpinPct = spinPct;
          }
          const spinTenths = Math.round(boost * 10);
          if (spinTenths !== this.lastSpinTenths) {
            dom.spinMult.textContent = '×' + (spinTenths / 10).toFixed(1);
            this.lastSpinTenths = spinTenths;
          }

          stage.ringMesh.visible = true;
          stage.ringMesh.position.set(aMesh.position.x, 0.022, aMesh.position.z);
          stage.ringMesh.scale.setScalar(aR * (1.04 + heat * 0.05 + (reducedMotion ? 0 : 0.025 * Math.sin(elapsed * 8))));
          stage.ringMaterial.opacity += ((0.66 + 0.27 * heat) - stage.ringMaterial.opacity) * Math.min(1, dt * 14);

          const power = clamp((drag.speedSmoothed / 9.0) * 0.8 + heat * 0.62, 0, 1);
          if (drag.speedSmoothed > 0.8 || drag.spin > 0.025) {
            stage.aimGroup.visible = true;
            stage.aimGroup.position.set(aMesh.position.x, 0.03, aMesh.position.z);
            stage.aimGroup.rotation.y = Math.atan2(-drag.dirZ, drag.dirX);
            stage.aimMesh.scale.setScalar(aR * (0.95 + 0.9 * power + heat * 0.08));
            stage.aimMaterial.opacity += ((0.36 + 0.58 * power) - stage.aimMaterial.opacity) * Math.min(1, dt * 16);
            stage.aimMaterial.color.setRGB(1.0, 0.79 + 0.13 * heat, 0.49 + 0.23 * heat);
          } else {
            stage.aimMaterial.opacity += (0 - stage.aimMaterial.opacity) * Math.min(1, dt * 14);
            if (stage.aimMaterial.opacity < 0.012) stage.aimGroup.visible = false;
          }
        }
      }
    }
  }

  Arcana.DragController = DragController;
})(window);
