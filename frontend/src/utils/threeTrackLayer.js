// ==============================
//  Three.js 3D Circuit & F1 Cars Custom Layer for MapLibre GL v6
// ==============================
import * as maplibregl from 'maplibre-gl';
import * as THREE from 'three';

const M_PER_LAT = 111320;
const MIN_3D_ZOOM = 12.5;

function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#131b27';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle longitudinal racing rubber grooves
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(12, 16, 24, 0.35)');
  grad.addColorStop(0.28, 'rgba(26, 35, 50, 0.25)');
  grad.addColorStop(0.5, 'rgba(10, 14, 22, 0.45)');
  grad.addColorStop(0.72, 'rgba(26, 35, 50, 0.25)');
  grad.addColorStop(1, 'rgba(12, 16, 24, 0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Fine asphalt grain
  for (let i = 0; i < 650; i += 1) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 1, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 180);
  return tex;
}

function createBoardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const bands = ['#059669', '#dc2626', '#2563eb', '#7c3aed'];
  bands.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.fillRect(idx * 32, 0, 32, 32);
  });
  ctx.fillStyle = 'rgba(8, 12, 18, 0.32)';
  ctx.fillRect(0, 0, 128, 6);
  ctx.fillRect(0, 26, 128, 6);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function toLocalMeters(lon, lat, originLon, originLat, mPerLon) {
  // +X = East, +Y = South (matches MapLibre Mercator axes with positive scale)
  return [(lon - originLon) * mPerLon, -(lat - originLat) * M_PER_LAT];
}

function dedupeAndResample(pts, minDist = 2.5, maxSeg = 6.0) {
  if (pts.length < 2) return pts;
  const deduped = [pts[0]];
  for (let i = 1; i < pts.length; i += 1) {
    const p = deduped[deduped.length - 1];
    const c = pts[i];
    if (Math.hypot(c.x - p.x, c.y - p.y) >= minDist) deduped.push(c);
  }
  if (deduped.length < 3) return deduped;

  const closed = isLoopClosed(deduped);
  const basePts = closed ? deduped.slice(0, -1) : deduped;
  if (basePts.length < 3) return deduped;

  // Compute total length to pick smooth spline sample count
  let totalLen = 0;
  for (let i = 0; i < basePts.length - (closed ? 0 : 1); i += 1) {
    const a = basePts[i];
    const b = basePts[(i + 1) % basePts.length];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const divisions = Math.max(basePts.length * 2, Math.min(1800, Math.round(totalLen / maxSeg)));
  const curve = new THREE.CatmullRomCurve3(
    basePts.map((p) => new THREE.Vector3(p.x, p.y, 0)),
    closed,
    'centripetal',
    0.45
  );
  const sampled = curve.getPoints(divisions).map((v) => ({ x: v.x, y: v.y }));
  return sampled;
}

function isLoopClosed(pts) {
  if (pts.length < 4) return false;
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.hypot(b.x - a.x, b.y - a.y) < 20;
}

function computeTrackFrame(pts, closed) {
  const n = pts.length;
  const seg = [];
  for (let i = 0; i < n; i += 1) {
    if (!closed && i === n - 1) break;
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    seg.push({ nx: -dy / len, ny: dx / len, tx: dx / len, ty: dy / len });
  }

  const normals = [];
  const turnAngles = [];
  for (let i = 0; i < n; i += 1) {
    const s0 = closed ? seg[(i - 1 + n) % n] : seg[Math.max(0, i - 1)];
    const s1 = closed ? seg[i] : seg[Math.min(seg.length - 1, i)];
    const sx = s0.nx + s1.nx;
    const sy = s0.ny + s1.ny;
    const sLen = Math.hypot(sx, sy);
    if (sLen < 1e-4) {
      normals.push({ x: s1.nx, y: s1.ny });
      turnAngles.push(0);
      continue;
    }
    const mx = sx / sLen;
    const my = sy / sLen;
    const dotN = mx * s1.nx + my * s1.ny;
    const scale = dotN > 0.45 ? Math.min(1.8, 1 / dotN) : 1.8;
    normals.push({ x: mx * scale, y: my * scale });

    const cross = s0.tx * s1.ty - s0.ty * s1.tx;
    const dotT = Math.max(-1, Math.min(1, s0.tx * s1.tx + s0.ty * s1.ty));
    turnAngles.push(Math.atan2(cross, dotT));
  }
  return { normals, turnAngles };
}

function buildRibbonGeometry(pts, normals, closed, leftM, rightM, zBottom, zTop) {
  const count = closed ? pts.length + 1 : pts.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < count; i += 1) {
    const idx = i % pts.length;
    const p = pts[idx];
    const n = normals[idx];
    const vCoord = i / Math.max(1, count - 1);
    positions.push(p.x + n.x * leftM, p.y + n.y * leftM, zTop);
    positions.push(p.x + n.x * rightM, p.y + n.y * rightM, zTop);
    uvs.push(0, vCoord, 1, vCoord);
  }

  for (let i = 0; i < count - 1; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  if (zBottom !== null && zBottom !== zTop) {
    const baseOffset = positions.length / 3;
    for (let i = 0; i < count; i += 1) {
      const idx = i % pts.length;
      const p = pts[idx];
      const n = normals[idx];
      const vCoord = i / Math.max(1, count - 1);
      positions.push(p.x + n.x * leftM, p.y + n.y * leftM, zBottom);
      positions.push(p.x + n.x * rightM, p.y + n.y * rightM, zBottom);
      uvs.push(0, vCoord, 1, vCoord);
    }
    for (let i = 0; i < count - 1; i += 1) {
      const tL0 = i * 2;
      const tR0 = tL0 + 1;
      const tL1 = tL0 + 2;
      const tR1 = tL0 + 3;
      const bL0 = baseOffset + i * 2;
      const bR0 = bL0 + 1;
      const bL1 = bL0 + 2;
      const bR1 = bL0 + 3;
      indices.push(tL0, bL0, tL1, bL0, bL1, tL1);
      indices.push(tR0, tR1, bR0, bR0, tR1, bR1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Build alternating red/white 3D kerbs ONLY on corners (where curvature exceeds threshold). */
function buildCurvatureKerbs(pts, normals, turnAngles, closed) {
  const n = pts.length;
  // Smooth turn angle window to detect corner zones cleanly
  const isCorner = new Array(n).fill(false);
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    for (let k = -3; k <= 3; k += 1) {
      const idx = closed ? (i + k + n) % n : Math.max(0, Math.min(n - 1, i + k));
      sum += Math.abs(turnAngles[idx]);
    }
    if (sum > 0.16) isCorner[i] = true;
  }

  const redPos = [];
  const redIdx = [];
  const whitePos = [];
  const whiteIdx = [];

  const pushQuad = (posArr, idxArr, p0, n0, p1, n1, oL, oR, z) => {
    const base = posArr.length / 3;
    posArr.push(
      p0.x + n0.x * oL,
      p0.y + n0.y * oL,
      z,
      p0.x + n0.x * oR,
      p0.y + n0.y * oR,
      z,
      p1.x + n1.x * oL,
      p1.y + n1.y * oL,
      z,
      p1.x + n1.x * oR,
      p1.y + n1.y * oR,
      z
    );
    idxArr.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  const count = closed ? n : n - 1;
  let blockIndex = 0;
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % n;
    if (!isCorner[i] && !isCorner[next]) continue;
    const pA = pts[i];
    const pB = pts[next];
    const nA = normals[i];
    const nB = normals[next];
    const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
    const subCount = Math.max(1, Math.round(segLen / 2.8));
    for (let s = 0; s < subCount; s += 1) {
      const t0 = s / subCount;
      const t1 = (s + 1) / subCount;
      const lerpP = (t) => ({ x: pA.x + (pB.x - pA.x) * t, y: pA.y + (pB.y - pA.y) * t });
      const lerpN = (t) => ({ x: nA.x + (nB.x - nA.x) * t, y: nA.y + (nB.y - nA.y) * t });
      const useRed = blockIndex % 2 === 0;
      blockIndex += 1;
      const posArr = useRed ? redPos : whitePos;
      const idxArr = useRed ? redIdx : whiteIdx;
      const q0 = lerpP(t0);
      const q1 = lerpP(t1);
      const m0 = lerpN(t0);
      const m1 = lerpN(t1);
      pushQuad(posArr, idxArr, q0, m0, q1, m1, 13.0, 11.5, 0.56);
      pushQuad(posArr, idxArr, q0, m0, q1, m1, -11.5, -13.0, 0.56);
    }
  }

  const meshes = [];
  if (redIdx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(redPos, 3));
    g.setIndex(redIdx);
    g.computeVertexNormals();
    meshes.push(
      new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({
          color: 0xe10600,
          emissive: 0x380000,
          emissiveIntensity: 0.3,
          roughness: 0.5,
          side: THREE.DoubleSide,
        })
      )
    );
  }
  if (whiteIdx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(whitePos, 3));
    g.setIndex(whiteIdx);
    g.computeVertexNormals();
    meshes.push(
      new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({
          color: 0xf1f5f9,
          emissive: 0x22262e,
          emissiveIntensity: 0.2,
          roughness: 0.5,
          side: THREE.DoubleSide,
        })
      )
    );
  }
  return meshes;
}

/** Build subtle trackside sponsor/barrier boards spaced cleanly along the outer walls. */
function buildTracksideBoards(pts, normals) {
  const group = new THREE.Group();
  const boardTex = createBoardTexture();
  const boardMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    emissive: 0x162030,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const boardGeo = new THREE.BoxGeometry(0.45, 7.6, 1.85);

  for (let i = 4; i < pts.length - 2; i += 14) {
    const p = pts[i];
    const next = pts[(i + 1) % pts.length];
    const n = normals[i];
    const yaw = Math.atan2(next.y - p.y, next.x - p.x) - Math.PI / 2;
    const side = i % 28 === 4 ? 1 : -1;
    const offset = side * 15.2;
    const mesh = new THREE.Mesh(boardGeo, boardMat);
    mesh.position.set(p.x + n.x * offset, p.y + n.y * offset, 1.12);
    mesh.rotation.z = yaw;
    group.add(mesh);
  }
  return group;
}

function createStartFinishStrip(p0, p1) {
  const group = new THREE.Group();
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const yaw = Math.atan2(dy, dx) - Math.PI / 2;

  group.position.set(p0.x, p0.y, 0);
  group.rotation.z = yaw;

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xb8c7d9,
    emissive: 0x222c3a,
    emissiveIntensity: 0.25,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.5 });

  // Clean wide finish pad across asphalt + subtle checkered grid
  const pad = new THREE.Mesh(new THREE.BoxGeometry(22.2, 4.6, 0.08), padMat);
  pad.position.set(0, 0, 0.45);
  group.add(pad);

  for (let i = -10; i <= 10; i += 1) {
    for (let row = -1; row <= 1; row += 2) {
      const isWhite = (Math.abs(i) + (row > 0 ? 1 : 0)) % 2 === 0;
      const sq = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.1), isWhite ? whiteMat : darkMat);
      sq.position.set(i * 1.0, row * 0.65, 0.48);
      group.add(sq);
    }
  }

  return group;
}

function createF1CarMesh(hexColor) {
  const group = new THREE.Group();
  const bodyColor = new THREE.Color(hexColor || '#ccff00');

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    emissive: bodyColor,
    emissiveIntensity: 0.42,
    metalness: 0.38,
    roughness: 0.24,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x283244,
    emissive: 0x0e131c,
    emissiveIntensity: 0.25,
    metalness: 0.35,
    roughness: 0.5,
  });
  const tyreMat = new THREE.MeshStandardMaterial({
    color: 0x10141c,
    roughness: 0.82,
    metalness: 0.1,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x64748b,
    emissiveIntensity: 0.3,
    roughness: 0.3,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    emissive: bodyColor,
    emissiveIntensity: 0.45,
    metalness: 0.6,
    roughness: 0.22,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb,
    roughness: 0.2,
    metalness: 0.35,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2244,
    emissive: 0xff1133,
    emissiveIntensity: 1.4,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 5.8),
    new THREE.MeshBasicMaterial({
      color: 0x04060a,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    })
  );
  shadow.position.set(0, 0, 0.04);

  // Sculpted teardrop carbon floor & diffuser
  const floorShape = new THREE.Shape();
  floorShape.moveTo(0, 2.55);
  floorShape.bezierCurveTo(0.45, 2.1, 0.92, 0.8, 0.92, -0.4);
  floorShape.lineTo(0.86, -2.35);
  floorShape.lineTo(-0.86, -2.35);
  floorShape.lineTo(-0.92, -0.4);
  floorShape.bezierCurveTo(-0.92, 0.8, -0.45, 2.1, 0, 2.55);
  const floor = new THREE.Mesh(
    new THREE.ExtrudeGeometry(floorShape, { depth: 0.1, bevelEnabled: false }),
    carbonMat
  );
  floor.position.set(0, 0, 0.18);

  // Open-wheel F1 suspension wishbones
  const wishboneFront = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 0.06), carbonMat);
  wishboneFront.position.set(0, 1.72, 0.34);
  const wishboneRear = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.24, 0.06), carbonMat);
  wishboneRear.position.set(0, -1.62, 0.34);

  // Tapered aerodynamic monocoque & Coke-bottle sidepods
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(0, 2.75);
  bodyShape.quadraticCurveTo(0.24, 1.9, 0.32, 0.95);
  bodyShape.bezierCurveTo(0.82, 0.65, 0.82, -0.55, 0.44, -1.65);
  bodyShape.lineTo(0.26, -2.35);
  bodyShape.lineTo(-0.26, -2.35);
  bodyShape.lineTo(-0.44, -1.65);
  bodyShape.bezierCurveTo(-0.82, -0.55, -0.82, 0.65, -0.32, 0.95);
  bodyShape.quadraticCurveTo(-0.24, 1.9, 0, 2.75);
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    }),
    bodyMat
  );
  body.position.set(0, 0, 0.28);

  // Sculpted spine / shark-fin engine cover
  const finShape = new THREE.Shape();
  finShape.moveTo(0.16, 0.2);
  finShape.quadraticCurveTo(-0.5, 0.65, -1.35, 0.55);
  finShape.lineTo(-2.1, 0.25);
  finShape.lineTo(-2.1, 0.0);
  finShape.lineTo(0.16, 0.0);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  finGeo.rotateX(Math.PI / 2);
  finGeo.rotateZ(Math.PI / 2);
  const engineCover = new THREE.Mesh(finGeo, bodyMat);
  engineCover.position.set(0.08, 0, 0.62);

  // Swept F1 front wing + endplates
  const fwShape = new THREE.Shape();
  fwShape.moveTo(0, 2.95);
  fwShape.lineTo(1.08, 2.55);
  fwShape.lineTo(1.08, 2.28);
  fwShape.lineTo(0.22, 2.5);
  fwShape.lineTo(-0.22, 2.5);
  fwShape.lineTo(-1.08, 2.28);
  fwShape.lineTo(-1.08, 2.55);
  fwShape.closePath();
  const frontWing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(fwShape, { depth: 0.08, bevelEnabled: false }),
    bodyMat
  );
  frontWing.position.set(0, 0, 0.2);

  const fwEndGeo = new THREE.BoxGeometry(0.07, 0.42, 0.26);
  const fwEndL = new THREE.Mesh(fwEndGeo, carbonMat);
  fwEndL.position.set(-1.08, 2.42, 0.3);
  const fwEndR = new THREE.Mesh(fwEndGeo, carbonMat);
  fwEndR.position.set(1.08, 2.42, 0.3);

  // Rear wing + DRS flap + endplates
  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.48, 0.12), carbonMat);
  rearWing.position.set(0, -2.42, 1.04);
  const rearDrs = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.22, 0.08), bodyMat);
  rearDrs.position.set(0, -2.52, 1.16);
  const rearEndGeo = new THREE.BoxGeometry(0.08, 0.56, 0.68);
  const rearEndL = new THREE.Mesh(rearEndGeo, bodyMat);
  rearEndL.position.set(-0.68, -2.42, 0.8);
  const rearEndR = new THREE.Mesh(rearEndGeo, bodyMat);
  rearEndR.position.set(0.68, -2.42, 0.8);

  // Cockpit, Halo arch & driver helmet
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 0.16), carbonMat);
  cockpit.position.set(0, 0.25, 0.72);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 12, Math.PI), carbonMat);
  halo.position.set(0, 0.25, 0.88);
  const haloStem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.06), carbonMat);
  haloStem.position.set(0, 0.58, 0.86);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), helmetMat);
  helmet.position.set(0, 0.16, 0.88);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.14), tailMat);
  tailLight.position.set(0, -2.62, 0.44);

  // 4 wide exposed F1 slick tyres + Pirelli sidewall rings + wheel covers
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.44, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const sidewallGeo = new THREE.TorusGeometry(0.28, 0.035, 6, 16);
  sidewallGeo.rotateY(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.46, 12);
  rimGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-1.04, 1.75, 0.4],
    [1.04, 1.75, 0.4],
    [-1.06, -1.65, 0.4],
    [1.06, -1.65, 0.4],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tyreMat);
    w.position.set(wx, wy, wz);
    const sw = new THREE.Mesh(sidewallGeo, sidewallMat);
    sw.position.set(wx + (wx < 0 ? -0.22 : 0.22), wy, wz);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, wy, wz);
    group.add(w, sw, r);
  }

  group.add(
    shadow,
    floor,
    wishboneFront,
    wishboneRear,
    body,
    engineCover,
    frontWing,
    fwEndL,
    fwEndR,
    rearWing,
    rearDrs,
    rearEndL,
    rearEndR,
    cockpit,
    halo,
    haloStem,
    helmet,
    tailLight
  );
  return group;
}

function createSafetyCarMesh() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x006f62,
    emissive: 0x003830,
    emissiveIntensity: 0.35,
    metalness: 0.55,
    roughness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.8,
    roughness: 0.15,
  });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.9 });
  const lightbarMat = new THREE.MeshStandardMaterial({
    color: 0xffaa00,
    emissive: 0xff9f1a,
    emissiveIntensity: 1.6,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x05070b,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.4), shadowMat);
  shadow.position.set(0, 0, 0.04);

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 4.65, 0.72), bodyMat);
  body.position.set(0, 0, 0.52);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.1, 0.52), glassMat);
  cabin.position.set(0, -0.15, 1.06);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.38, 0.14), glassMat);
  rearWing.position.set(0, -2.05, 1.08);

  const lightbar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.32, 0.22), lightbarMat);
  lightbar.position.set(0, -0.25, 1.4);
  lightbar.name = 'sc-lightbar';

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.34, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-0.98, 1.45, 0.38],
    [0.98, 1.45, 0.38],
    [-0.98, -1.45, 0.38],
    [0.98, -1.45, 0.38],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tyreMat);
    w.position.set(wx, wy, wz);
    group.add(w);
  }

  group.add(shadow, body, cabin, rearWing, lightbar);
  group.userData.lightbarMat = lightbarMat;
  return group;
}

/** Detect whether the OpenFreeMap pit lane sits on the right (+1) or left (-1) of the start straight. */
function detectPitSide(map, originLon, originLat, fwdX, fwdY) {
  if (!map || !map.getSource('openmaptiles')) return 1;
  const mPerLon = M_PER_LAT * Math.max(0.2, Math.cos((originLat * Math.PI) / 180));
  // Right-hand unit normal in geographic (East, North) meters
  const rx = fwdY;
  const ry = -fwdX;
  try {
    const feats = map.querySourceFeatures('openmaptiles', {
      sourceLayer: 'transportation',
      filter: ['==', ['get', 'class'], 'raceway'],
    });
    let bestScore = 0;
    let bestSide = 1;
    for (const f of feats) {
      const g = f?.geometry;
      const lines =
        g?.type === 'LineString'
          ? [g.coordinates]
          : g?.type === 'MultiLineString'
            ? g.coordinates
            : [];
      for (const line of lines) {
        for (const [cx, cy] of line) {
          const dx = (cx - originLon) * mPerLon;
          const dy = (cy - originLat) * M_PER_LAT;
          const along = Math.abs(dx * fwdX + dy * fwdY);
          const latDist = dx * rx + dy * ry;
          const absLat = Math.abs(latDist);
          if (along < 180 && absLat >= 15 && absLat <= 55) {
            const score = 1 / (1 + absLat);
            if (score > bestScore) {
              bestScore = score;
              bestSide = latDist >= 0 ? 1 : -1;
            }
          }
        }
      }
    }
    return bestSide;
  } catch {
    return 1;
  }
}

/** Pure lateral pit-lane offset (zero forward/backward oscillation along track). */
export function resolvePitDisplayCoord(map, lon, lat, headingDeg, pitSide = 1) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return [lon, lat];
  const mPerLon = M_PER_LAT * Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const rad = ((Number(headingDeg) || 0) * Math.PI) / 180;
  // Right-hand perpendicular to heading
  const rx = Math.cos(rad) * pitSide;
  const ry = -Math.sin(rad) * pitSide;
  return [lon + (rx * 20) / mPerLon, lat + (ry * 20) / M_PER_LAT];
}

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
}

function extractCenterlines(trackInput, speedTrack) {
  const lines = [];

  if (trackInput?.type === 'FeatureCollection') {
    for (const f of trackInput.features || []) {
      const g = f?.geometry;
      if (g?.type === 'LineString') lines.push({ coords: g.coordinates });
      else if (g?.type === 'MultiLineString') {
        for (const c of g.coordinates) lines.push({ coords: c });
      }
    }
  } else if (trackInput?.type === 'LineString') {
    lines.push({ coords: trackInput.coordinates });
  } else if (trackInput?.type === 'MultiLineString') {
    for (const c of trackInput.coordinates) lines.push({ coords: c });
  }

  if (speedTrack?.features?.length) {
    const gpsCoords = [];
    for (const f of speedTrack.features) {
      const coords = f?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      if (!gpsCoords.length) gpsCoords.push(coords[0]);
      for (let i = 1; i < coords.length; i += 1) gpsCoords.push(coords[i]);
    }
    if (gpsCoords.length >= 20) return [{ coords: gpsCoords }];
  }

  return lines;
}

export function createThreeTrackController() {
  let mapRef = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let trackGroup = null;
  let carsGroup = null;
  let origin = null;
  let finishCoord = null;
  let active = false;
  const scStates = new Map();
  const carCoords = new Map();
  let lastCarUpdateMs = 0;
  let lastTrackSignature = '';

  function ensureSceneLights() {
    if (!scene) return;
    const hemi = new THREE.HemisphereLight(0xeef4ff, 0x141b26, 1.45);
    const sun = new THREE.DirectionalLight(0xffffff, 1.65);
    sun.position.set(180, -140, 280);
    const rim = new THREE.DirectionalLight(0x88bbff, 0.6);
    rim.position.set(-160, 160, 120);
    scene.add(hemi, sun, rim);
  }

  function clearTrackMeshes() {
    if (!trackGroup) return;
    while (trackGroup.children.length) {
      const child = trackGroup.children[0];
      trackGroup.remove(child);
      disposeGroup(child);
    }
  }

  function clearCarMeshes() {
    if (!carsGroup) return;
    for (const entry of scStates.values()) {
      carsGroup.remove(entry.group);
      disposeGroup(entry.group);
    }
    scStates.clear();
    carCoords.clear();
  }

  function rebuildTrack({ isActive, trackInput, speedTrack, kmlFeatures }) {
    active = Boolean(isActive);
    if (!trackGroup) return;

    if (!active) {
      if (lastTrackSignature !== '') {
        clearTrackMeshes();
        lastTrackSignature = '';
        origin = null;
        finishCoord = null;
        mapRef?.triggerRepaint();
      }
      return;
    }

    const lines = extractCenterlines(trackInput, speedTrack);
    const polys = (kmlFeatures?.features || []).filter((f) => f?.geometry?.type === 'Polygon');
    const firstCoord = lines[0]?.coords?.[0] || polys[0]?.geometry?.coordinates?.[0]?.[0] || null;
    if (!firstCoord) return;

    const sig = `${lines.length}:${lines[0]?.coords?.length || 0}:${speedTrack?.features?.length || 0}:${polys.length}:${firstCoord[0].toFixed(4)},${firstCoord[1].toFixed(4)}`;
    if (sig === lastTrackSignature) return;
    lastTrackSignature = sig;

    clearTrackMeshes();

    const originLon = firstCoord[0];
    const originLat = firstCoord[1];
    finishCoord = [originLon, originLat];
    const mc = maplibregl.MercatorCoordinate.fromLngLat([originLon, originLat], 0);
    const mPerLon = M_PER_LAT * Math.max(0.2, Math.cos((originLat * Math.PI) / 180));
    const pNext = lines[0]?.coords?.[1] || firstCoord;
    const fdx = (pNext[0] - originLon) * mPerLon;
    const fdy = (pNext[1] - originLat) * M_PER_LAT;
    const flen = Math.hypot(fdx, fdy) || 1;
    const pitSide = detectPitSide(mapRef, originLon, originLat, fdx / flen, fdy / flen);
    origin = { lon: originLon, lat: originLat, mc, mPerLon, pitSide };

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      roughness: 0.82,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const edgeLineMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3ee,
      emissive: 0x2a3240,
      emissiveIntensity: 0.25,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x252f40,
      metalness: 0.4,
      roughness: 0.48,
      side: THREE.DoubleSide,
    });
    const liteYellowMat = new THREE.MeshBasicMaterial({
      color: 0xccff00,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const line of lines) {
      const rawPts = line.coords.map((c) => {
        const [x, y] = toLocalMeters(c[0], c[1], originLon, originLat, mPerLon);
        return { x, y };
      });
      const pts = dedupeAndResample(rawPts, 2.0, 8.0);
      if (pts.length < 2) continue;
      const closed = isLoopClosed(pts);
      const loopPts = closed ? pts.slice(0, -1) : pts;
      const { normals, turnAngles } = computeTrackFrame(loopPts, closed);

      // Wide realistic dark slate asphalt deck (23m total width)
      trackGroup.add(
        new THREE.Mesh(
          buildRibbonGeometry(loopPts, normals, closed, 11.5, -11.5, 0, 0.42),
          asphaltMat
        )
      );
      // Light signature #ccff00 center accent line on asphalt
      trackGroup.add(
        new THREE.Mesh(
          buildRibbonGeometry(loopPts, normals, closed, 0.75, -0.75, null, 0.46),
          liteYellowMat
        )
      );
      // Crisp white left & right track limit lines
      trackGroup.add(
        new THREE.Mesh(
          buildRibbonGeometry(loopPts, normals, closed, 11.5, 11.1, null, 0.5),
          edgeLineMat
        )
      );
      trackGroup.add(
        new THREE.Mesh(
          buildRibbonGeometry(loopPts, normals, closed, -11.1, -11.5, null, 0.5),
          edgeLineMat
        )
      );
      // Outer metallic safety barriers
      trackGroup.add(
        new THREE.Mesh(buildRibbonGeometry(loopPts, normals, closed, 14.9, 14.2, 0, 1.75), wallMat)
      );
      trackGroup.add(
        new THREE.Mesh(
          buildRibbonGeometry(loopPts, normals, closed, -14.2, -14.9, 0, 1.75),
          wallMat
        )
      );

      // Red/white apex kerbs only at corners
      for (const kerbMesh of buildCurvatureKerbs(loopPts, normals, turnAngles, closed)) {
        trackGroup.add(kerbMesh);
      }

      // Trackside sponsor accent boards
      trackGroup.add(buildTracksideBoards(loopPts, normals));

      if (loopPts.length >= 2) {
        trackGroup.add(createStartFinishStrip(loopPts[0], loopPts[1]));
      }
    }

    for (const poly of polys) {
      const outer = poly.geometry.coordinates?.[0];
      if (!outer || outer.length < 3) continue;
      const shape = new THREE.Shape();
      outer.forEach(([lon, lat], i) => {
        const [x, y] = toLocalMeters(lon, lat, originLon, originLat, mPerLon);
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      });
      const height = Number(poly.properties?.height) > 0 ? Number(poly.properties.height) : 8;
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      const mat = new THREE.MeshStandardMaterial({
        color: poly.properties?.color || '#252e3e',
        roughness: 0.6,
        metalness: 0.25,
        side: THREE.DoubleSide,
      });
      trackGroup.add(new THREE.Mesh(extrudeGeo, mat));
    }

    mapRef?.triggerRepaint();
  }

  function updateCars(features, { repaint = true } = {}) {
    if (!carsGroup || !origin) return;
    if (!active || !features?.length) {
      if (scStates.size || carCoords.size) {
        clearCarMeshes();
        if (repaint) mapRef?.triggerRepaint();
      }
      return;
    }

    const zoom = mapRef ? mapRef.getZoom() : 16;
    const pxPerMeter =
      (512 * Math.pow(2, zoom)) /
      (40075016 * Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180)));
    const scScale = Math.max(2.4, Math.min(9.0, 34 / Math.max(0.1, 4.8 * pxPerMeter)));
    const nowMs = performance.now();
    const dt = lastCarUpdateMs
      ? Math.min(0.1, Math.max(0.001, (nowMs - lastCarUpdateMs) / 1000))
      : 0.016;
    lastCarUpdateMs = nowMs;
    const smoothAlpha = 1 - Math.exp(-dt * 5.5);
    const seen = new Set();

    for (let idx = 0; idx < features.length; idx += 1) {
      const f = features[idx];
      const coords = f?.geometry?.coordinates;
      const baseLon = Array.isArray(coords) ? coords[0] : f?.lon;
      const baseLat = Array.isArray(coords) ? coords[1] : f?.lat;
      const props = f?.properties || f || {};
      const isSc = Boolean(props.isSafetyCar);
      const id = isSc
        ? 'SC'
        : String(props.driverNumber ?? props.id ?? props.rank ?? props.acronym ?? idx);
      if (!Number.isFinite(baseLon) || !Number.isFinite(baseLat)) continue;
      seen.add(id);

      const heading = Number(props.bearing ?? props.heading) || 0;
      const targetBlend = isSc
        ? 0
        : Number.isFinite(props.pitBlend)
          ? props.pitBlend
          : props.inPit
            ? 1
            : 0;

      let state = carCoords.get(id);
      if (!state) {
        state = { pitWeight: targetBlend, dispLon: baseLon, dispLat: baseLat };
        carCoords.set(id, state);
      } else {
        state.pitWeight += (targetBlend - state.pitWeight) * smoothAlpha;
      }

      if (state.pitWeight > 0.002) {
        const [pitLon, pitLat] = resolvePitDisplayCoord(
          mapRef,
          baseLon,
          baseLat,
          heading,
          origin.pitSide
        );
        state.dispLon = baseLon + (pitLon - baseLon) * state.pitWeight;
        state.dispLat = baseLat + (pitLat - baseLat) * state.pitWeight;
      } else {
        state.dispLon = baseLon;
        state.dispLat = baseLat;
      }

      if (isSc) {
        let entry = scStates.get('SC');
        if (!entry) {
          const group = createSafetyCarMesh();
          carsGroup.add(group);
          entry = { group };
          scStates.set('SC', entry);
        }
        const [x, y] = toLocalMeters(
          state.dispLon,
          state.dispLat,
          origin.lon,
          origin.lat,
          origin.mPerLon
        );
        entry.group.position.set(x, y, 0.52);
        entry.group.rotation.z = Math.PI + (heading * Math.PI) / 180;
        entry.group.scale.setScalar(scScale);
      }
    }

    for (const id of carCoords.keys()) {
      if (!seen.has(id)) carCoords.delete(id);
    }
    if (!seen.has('SC') && scStates.has('SC')) {
      const entry = scStates.get('SC');
      carsGroup.remove(entry.group);
      disposeGroup(entry.group);
      scStates.delete('SC');
    }
    if (repaint) mapRef?.triggerRepaint();
  }

  const customLayer = {
    id: 'three-circuit-3d',
    type: 'custom',
    renderingMode: '3d',

    onAdd(map, gl) {
      mapRef = map;
      camera = new THREE.Camera();
      scene = new THREE.Scene();
      trackGroup = new THREE.Group();
      carsGroup = new THREE.Group();
      scene.add(trackGroup, carsGroup);
      ensureSceneLights();

      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
    },

    render(_gl, args) {
      if (!active || !origin || !renderer || !scene || !camera) return;
      if (mapRef && mapRef.getZoom() < MIN_3D_ZOOM) return;

      const scEntry = scStates.get('SC');
      if (scEntry?.group?.userData?.lightbarMat) {
        const pulse = Math.floor(Date.now() / 220) % 2 === 0;
        scEntry.group.userData.lightbarMat.emissiveIntensity = pulse ? 2.4 : 0.4;
      }

      const scale = origin.mc.meterInMercatorCoordinateUnits();
      const proj = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
      const local = new THREE.Matrix4()
        .makeTranslation(origin.mc.x, origin.mc.y, origin.mc.z)
        .scale(new THREE.Vector3(scale, scale, scale));

      camera.projectionMatrix = proj.multiply(local);
      renderer.resetState();
      renderer.clearDepth();
      renderer.render(scene, camera);
    },

    onRemove() {
      clearTrackMeshes();
      clearCarMeshes();
      renderer?.dispose();
      renderer = null;
      scene = null;
      camera = null;
      mapRef = null;
    },
  };

  return {
    customLayer,
    rebuildTrack,
    updateCars,
    getDisplayCoord: (id) => {
      const s = carCoords.get(String(id));
      return s && Number.isFinite(s.dispLon) && Number.isFinite(s.dispLat)
        ? [s.dispLon, s.dispLat]
        : null;
    },
    getFinishPoint: () =>
      active && finishCoord && (!mapRef || mapRef.getZoom() >= 13.5) ? finishCoord : null,
    has3dSafetyCar: () =>
      Boolean(
        active && origin && scStates.has('SC') && (!mapRef || mapRef.getZoom() >= MIN_3D_ZOOM)
      ),
    has3dCars: () => false,
  };
}
