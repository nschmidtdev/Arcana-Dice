/*
 * Arcana Dice Tray – transparent result image export (dice only, WebP/PNG).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const { clamp } = Arcana.Rules;

  class ResultExporter {
    constructor(stage) {
      this.stage = stage;
      this.exportGroup = null;
      this.exportMesh = null;
      this.exportMaterial = null;
      this.exportCamera = null;
    }

    getExportDice() {
      const stage = this.stage;
      if (stage.uiMode === 'custom' || stage.uiMode === 'cup') {
        return stage.pool.poolDice.map((d) => ({ asset: d.asset, q: d.physics.body.q.clone() }));
      }
      return [{ asset: stage.asset, q: stage.physics.body.q.clone() }];
    }

    captureResultImage(options) {
      const stage = this.stage;
      const opts = options || {};
      const diceList = this.getExportDice();
      if (!diceList.length) return Promise.reject(new Error('Keine Würfel für den Bild-Export vorhanden.'));
      const rawSize = Number(opts.size);
      const size = Number.isFinite(rawSize) ? clamp(Math.round(rawSize), 96, 1536) : 512;
      const rawQuality = Number(opts.quality);
      const quality = Number.isFinite(rawQuality) ? clamp(rawQuality, 0.3, 1) : 0.86;
      const wantsWebp = String(opts.format || 'webp').toLowerCase() !== 'png';
      const mime = wantsWebp ? 'image/webp' : 'image/png';
      const n = diceList.length;
      let cols;
      if (n <= 1) cols = 1;
      else if (n === 2) cols = 2;
      else if (n <= 4) cols = 2;
      else if (n <= 9) cols = 3;
      else cols = 4;
      const rows = Math.ceil(n / cols);
      const minCell = size >= 512 ? 160 : size >= 384 ? 128 : 100;
      const cell = n === 1 ? size : clamp(Math.max(Math.floor(size / Math.max(cols, rows)), minCell), 96, 512);
      const outW = cell * cols;
      const outH = cell * rows;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d');
      outCtx.clearRect(0, 0, outW, outH);

      if (!this.exportGroup) {
        this.exportGroup = new THREE.Group();
        this.exportGroup.visible = false;
        this.exportMaterial = new THREE.MeshPhysicalMaterial({
          sheen: 0.3,
          sheenColor: new THREE.Color(0xffad63),
          sheenRoughness: 0.55
        });
        this.exportMesh = new THREE.Mesh(stage.catalog.assets.d20.geometry, this.exportMaterial);
        this.exportMesh.castShadow = false;
        this.exportMesh.receiveShadow = false;
        this.exportMesh.frustumCulled = false;
        this.exportGroup.add(this.exportMesh);
        stage.scene.add(this.exportGroup);
        this.exportCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
        this.exportCamera.userData.tilt = THREE.MathUtils.degToRad(25);
      }
      const tilt = this.exportCamera.userData.tilt;
      const cT = Math.cos(tilt);
      const sT = Math.sin(tilt);
      const prevVis = stage.scene.children.map((child) => child.visible);
      const prevDpr = stage.renderer.getPixelRatio();
      const prevSize = stage.renderer.getSize(new THREE.Vector2());
      const prevClear = stage.renderer.getClearColor(new THREE.Color());
      const prevClearAlpha = stage.renderer.getClearAlpha();
      const _v = new THREE.Vector3();
      const _center = new THREE.Vector3();
      try {
        stage.renderer.setPixelRatio(1);
        stage.renderer.setSize(cell, cell, false);
        stage.renderer.setClearColor(0x000000, 0);
        stage.scene.children.forEach((child) => {
          child.visible = child === this.exportGroup || child.isLight === true || child === stage.keyLight.target;
        });
        this.exportGroup.visible = true;
        for (let i = 0; i < diceList.length; i++) {
          const entry = diceList[i];
          this.exportMesh.geometry = entry.asset.geometry;
          this.exportMesh.quaternion.copy(entry.q).normalize();
          this.exportMesh.position.set(0, 0, 0);
          this.exportMesh.visible = true;
          this.exportMaterial.map = entry.asset.texture;
          stage.tuneDieMaterial(this.exportMaterial, entry.asset.anchors);
          this.exportMaterial.needsUpdate = true;

          // Tight framing in camera space for a crisp, evenly padded tile.
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          const verts = entry.asset.vertices;
          for (let vi = 0; vi < verts.length; vi++) {
            _v.copy(verts[vi]).applyQuaternion(this.exportMesh.quaternion);
            const px = _v.x;
            const py = _v.y * sT - _v.z * cT;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          const cx = (minX + maxX) * 0.5;
          const cy = (minY + maxY) * 0.5;
          const half = Math.max(maxX - minX, maxY - minY) * 0.5 * 1.12;
          _center.set(cx, cy * sT, -cy * cT);
          this.exportCamera.left = -half;
          this.exportCamera.right = half;
          this.exportCamera.top = half;
          this.exportCamera.bottom = -half;
          this.exportCamera.position.set(_center.x, _center.y + cT * 20, _center.z + sT * 20);
          this.exportCamera.up.set(0, 1, 0);
          this.exportCamera.lookAt(_center);
          this.exportCamera.updateProjectionMatrix();
          this.exportCamera.updateMatrixWorld();
          stage.renderer.render(stage.scene, this.exportCamera);

          const col = i % cols;
          const row = Math.floor(i / cols);
          outCtx.drawImage(stage.renderer.domElement, 0, 0, cell, cell, col * cell, row * cell, cell, cell);
        }
      } finally {
        stage.scene.children.forEach((child, i) => { child.visible = prevVis[i]; });
        this.exportGroup.visible = false;
        stage.renderer.setPixelRatio(prevDpr);
        stage.renderer.setSize(prevSize.x, prevSize.y, false);
        stage.renderer.setClearColor(prevClear, prevClearAlpha);
        stage.renderer.render(stage.scene, stage.camera);
      }

      return new Promise((resolve, reject) => {
        outCanvas.toBlob((blob) => {
          if (!blob) { reject(new Error('Bild konnte nicht erzeugt werden.')); return; }
          const mimeOut = blob.type || mime;
          const finalFormat = /webp/i.test(mimeOut) ? 'webp' : 'png';
          const finish = (dataUrl) => resolve({
            blob,
            dataUrl,
            width: outW,
            height: outH,
            mime: mimeOut,
            format: finalFormat,
            bytes: blob.size,
            cols,
            rows,
            cellSize: cell,
            diceCount: n
          });
          const reader = new FileReader();
          reader.onload = () => finish(String(reader.result || ''));
          reader.onerror = () => finish('');
          reader.readAsDataURL(blob);
        }, mime, wantsWebp ? quality : undefined);
      });
    }
  }

  Arcana.ResultExporter = ResultExporter;
})(window);
