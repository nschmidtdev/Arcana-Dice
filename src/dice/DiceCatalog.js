/*
 * Arcana Dice Tray – polyhedral dice catalog: geometry, face numbering and textures.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { DICE, DICE_ORDER, clamp } = Rules;
  const { quaternionForAnchor } = Arcana.DieMath;

  class DiceCatalog {
    constructor(renderer) {
      this.renderer = renderer;
      this.envTexture = this.createEnvTexture(renderer);
      this.assets = {};
      DICE_ORDER.forEach((type) => { this.assets[type] = this.createDieAsset(DICE[type]); });
    }

    createEnvTexture() {
      const renderer = this.renderer;
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#16121f');
      grad.addColorStop(0.42, '#2a1820');
      grad.addColorStop(0.6, '#5e3521');
      grad.addColorStop(0.8, '#2a1716');
      grad.addColorStop(1, '#0a070c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);

      const blobs = [
        { x: 205, y: 150, r: 185, c: 'rgba(255, 228, 194, 0.96)' },
        { x: 780, y: 118, r: 155, c: 'rgba(152, 170, 255, 0.72)' },
        { x: 560, y: 350, r: 235, c: 'rgba(255, 148, 76, 0.46)' },
        { x: 955, y: 305, r: 140, c: 'rgba(255, 208, 152, 0.5)' },
        { x: 60, y: 330, r: 150, c: 'rgba(122, 72, 190, 0.34)' }
      ];
      blobs.forEach((b) => {
        const rg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        rg.addColorStop(0, b.c);
        rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rg;
        ctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      });

      const tex = new THREE.CanvasTexture(canvas);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(tex);
      tex.dispose();
      pmrem.dispose();
      return envRT.texture;
    }

    createSparkTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.22, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    /* Turn a triangulated Three geometry into unique vertices + flat polygon groups. */
    extractPolygons(rawGeometry) {
      const g = rawGeometry.index ? rawGeometry.toNonIndexed() : rawGeometry;
      const pos = g.attributes.position;
      const vertices = [];
      const vmap = new Map();
      const planes = [];
      const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
      const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), cen = new THREE.Vector3();

      const getId = (p) => {
        const key = `${Math.round(p.x * 1e4)}|${Math.round(p.y * 1e4)}|${Math.round(p.z * 1e4)}`;
        let id = vmap.get(key);
        if (id === undefined) {
          id = vertices.length;
          vertices.push(p.clone());
          vmap.set(key, id);
        }
        return id;
      };

      for (let t = 0; t < pos.count; t += 3) {
        p0.fromBufferAttribute(pos, t);
        p1.fromBufferAttribute(pos, t + 1);
        p2.fromBufferAttribute(pos, t + 2);
        e1.subVectors(p1, p0);
        e2.subVectors(p2, p0);
        n.crossVectors(e1, e2);
        if (n.lengthSq() < 1e-12) continue;
        n.normalize();
        cen.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3);
        if (n.dot(cen) < 0) n.negate();
        const d = n.dot(p0);

        let grp = null;
        for (const q of planes) {
          if (q.n.dot(n) > 0.9995 && Math.abs(q.d - d) < 0.002) { grp = q; break; }
        }
        if (!grp) {
          grp = { n: n.clone(), d, ids: new Set() };
          planes.push(grp);
        }
        grp.ids.add(getId(p0));
        grp.ids.add(getId(p1));
        grp.ids.add(getId(p2));
      }

      if (rawGeometry.dispose) rawGeometry.dispose();
      return { vertices, rawPolygons: planes.map((pl) => Array.from(pl.ids)) };
    }

    /* Compute centroid, outward normal and a CCW vertex order for each polygon. */
    finalizePolygons(vertices, rawPolygons) {
      return rawPolygons.map((rawIds) => {
        const ids = rawIds.slice();
        const centroid = new THREE.Vector3();
        ids.forEach((id) => centroid.add(vertices[id]));
        centroid.multiplyScalar(1 / ids.length);

        // Robust plane normal from the largest non-collinear triple (vertex order
        // is not known yet – merged triangles may arrive as a bow-tie order).
        const n = new THREE.Vector3();
        {
          const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), cand = new THREE.Vector3();
          let bestLen = 0;
          for (let i = 1; i < ids.length; i++) {
            t1.copy(vertices[ids[i]]).sub(vertices[ids[0]]);
            for (let j = i + 1; j < ids.length; j++) {
              t2.copy(vertices[ids[j]]).sub(vertices[ids[0]]);
              cand.crossVectors(t1, t2);
              const len = cand.lengthSq();
              if (len > bestLen) { bestLen = len; n.copy(cand); }
            }
          }
        }
        if (n.lengthSq() < 1e-12) throw new Error('Degenerate die face');
        n.normalize();
        if (n.dot(centroid) < 0) n.negate();

        const ex = vertices[ids[0]].clone().sub(centroid);
        ex.addScaledVector(n, -ex.dot(n));
        if (ex.lengthSq() < 1e-10) throw new Error('Degenerate die face');
        ex.normalize();
        const ey = new THREE.Vector3().crossVectors(n, ex).normalize();
        const tmp = new THREE.Vector3();
        ids.sort((a, b) => {
          tmp.copy(vertices[a]).sub(centroid);
          const aa = Math.atan2(tmp.dot(ey), tmp.dot(ex));
          tmp.copy(vertices[b]).sub(centroid);
          const bb = Math.atan2(tmp.dot(ey), tmp.dot(ex));
          return aa - bb;
        });

        return {
          ids,
          verts: ids.map((id) => vertices[id]),
          centroid,
          n,
          number: null,
          value: null,
          label: ''
        };
      });
    }

    /* Pentagonal trapezohedron (W10 / percentile W100), dual of a pentagonal antiprism. */
    createTrapezohedron(R) {
      const h = 0.8, rr = 1, n = 5;
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
      const dualOfPlane = (p0, p1, p2) => {
        let nn = norm(cross(sub(p1, p0), sub(p2, p0)));
        let d = dot(nn, p0);
        if (d < 0) { nn = nn.map((v) => -v); d = -d; }
        return nn.map((v) => v / d);
      };

      const U = [], L = [];
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        U.push([rr * Math.cos(a), h, rr * Math.sin(a)]);
        const b = a + Math.PI / n;
        L.push([rr * Math.cos(b), -h, rr * Math.sin(b)]);
      }

      const T = [0, 1 / h, 0], Bpole = [0, -1 / h, 0];
      const A = [], B = [];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        A.push(dualOfPlane(U[i], U[j], L[i]));
        B.push(dualOfPlane(L[i], L[j], U[j]));
      }

      const raw = [T, ...A, Bpole, ...B];
      const center = [0, 0, 0];
      raw.forEach((p) => { center[0] += p[0] / raw.length; center[1] += p[1] / raw.length; center[2] += p[2] / raw.length; });
      let maxR = 0;
      raw.forEach((p) => { maxR = Math.max(maxR, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])); });
      const scale = R / maxR;
      const vertices = raw.map((p) => new THREE.Vector3((p[0] - center[0]) * scale, (p[1] - center[1]) * scale, (p[2] - center[2]) * scale));

      const rawPolygons = [];
      for (let i = 0; i < n; i++) {
        const im = (i + 4) % 5;
        rawPolygons.push([0, 1 + i, 7 + im, 1 + im]);       // top-pole kites
      }
      for (let i = 0; i < n; i++) {
        const im = (i + 4) % 5;
        rawPolygons.push([6, 7 + i, 1 + i, 7 + im]);        // bottom-pole kites
      }
      return { vertices, rawPolygons };
    }

    /*
     * A true 100-sided convex die: take 52 well-spread points on a sphere,
     * build their convex hull (a simplicial polyhedron has 2·52 − 4 = 100
     * triangular faces) and number those 100 faces 1–100.
     */
    createHundredSided(R) {
      const N = 52;
      const pts = [];
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < N; i++) {
        const y0 = 1 - ((i + 0.5) / N) * 2;
        let theta = i * golden;
        // Tiny deterministic perturbation: guarantees general position (no coplanar quadruples).
        const j1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
        const j2 = Math.sin(i * 78.233 + 1.732) * 24634.6345;
        theta += ((j1 - Math.floor(j1)) - 0.5) * 0.06;
        let y = y0 + ((j2 - Math.floor(j2)) - 0.5) * 0.02;
        y = clamp(y, -0.992, 0.992);
        const rr = Math.sqrt(Math.max(0, 1 - y * y));
        pts.push(new THREE.Vector3(Math.cos(theta) * rr * R, y * R, Math.sin(theta) * rr * R));
      }

      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
      const EPS = 1e-7 * R;
      const rawPolygons = [];
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          for (let k = j + 1; k < N; k++) {
            a.copy(pts[i]); b.copy(pts[j]); c.copy(pts[k]);
            ab.subVectors(b, a);
            ac.subVectors(c, a);
            n.crossVectors(ab, ac);
            const len = n.length();
            if (len < 1e-9) continue;
            n.multiplyScalar(1 / len);
            const d = n.dot(a);
            let pos = 0, neg = 0;
            for (let m = 0; m < N; m++) {
              if (m === i || m === j || m === k) continue;
              const side = n.dot(pts[m]) - d;
              if (side > EPS) pos++;
              else if (side < -EPS) { neg++; if (pos) break; }
            }
            if (pos && neg) continue;
            rawPolygons.push([i, j, k]);
          }
        }
      }
      if (rawPolygons.length !== 100) {
        console.warn(`W100 convex hull: expected 100 faces, got ${rawPolygons.length}`);
      }
      return { vertices: pts, rawPolygons };
    }

    faceAdjacent(f, g) {
      let shared = 0;
      for (const id of f.ids) {
        if (g.ids.includes(id)) shared++;
      }
      return shared >= 2;
    }

    oppositeFaceIndex(faces, index) {
      const n = faces[index].n;
      let best = -1;
      let bestDot = Infinity;
      for (let i = 0; i < faces.length; i++) {
        if (i === index) continue;
        const d = n.dot(faces[i].n);
        if (d < bestDot) { bestDot = d; best = i; }
      }
      return best;
    }

    topFaceIndex(faces) {
      let best = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < faces.length; i++) {
        const n = faces[i].n;
        const score = n.y * 10 + n.z * 0.01 + n.x * 0.0001;
        if (score > bestScore) { bestScore = score; best = i; }
      }
      return best;
    }

    tangentBasis(n) {
      const e1 = new THREE.Vector3(1, 0, 0);
      if (Math.abs(n.x) > 0.85) e1.set(0, 1, 0);
      if (Math.abs(n.y) > 0.85) e1.set(0, 0, 1);
      e1.addScaledVector(n, -e1.dot(n)).normalize();
      const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
      return { e1, e2 };
    }

    // Ring of faces around a face, in clockwise order as seen from outside.
    sortFacesClockwise(faces, centerIndex, indices) {
      const center = faces[centerIndex];
      const { e1, e2 } = this.tangentBasis(center.n);
      const d = new THREE.Vector3();
      return indices.slice().sort((a, b) => {
        d.copy(faces[a].centroid).sub(center.centroid);
        const aa = -Math.atan2(d.dot(e2), d.dot(e1));
        d.copy(faces[b].centroid).sub(center.centroid);
        const bb = -Math.atan2(d.dot(e2), d.dot(e1));
        return ((aa % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - ((bb % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      });
    }

    /*
     * Conventional layouts of real tabletop dice:
     *  - D6: opposite faces sum to 7, 1-2-3 share a corner right-handed.
     *  - D8: opposite faces sum to 9, even/odd split with balanced vertices
     *        (vertex sums 10/16/18/18/20/26 like leading manufacturers).
     *  - D10: odds on one pole, evens on the other, opposite faces sum to 11.
     *  - D12: opposite faces sum to 13; 1 is surrounded clockwise by 4,6,5,10,2.
     *  - D20: opposite faces sum to 21; 20 sits in the even hemisphere and the
     *         clockwise ring around 20 is 2,18,4,14,6,16,8,10,12.
     */
    assignStandardNumbers(faces, type) {
      if (type === 'd6') {
        this.assignFaceNumbers(faces, type);
        return;
      }

      if (type === 'd8') {
        const center = this.topFaceIndex(faces);
        const opp = this.oppositeFaceIndex(faces, center);
        this.applyFaceNumber(faces[center], 8, type);
        this.applyFaceNumber(faces[opp], 1, type);
        const neighbors = [];
        for (let i = 0; i < faces.length; i++) {
          if (i === center || i === opp) continue;
          if (this.faceAdjacent(faces[center], faces[i])) neighbors.push(i);
        }
        const ring = this.sortFacesClockwise(faces, center, neighbors);
        const ringValues = [2, 6, 5];
        ring.forEach((idx, k) => {
          const v = ringValues[k % ringValues.length];
          const o = this.oppositeFaceIndex(faces, idx);
          this.applyFaceNumber(faces[idx], v, type);
          this.applyFaceNumber(faces[o], 9 - v, type);
        });
        return;
      }

      if (type === 'd10') {
        const upper = [];
        for (let i = 0; i < faces.length; i++) {
          if (faces[i].n.y > 0) upper.push(i);
        }
        // Clockwise around the +Y pole: (x, z) with tangent basis (+X, +Z -> clockwise = atan2(z, x)).
        upper.sort((a, b) => {
          const ca = faces[a].centroid, cb = faces[b].centroid;
          const aa = Math.atan2(ca.z, ca.x);
          const bb = Math.atan2(cb.z, cb.x);
          return ((aa % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - ((bb % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        });
        const oddValues = [1, 3, 5, 7, 9];
        upper.forEach((idx, k) => {
          const v = oddValues[k % oddValues.length];
          const o = this.oppositeFaceIndex(faces, idx);
          this.applyFaceNumber(faces[idx], v, type);
          this.applyFaceNumber(faces[o], 11 - v, type);
        });
        return;
      }

      if (type === 'd12') {
        const center = this.topFaceIndex(faces);
        this.applyFaceNumber(faces[center], 1, type);
        const neighbors = [];
        for (let i = 0; i < faces.length; i++) {
          if (i !== center && this.faceAdjacent(faces[center], faces[i])) neighbors.push(i);
        }
        const ring = this.sortFacesClockwise(faces, center, neighbors);
        const ringValues = [4, 6, 5, 10, 2];
        ring.forEach((idx, k) => {
          const v = ringValues[k % ringValues.length];
          const o = this.oppositeFaceIndex(faces, idx);
          this.applyFaceNumber(faces[idx], v, type);
          this.applyFaceNumber(faces[o], 13 - v, type);
        });
        const o1 = this.oppositeFaceIndex(faces, center);
        this.applyFaceNumber(faces[o1], 12, type);
        return;
      }

      if (type === 'd20') {
        const center = this.topFaceIndex(faces);
        const opp = this.oppositeFaceIndex(faces, center);
        // BFS face distances (0 = top, 1 = edge neighbors, 2 = second ring, 3+ = lower hemisphere).
        const dist = new Array(faces.length).fill(Infinity);
        dist[center] = 0;
        const queue = [center];
        while (queue.length) {
          const cur = queue.shift();
          for (let i = 0; i < faces.length; i++) {
            if (dist[i] !== Infinity) continue;
            if (this.faceAdjacent(faces[cur], faces[i])) {
              dist[i] = dist[cur] + 1;
              queue.push(i);
            }
          }
        }
        const ring = [];
        for (let i = 0; i < faces.length; i++) {
          if (i !== center && dist[i] <= 2) ring.push(i);
        }
        let ordered = this.sortFacesClockwise(faces, center, ring);
        // Start on a direct neighbor so the 3 edge-neighbors land at 2, 14 and 8.
        const startAt = ordered.findIndex((idx) => dist[idx] === 1);
        if (startAt > 0) ordered = ordered.slice(startAt).concat(ordered.slice(0, startAt));
        const ringValues = [2, 18, 4, 14, 6, 16, 8, 10, 12];
        this.applyFaceNumber(faces[center], 20, type);
        this.applyFaceNumber(faces[opp], 1, type);
        ordered.forEach((idx, k) => {
          const v = ringValues[k % ringValues.length];
          const o = this.oppositeFaceIndex(faces, idx);
          this.applyFaceNumber(faces[idx], v, type);
          this.applyFaceNumber(faces[o], 21 - v, type);
        });
        return;
      }

      this.assignFaceNumbers(faces, type);
    }

    /* Pair each W100 face with the face pointing most nearly opposite it. */
    assignHundredNumbers(faces) {
      const F = faces.length;
      const used = new Array(F).fill(false);
      let low = 1;
      for (let i = 0; i < F; i++) {
        if (used[i]) continue;
        let best = -1;
        let bestDot = 2;
        for (let j = 0; j < F; j++) {
          if (i === j || used[j]) continue;
          const dd = faces[i].n.dot(faces[j].n);
          if (dd < bestDot) { bestDot = dd; best = j; }
        }
        used[i] = true;
        this.applyFaceNumber(faces[i], low, 'd100');
        if (best !== -1) {
          used[best] = true;
          this.applyFaceNumber(faces[best], F + 1 - low, 'd100');
        }
        low++;
      }
    }

    assignFaceNumbers(faces, type) {
      const F = faces.length;
      const used = new Array(F).fill(false);
      let low = 1;
      for (let i = 0; i < F; i++) {
        if (used[i]) continue;
        let best = -1;
        let bestDot = 2;
        for (let j = 0; j < F; j++) {
          if (i === j || used[j]) continue;
          const dd = faces[i].n.dot(faces[j].n);
          if (dd < bestDot) { bestDot = dd; best = j; }
        }
        if (best === -1 || bestDot > -0.999) throw new Error(`No parallel opposite face for ${type}`);
        used[i] = true;
        used[best] = true;
        const high = F + 1 - low;
        this.applyFaceNumber(faces[i], low, type);
        this.applyFaceNumber(faces[best], high, type);
        low++;
      }
    }

    applyFaceNumber(face, num) {
      face.number = num;
      face.value = num;
      face.label = String(num);
    }

    /* Which way should the number on this face point? */
    pickFaceUp(type, face) {
      const c = face.centroid;
      const dirTo = (p) => {
        const u = p.clone().sub(c);
        u.addScaledVector(face.n, -u.dot(face.n));
        return u.lengthSq() > 1e-9 ? u.normalize() : null;
      };

      if (type === 'd6') {
        // Flat-top square: up toward the midpoint of an edge.
        const mid = face.verts[0].clone().add(face.verts[1]).multiplyScalar(0.5);
        const u = dirTo(mid);
        if (u) return u;
      }

      if (type === 'd10') {
        // Kite: up toward its pole vertex (largest |y| in canonical coordinates).
        let best = face.verts[0];
        let bestAbsY = Math.abs(best.y);
        for (const p of face.verts) {
          const ay = Math.abs(p.y);
          if (ay > bestAbsY) { bestAbsY = ay; best = p; }
        }
        const u = dirTo(best);
        if (u) return u;
      }

      // Triangles and pentagons: point one corner up.
      for (const p of face.verts) {
        const u = dirTo(p);
        if (u) return u;
      }
      const fallback = new THREE.Vector3(0, 1, 0).addScaledVector(face.n, -face.n.y);
      return fallback.lengthSq() > 1e-9 ? fallback.normalize() : new THREE.Vector3(0, 0, 1);
    }

    drawDieLabel(ctx, text, x, y, fontSize, underline) {
      ctx.save();
      ctx.font = `700 ${Math.round(fontSize)}px "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      const numGrad = ctx.createLinearGradient(0, y - fontSize * 0.46, 0, y + fontSize * 0.46);
      numGrad.addColorStop(0, '#fff7e3');
      numGrad.addColorStop(0.48, '#f5dfb2');
      numGrad.addColorStop(1, '#d6a45f');

      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = Math.max(4, fontSize * 0.1);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(2, fontSize * 0.05);
      ctx.fillStyle = numGrad;
      ctx.fillText(text, x, y + fontSize * 0.015);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      if (underline) {
        ctx.strokeStyle = 'rgba(245, 223, 178, 0.9)';
        ctx.lineWidth = Math.max(2.5, fontSize * 0.05);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - fontSize * 0.2, y + fontSize * 0.57);
        ctx.lineTo(x + fontSize * 0.2, y + fontSize * 0.57);
        ctx.stroke();
      }
      ctx.restore();
    }

    /*
     * Draws one atlas cell per face: gold bevel rim, deep wine gradient face,
     * cream/gold numbers. W4 carries corner numbers (read at the top vertex).
     */
    buildDiceAtlas(type, faces, vertices, vertexLabels) {
      const renderer = this.renderer;
      const dense = faces.length > 40;
      const CELL = dense ? 204.8 : 512; // 10 × 10 cells → a 2048² atlas for the W100
      const COLS = dense ? 10 : 4;
      const ROWS = Math.ceil(faces.length / COLS);
      const atlasW = CELL * COLS;
      const atlasH = CELL * ROWS;
      const fill = dense ? 0.88 : 0.86;
      const S = CELL / 512;

      let maxR = 0;
      faces.forEach((face) => {
        face.verts.forEach((v) => { maxR = Math.max(maxR, v.distanceTo(face.centroid)); });
      });
      const pxPerUnit = (CELL * fill * 0.5) / maxR;

      const atlas = document.createElement('canvas');
      atlas.width = atlasW;
      atlas.height = atlasH;
      const ctx = atlas.getContext('2d');
      ctx.fillStyle = '#1b080d';
      ctx.fillRect(0, 0, atlasW, atlasH);

      faces.forEach((face, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const cx = col * CELL + CELL / 2;
        const cy = row * CELL + CELL / 2;

        const pts = face.verts.map((v) => {
          const d = v.clone().sub(face.centroid);
          const lx = d.dot(face.right);
          const ly = d.dot(face.up);
          return {
            x: cx + lx * pxPerUnit,
            y: cy - ly * pxPerUnit,
            u: (cx + lx * pxPerUnit) / atlasW,
            v: 1 - (cy - ly * pxPerUnit) / atlasH,
            lx,
            ly
          };
        });
        face.uvs = pts.map((p) => ({ u: p.u, v: p.v, x: p.x, y: p.y }));

        // Bright bevel rim.
        const rimGrad = ctx.createLinearGradient(cx - 160 * S, cy - 180 * S, cx + 160 * S, cy + 180 * S);
        rimGrad.addColorStop(0, '#ffe7b8');
        rimGrad.addColorStop(0.34, '#d7a15a');
        rimGrad.addColorStop(0.68, '#8e5a2c');
        rimGrad.addColorStop(1, '#f1c887');
        ctx.beginPath();
        pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = rimGrad;
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(28, 10, 10, 0.5)';
        ctx.lineWidth = Math.max(3, 9 * S);
        ctx.stroke();

        // Inner wine face.
        const innerScale = type === 'd100' ? 0.91 : 0.925;
        const inner = pts.map((p) => ({
          x: cx + (p.x - cx) * innerScale,
          y: cy + (p.y - cy) * innerScale
        }));
        const faceGrad = ctx.createRadialGradient(cx, cy - 30 * S, 12 * S, cx, cy, 225 * S);
        faceGrad.addColorStop(0, '#6b1f2d');
        faceGrad.addColorStop(0.42, '#49131e');
        faceGrad.addColorStop(0.82, '#300c15');
        faceGrad.addColorStop(1, '#200810');
        ctx.beginPath();
        inner.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = faceGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.lineWidth = Math.max(3, 10 * S);
        ctx.stroke();

        const hl = ctx.createRadialGradient(cx - 62 * S, cy - 68 * S, 0, cx - 62 * S, cy - 68 * S, 160 * S);
        hl.addColorStop(0, 'rgba(255, 195, 150, 0.11)');
        hl.addColorStop(1, 'rgba(255, 195, 150, 0)');
        ctx.beginPath();
        inner.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = hl;
        ctx.fill();

        if (type === 'd4') {
          // Corner numbers: each vertex carries its own label on every adjacent face.
          face.ids.forEach((vertexId, k) => {
            const p = pts[k];
            const tx = cx + (p.x - cx) * 0.56;
            const ty = cy + (p.y - cy) * 0.56;
            this.drawDieLabel(ctx, String(vertexLabels[vertexId]), tx, ty, 102 * S, false);
          });
          return;
        }

        // Distance from center to the nearest edge, in cell pixels.
        let minEdge = Infinity;
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k];
          const b = pts[(k + 1) % pts.length];
          const ex = b.x - a.x;
          const ey = b.y - a.y;
          const len = Math.hypot(ex, ey);
          if (len < 1e-4) continue;
          const dist = Math.abs(ex * (cy - a.y) - ey * (cx - a.x)) / len;
          if (dist < minEdge) minEdge = dist;
        }
        if (!Number.isFinite(minEdge)) minEdge = 100;

        const label = face.label;
        let fontSize = clamp(minEdge * 1.22, 50, 144);
        if (label.length >= 3) fontSize *= 0.68;
        else if (label.length === 2) fontSize *= 0.86;
        fontSize = Math.max(dense ? 34 : 46, fontSize);
        const underline = label === '6' || label === '9';
        this.drawDieLabel(ctx, label, cx, cy, fontSize, underline);
      });

      const texture = new THREE.CanvasTexture(atlas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;

      return { texture, pxPerUnit, atlasW, atlasH };
    }

    buildPolyGeometry(faces) {
      const positions = [];
      const normals = [];
      const uvs = [];
      faces.forEach((face) => {
        const count = face.uvs.length;
        for (let j = 1; j < count - 1; j++) {
          const tri = [0, j, j + 1];
          tri.forEach((k) => {
            const p = face.verts[k];
            const uv = face.uvs[k];
            positions.push(p.x, p.y, p.z);
            normals.push(face.n.x, face.n.y, face.n.z);
            uvs.push(uv.u, uv.v);
          });
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      return geo;
    }

    createDieAsset(cfg) {
      const type = cfg.id;
      const R = cfg.radius;
      let vertices, rawPolygons;

      if (type === 'd10') {
        ({ vertices, rawPolygons } = this.createTrapezohedron(R));
      } else if (type === 'd100') {
        ({ vertices, rawPolygons } = this.createHundredSided(R));
      } else {
        let raw;
        if (type === 'd4') raw = new THREE.TetrahedronGeometry(R, 0);
        else if (type === 'd6') {
          const side = (R * 2) / Math.sqrt(3);
          raw = new THREE.BoxGeometry(side, side, side);
        } else if (type === 'd8') raw = new THREE.OctahedronGeometry(R, 0);
        else if (type === 'd12') raw = new THREE.DodecahedronGeometry(R, 0);
        else raw = new THREE.IcosahedronGeometry(R, 0);
        ({ vertices, rawPolygons } = this.extractPolygons(raw));
      }

      const faces = this.finalizePolygons(vertices, rawPolygons);
      let anchors, byValue, vertexLabels = null;

      if (type === 'd4') {
        vertexLabels = [1, 4, 2, 3]; // opposite vertex pairs sum to 5
        anchors = vertices.map((v, i) => ({ dir: v.clone().normalize(), value: vertexLabels[i], face: null }));
        byValue = new Map(anchors.map((a) => [a.value, a]));
      } else if (type === 'd100') {
        this.assignHundredNumbers(faces);
      } else {
        this.assignStandardNumbers(faces, type);
      }

      faces.forEach((face) => {
        face.up = this.pickFaceUp(type, face);
        face.right = new THREE.Vector3().crossVectors(face.up, face.n).normalize();
      });

      if (type !== 'd4') {
        anchors = faces.map((face) => ({ dir: face.n.clone(), value: face.value, face }));
        byValue = new Map(anchors.map((a) => [a.value, a]));
      }

      const inradius = Math.abs(faces[0].centroid.dot(faces[0].n));
      const atlas = this.buildDiceAtlas(type, faces, vertices, vertexLabels);
      const geometry = this.buildPolyGeometry(faces);

      // Bounding-sphere hitbox for die-vs-die impacts: the typical horizontal
      // footprint of the die when resting on a face, trimmed slightly.
      let footSum = 0;
      const footV = new THREE.Vector3();
      anchors.forEach((anchor) => {
        const qa = quaternionForAnchor(anchor);
        let rMax = 0;
        for (let i = 0; i < vertices.length; i++) {
          footV.copy(vertices[i]).applyQuaternion(qa);
          rMax = Math.max(rMax, Math.hypot(footV.x, footV.z));
        }
        footSum += rMax;
      });
      const hitR = (footSum / anchors.length) * 0.94;

      return {
        type,
        cfg,
        radius: R,
        inradius,
        hitR,
        vertices,
        faces,
        anchors,
        byValue,
        geometry,
        texture: atlas.texture
      };
    }
  }

  Arcana.DiceCatalog = DiceCatalog;
})(window);
