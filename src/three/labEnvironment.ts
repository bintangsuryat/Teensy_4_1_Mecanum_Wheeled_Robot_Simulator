import * as THREE from 'three';
import type { MissionState } from '../sim/kinematics';

export interface LabEnvironment {
  group: THREE.Group;
  contactShadow: THREE.Mesh;
  odomTrailLine: THREE.Line;
  updateOdometryTrail: (points: Array<{ x: number; y: number }>) => void;
  updateMission: (mission: MissionState, elapsed: number) => void;
  dispose: () => void;
}

const MAX_TRAIL_POINTS = 600;
const MAX_WAYPOINT_MARKERS = 16;

function createLabTileFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Soft muted cool-stone lab epoxy tile (easy on the eyes, non-white)
  ctx.fillStyle = '#bec8d6';
  ctx.fillRect(0, 0, size, size);

  // Subtle speckle variation
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(51,65,85,0.10)';
    ctx.fillStyle = v;
    ctx.fillRect(x, y, 2, 2);
  }

  // Tile grout lines (2x2 tiles per repeat)
  ctx.strokeStyle = '#9aa8bc';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a calibrated 2.5m x 2.5m Dark-Slate ESD Robotics Arena mat
 * with high-contrast metric grid (-1.25m..+1.25m) and Bean Electronics Lab branding.
 */
function createArenaFloorTexture(
  logoImg: HTMLImageElement | null,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const arenaMeters = 2.5;
  const halfMeters = arenaMeters / 2; // 1.25m
  const pxPerMeter = size / arenaMeters;
  const half = size / 2;

  // Base dark-slate anti-static ESD mat with subtle 0.5m checkerboard tiles
  ctx.fillStyle = '#2b3749';
  ctx.fillRect(0, 0, size, size);

  const tileM = 0.5;
  for (let gx = -2; gx <= 2; gx++) {
    for (let gy = -2; gy <= 2; gy++) {
      if ((gx + gy) % 2 === 0) continue;
      const x0 = half + (gx - 0.5) * tileM * pxPerMeter;
      const y0 = half + (gy - 0.5) * tileM * pxPerMeter;
      ctx.fillStyle = '#324055';
      ctx.fillRect(x0, y0, tileM * pxPerMeter, tileM * pxPerMeter);
    }
  }

  // Fine matte rubber ESD micro-texture speckle
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.14)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Fine 0.25m sub-grid centered at (0, 0)
  ctx.strokeStyle = '#3f5069';
  ctx.lineWidth = 2;
  for (let m = -1.0; m <= 1.001; m += 0.25) {
    const px = half + m * pxPerMeter;
    const py = half - m * pxPerMeter;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
    ctx.stroke();
  }

  // Major 0.5m metric coordinate lines (-1.0, -0.5, 0, +0.5, +1.0)
  ctx.strokeStyle = '#5c718f';
  ctx.lineWidth = 3.5;
  for (let m = -1.0; m <= 1.001; m += 0.5) {
    const px = half + m * pxPerMeter;
    const py = half - m * pxPerMeter;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
    ctx.stroke();
  }

  // Origin crosshair (+X right in sky-blue, +Y top in warm amber)
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(half - 70, half);
  ctx.lineTo(half + 260, half);
  ctx.stroke();

  ctx.strokeStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(half, half + 70);
  ctx.lineTo(half, half - 260);
  ctx.stroke();

  ctx.font = 'bold 34px monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('+X (m)', half + 275, half + 12);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('+Y (m)', half + 16, half - 265);

  ctx.font = 'bold 26px monospace';
  ctx.fillStyle = '#cbd5e1';
  for (const m of [-1.0, -0.5, 0.5, 1.0]) {
    ctx.fillText(`${m.toFixed(1)}m`, half + m * pxPerMeter + 10, half + 32);
    ctx.fillText(`${m.toFixed(1)}m`, half + 12, half - m * pxPerMeter - 10);
  }

  // Arena dimension label in bottom-right corner
  ctx.font = 'bold 26px monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`ARENA ${arenaMeters.toFixed(1)}m × ${arenaMeters.toFixed(1)}m (±${halfMeters.toFixed(2)}m)`, 68, size - 68);

  // Outer arena mat frame
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  // Corner calibration brackets in bright emerald
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 8;
  const cornerLen = 105;
  const pad = 42;
  const corners = [
    [pad, pad, 1, 1],
    [size - pad, pad, -1, 1],
    [pad, size - pad, 1, -1],
    [size - pad, size - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * cornerLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * cornerLen, cy);
    ctx.stroke();
  }

  // Bean Electronics Lab branding badge (light frosted backing so dark logo stays crisp on slate mat)
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const drawBadge = (bx: number, by: number, bw: number, alpha: number) => {
      const bh = (logoImg.naturalHeight / logoImg.naturalWidth) * bw;
      const padX = 24;
      const padY = 16;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
      ctx.beginPath();
      ctx.roundRect(bx - padX, by - padY, bw + padX * 2, bh + padY * 2, 18);
      ctx.fill();
      ctx.drawImage(logoImg, bx, by, bw, bh);
      ctx.restore();
    };
    drawBadge(96, 86, 360, 0.92);
    const cornerW = 360;
    const cornerH = (logoImg.naturalHeight / logoImg.naturalWidth) * cornerW;
    drawBadge(size - cornerW - 96, size - cornerH - 86, cornerW, 0.88);
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('BEAN ELECTRONICS LAB', 96, 130);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallSignTexture(logoImg: HTMLImageElement | null): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1014, 246);

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const h = 150;
    const w = (logoImg.naturalWidth / logoImg.naturalHeight) * h;
    ctx.drawImage(logoImg, 48, 53, Math.min(480, w), h);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText('ROBOTICS & EMBEDDED LAB', 520, 118);
    ctx.fillStyle = '#64748b';
    ctx.font = '24px monospace';
    ctx.fillText('OMNI-MECANUM TESTBAY 01', 520, 162);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('BEAN ELECTRONICS LAB', 64, 120);
    ctx.fillStyle = '#475569';
    ctx.font = '26px monospace';
    ctx.fillText('ROBOTICS & EMBEDDED TESTBAY 01', 64, 172);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLabEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): LabEnvironment {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // =========================================================================
  // 1. INDOOR LABORATORY FLOOR & CALIBRATED 2.5m x 2.5m DARK-SLATE ARENA MAT
  // =========================================================================
  const tileTex = createLabTileFloorTexture(maxAniso);
  textures.push(tileTex);

  const roomSize = 11.6;
  const wallHeight = 3.6;
  const halfRoom = roomSize / 2;

  const outerFloorGeo = new THREE.PlaneGeometry(roomSize, roomSize);
  outerFloorGeo.rotateX(-Math.PI / 2);
  geometries.push(outerFloorGeo);
  const outerFloorMat = new THREE.MeshStandardMaterial({
    map: tileTex,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
  });
  materials.push(outerFloorMat);
  const outerFloor = new THREE.Mesh(outerFloorGeo, outerFloorMat);
  outerFloor.position.y = -0.002;
  outerFloor.receiveShadow = true;
  group.add(outerFloor);

  const arenaGeo = new THREE.PlaneGeometry(2.5, 2.5);
  arenaGeo.rotateX(-Math.PI / 2);
  geometries.push(arenaGeo);

  const initialTex = createArenaFloorTexture(null, maxAniso);
  textures.push(initialTex);

  const arenaMat = new THREE.MeshStandardMaterial({
    map: initialTex,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(arenaMat);
  const arenaMesh = new THREE.Mesh(arenaGeo, arenaMat);
  arenaMesh.position.y = 0;
  arenaMesh.receiveShadow = true;
  group.add(arenaMesh);

  // =========================================================================
  // 2. INDOOR ARCHITECTURE: PERIMETER WALLS, WAINSCOTING & WINDOWS (OPEN TOP)
  // =========================================================================
  const wallUpperMat = new THREE.MeshStandardMaterial({
    color: 0xd6dee8,
    roughness: 0.85,
    metalness: 0.02,
  });
  const wallLowerMat = new THREE.MeshStandardMaterial({
    color: 0xb0bccb,
    roughness: 0.75,
    metalness: 0.05,
  });
  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.4,
  });
  const aluminumMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.38,
    metalness: 0.55,
  });
  const glassWindowMat = new THREE.MeshStandardMaterial({
    color: 0xbfd8f2,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.1,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xc7d0dc,
    roughness: 0.9,
  });
  const ledPanelMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xf8fafc,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  materials.push(
    wallUpperMat,
    wallLowerMat,
    trimDarkMat,
    aluminumMat,
    glassWindowMat,
    ceilingMat,
    ledPanelMat,
  );

  // Build 4 enclosing lab walls with lower dado panel + baseboard
  const wallConfigs = [
    { x: 0, z: -halfRoom, rotY: 0 }, // Back wall (-Z)
    { x: 0, z: halfRoom, rotY: Math.PI }, // Front wall (+Z)
    { x: -halfRoom, z: 0, rotY: Math.PI / 2 }, // Left wall (-X)
    { x: halfRoom, z: 0, rotY: -Math.PI / 2 }, // Right wall (+X)
  ];

  const upperWallGeo = new THREE.PlaneGeometry(roomSize, wallHeight);
  const lowerDadoGeo = new THREE.BoxGeometry(roomSize, 1.05, 0.06);
  const baseboardGeo = new THREE.BoxGeometry(roomSize, 0.12, 0.08);
  const dadoRailGeo = new THREE.BoxGeometry(roomSize, 0.04, 0.09);
  geometries.push(upperWallGeo, lowerDadoGeo, baseboardGeo, dadoRailGeo);

  for (const wc of wallConfigs) {
    const wg = new THREE.Group();
    wg.position.set(wc.x, 0, wc.z);
    wg.rotation.y = wc.rotY;

    const wall = new THREE.Mesh(upperWallGeo, wallUpperMat);
    wall.position.y = wallHeight / 2;
    wall.receiveShadow = true;
    wg.add(wall);

    const dado = new THREE.Mesh(lowerDadoGeo, wallLowerMat);
    dado.position.set(0, 0.525, 0.02);
    dado.receiveShadow = true;
    wg.add(dado);

    const rail = new THREE.Mesh(dadoRailGeo, trimDarkMat);
    rail.position.set(0, 1.06, 0.03);
    wg.add(rail);

    const base = new THREE.Mesh(baseboardGeo, trimDarkMat);
    base.position.set(0, 0.06, 0.03);
    wg.add(base);

    group.add(wg);
  }

  // Lab Windows on Left (-X) & Right (+X) walls for realistic indoor daylight feel
  const winGlassGeo = new THREE.BoxGeometry(0.03, 1.35, 3.2);
  const winFrameTopGeo = new THREE.BoxGeometry(0.07, 0.06, 3.3);
  const winMullionGeo = new THREE.BoxGeometry(0.06, 1.35, 0.05);
  geometries.push(winGlassGeo, winFrameTopGeo, winMullionGeo);

  for (const xSide of [-halfRoom + 0.03, halfRoom - 0.03]) {
    const winGlass = new THREE.Mesh(winGlassGeo, glassWindowMat);
    winGlass.position.set(xSide, 2.05, 0);
    group.add(winGlass);

    for (const yFrame of [1.36, 2.74]) {
      const bar = new THREE.Mesh(winFrameTopGeo, trimDarkMat);
      bar.position.set(xSide, yFrame, 0);
      group.add(bar);
    }
    for (const zMul of [-1.62, -0.54, 0.54, 1.62]) {
      const mul = new THREE.Mesh(winMullionGeo, trimDarkMat);
      mul.position.set(xSide, 2.05, zMul);
      group.add(mul);
    }
  }

  // Wall-mounted Bean Electronics Lab Signboards on Back (-Z) and Front (+Z) Walls
  const signTex = createWallSignTexture(null);
  textures.push(signTex);
  const signGeo = new THREE.BoxGeometry(3.4, 0.85, 0.05);
  geometries.push(signGeo);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    color: 0xffffff,
    roughness: 0.35,
  });
  materials.push(signMat);
  const wallSign = new THREE.Mesh(signGeo, signMat);
  wallSign.position.set(0, 2.45, -halfRoom + 0.04);
  group.add(wallSign);

  const frontWallSign = new THREE.Mesh(signGeo, signMat);
  frontWallSign.position.set(0, 2.45, halfRoom - 0.04);
  frontWallSign.rotation.y = Math.PI;
  group.add(frontWallSign);

  // Note: Overhead ceiling & hanging LED beams intentionally omitted so Top View
  // and high-angle orbital zoom remain 100% unobstructed.

  // =========================================================================
  // 3. INDOOR LAB FURNITURE: WORKBENCHES, SCOPES, STORAGE RACKS & ARENA CURB
  // =========================================================================
  const benchWoodMat = new THREE.MeshStandardMaterial({
    color: 0xd1b894,
    roughness: 0.58,
  });
  const esdMatMaterial = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.65,
  });
  const toteBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.5,
  });
  const scopeScreenMat = new THREE.MeshStandardMaterial({
    color: 0x064e3b,
    emissive: 0x10b981,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  materials.push(benchWoodMat, esdMatMaterial, toteBlueMat, scopeScreenMat);

  // Back-wall Electronics Workbench (-Z = -5.1)
  const benchTopGeo = new THREE.BoxGeometry(3.4, 0.06, 0.85);
  const esdMatGeo = new THREE.BoxGeometry(1.4, 0.008, 0.6);
  const benchLegGeo = new THREE.BoxGeometry(0.06, 0.82, 0.06);
  const scopeGeo = new THREE.BoxGeometry(0.34, 0.18, 0.22);
  const screenGeo = new THREE.BoxGeometry(0.16, 0.11, 0.01);
  geometries.push(benchTopGeo, esdMatGeo, benchLegGeo, scopeGeo, screenGeo);

  const benchGroup = new THREE.Group();
  benchGroup.position.set(0, 0, -5.15);

  const bTop = new THREE.Mesh(benchTopGeo, benchWoodMat);
  bTop.position.y = 0.85;
  bTop.castShadow = true;
  bTop.receiveShadow = true;
  benchGroup.add(bTop);

  const esdPad = new THREE.Mesh(esdMatGeo, esdMatMaterial);
  esdPad.position.set(0, 0.884, 0.04);
  benchGroup.add(esdPad);

  for (const lx of [-1.55, 1.55]) {
    for (const lz of [-0.34, 0.34]) {
      const leg = new THREE.Mesh(benchLegGeo, trimDarkMat);
      leg.position.set(lx, 0.41, lz);
      benchGroup.add(leg);
    }
  }

  // Oscilloscope & Power Supply on Workbench
  const scope = new THREE.Mesh(scopeGeo, aluminumMat);
  scope.position.set(-0.95, 0.97, -0.15);
  benchGroup.add(scope);

  const scopeScr = new THREE.Mesh(screenGeo, scopeScreenMat);
  scopeScr.position.set(-1.0, 0.98, -0.038);
  benchGroup.add(scopeScr);

  const psu = new THREE.Mesh(scopeGeo, trimDarkMat);
  psu.scale.set(0.75, 0.85, 0.9);
  psu.position.set(0.95, 0.95, -0.15);
  benchGroup.add(psu);

  group.add(benchGroup);

  // Storage Rack in Back-Left Corner (-4.7, 0, -5.1) & Back-Right Corner (4.7, 0, -5.1)
  const rackPostGeo = new THREE.BoxGeometry(0.045, 2.0, 0.045);
  const shelfGeo = new THREE.BoxGeometry(1.1, 0.03, 0.55);
  const toteGeo = new THREE.BoxGeometry(0.38, 0.22, 0.44);
  geometries.push(rackPostGeo, shelfGeo, toteGeo);

  for (const rz of [-5.2, 5.2]) {
    for (const rx of [-4.6, 4.6]) {
      const rack = new THREE.Group();
      rack.position.set(rx, 0, rz);
      for (const px of [-0.52, 0.52]) {
        for (const pz of [-0.24, 0.24]) {
          const post = new THREE.Mesh(rackPostGeo, trimDarkMat);
          post.position.set(px, 1.0, pz);
          rack.add(post);
        }
      }
      for (const sy of [0.3, 0.85, 1.4, 1.95]) {
        const shelf = new THREE.Mesh(shelfGeo, aluminumMat);
        shelf.position.y = sy;
        rack.add(shelf);
      }
      for (const tx of [-0.26, 0.26]) {
        const bin = new THREE.Mesh(toteGeo, toteBlueMat);
        bin.position.set(tx, 0.98, 0);
        rack.add(bin);
      }
      group.add(rack);
    }
  }

  // Low aluminum arena curb rails around the 2.5m x 2.5m mat (±1.27m)
  const railLongGeo = new THREE.BoxGeometry(2.58, 0.045, 0.04);
  const railSideGeo = new THREE.BoxGeometry(0.04, 0.045, 2.58);
  geometries.push(railLongGeo, railSideGeo);

  for (const zPos of [-1.27, 1.27]) {
    const rail = new THREE.Mesh(railLongGeo, aluminumMat);
    rail.position.set(0, 0.0225, zPos);
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  }
  for (const xPos of [-1.27, 1.27]) {
    const rail = new THREE.Mesh(railSideGeo, aluminumMat);
    rail.position.set(xPos, 0.0225, 0);
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  }

  // Load Bean Electronics Logo onto arena floor AND back-wall signboard
  const logoImg = new Image();
  logoImg.crossOrigin = 'anonymous';
  logoImg.onload = () => {
    const brandedTex = createArenaFloorTexture(logoImg, maxAniso);
    textures.push(brandedTex);
    arenaMat.map = brandedTex;
    arenaMat.needsUpdate = true;

    const brandedSignTex = createWallSignTexture(logoImg);
    textures.push(brandedSignTex);
    signMat.map = brandedSignTex;
    signMat.needsUpdate = true;
  };
  logoImg.src = '/assets/aistudio/bean_ee501aef.png';

  // =========================================================================
  // 4. CONTACT SHADOW, ODOMETRY TRAIL & MULTI-WAYPOINT 3D ROUTE MARKERS
  // =========================================================================
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(128, 128, 16, 128, 128, 120);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.38)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);

  const contactTex = new THREE.CanvasTexture(shadowCanvas);
  textures.push(contactTex);
  const contactGeo = new THREE.PlaneGeometry(0.38, 0.42);
  contactGeo.rotateX(-Math.PI / 2);
  geometries.push(contactGeo);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
  });
  materials.push(contactMat);
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = 0.004;
  group.add(contactShadow);

  // Live 3D Odometry Trajectory Ribbon (wide glowing emerald strip + bright core line)
  const ribbonVertices = new Float32Array(MAX_TRAIL_POINTS * 2 * 3);
  const ribbonIndices: number[] = [];
  for (let i = 0; i < MAX_TRAIL_POINTS - 1; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    ribbonIndices.push(a, b, c, b, d, c);
  }
  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonVertices, 3));
  ribbonGeo.setIndex(ribbonIndices);
  ribbonGeo.setDrawRange(0, 0);
  geometries.push(ribbonGeo);

  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(ribbonMat);
  const odomRibbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  odomRibbonMesh.frustumCulled = false;
  group.add(odomRibbonMesh);

  const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setDrawRange(0, 0);
  geometries.push(trailGeo);

  const trailMat = new THREE.LineBasicMaterial({
    color: 0xa7f3d0,
    linewidth: 2,
  });
  materials.push(trailMat);
  const odomTrailLine = new THREE.Line(trailGeo, trailMat);
  odomTrailLine.frustumCulled = false;
  group.add(odomTrailLine);

  // Planned Multi-Waypoint Route Line
  const routePositions = new Float32Array((MAX_WAYPOINT_MARKERS + 1) * 3);
  const routeGeo = new THREE.BufferGeometry();
  routeGeo.setAttribute('position', new THREE.BufferAttribute(routePositions, 3));
  routeGeo.setDrawRange(0, 0);
  geometries.push(routeGeo);
  const routeMat = new THREE.LineDashedMaterial({
    color: 0x2563eb,
    dashSize: 0.08,
    gapSize: 0.05,
  });
  materials.push(routeMat);
  const routeLine = new THREE.Line(routeGeo, routeMat);
  routeLine.frustumCulled = false;
  group.add(routeLine);

  // Pool of 3D Waypoint Markers (ring + heading arrow + floating beacon)
  const wpRingGeo = new THREE.RingGeometry(0.075, 0.105, 28);
  wpRingGeo.rotateX(-Math.PI / 2);
  const wpHeadingArrowGeo = new THREE.ConeGeometry(0.032, 0.08, 12);
  wpHeadingArrowGeo.rotateZ(-Math.PI / 2); // points +X
  const wpBeaconConeGeo = new THREE.ConeGeometry(0.028, 0.075, 14);
  wpBeaconConeGeo.rotateX(Math.PI);
  geometries.push(wpRingGeo, wpHeadingArrowGeo, wpBeaconConeGeo);

  const wpActiveMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x2563eb,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const wpQueuedMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  const wpDoneMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  materials.push(wpActiveMat, wpQueuedMat, wpDoneMat);

  const wpMarkers: Array<{
    root: THREE.Group;
    ring: THREE.Mesh;
    arrow: THREE.Mesh;
    beacon: THREE.Mesh;
  }> = [];

  for (let i = 0; i < MAX_WAYPOINT_MARKERS; i++) {
    const root = new THREE.Group();
    const ring = new THREE.Mesh(wpRingGeo, wpQueuedMat);
    ring.position.y = 0.008;
    root.add(ring);

    const arrow = new THREE.Mesh(wpHeadingArrowGeo, wpQueuedMat);
    arrow.position.set(0.11, 0.024, 0);
    root.add(arrow);

    const beacon = new THREE.Mesh(wpBeaconConeGeo, wpActiveMat);
    beacon.position.y = 0.14;
    root.add(beacon);

    root.visible = false;
    group.add(root);
    wpMarkers.push({ root, ring, arrow, beacon });
  }

  scene.add(group);

  const updateOdometryTrail = (points: Array<{ x: number; y: number }>) => {
    const count = Math.min(points.length, MAX_TRAIL_POINTS);
    const attr = trailGeo.attributes.position as THREE.BufferAttribute;
    const rAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
    const halfW = 0.014; // 2.8cm wide luminous trail ribbon on the dark-slate mat

    for (let i = 0; i < count; i++) {
      const px = points[i].x;
      const pz = -points[i].y;
      attr.setXYZ(i, px, 0.010, pz);

      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(count - 1, i + 1)];
      let dx = next.x - prev.x;
      let dz = -(next.y - prev.y);
      const len = Math.hypot(dx, dz);
      if (len > 1e-5) {
        dx /= len;
        dz /= len;
      } else {
        dx = 1;
        dz = 0;
      }
      // Perpendicular normal in XZ plane
      const nx = -dz * halfW;
      const nz = dx * halfW;
      rAttr.setXYZ(i * 2, px + nx, 0.008, pz + nz);
      rAttr.setXYZ(i * 2 + 1, px - nx, 0.008, pz - nz);
    }
    attr.needsUpdate = true;
    trailGeo.setDrawRange(0, count);
    rAttr.needsUpdate = true;
    ribbonGeo.setDrawRange(0, count >= 2 ? (count - 1) * 6 : 0);
  };

  const updateMission = (mission: MissionState, elapsed: number) => {
    const { waypoints, activeIndex, running } = mission;
    const rAttr = routeGeo.attributes.position as THREE.BufferAttribute;
    const count = Math.min(waypoints.length, MAX_WAYPOINT_MARKERS);

    for (let i = 0; i < MAX_WAYPOINT_MARKERS; i++) {
      const m = wpMarkers[i];
      if (i >= count) {
        m.root.visible = false;
        continue;
      }
      const wp = waypoints[i];
      m.root.visible = true;
      m.root.position.set(wp.x, 0, -wp.y);
      m.root.rotation.y = (wp.thetaDeg * Math.PI) / 180 + Math.PI / 2;

      const isActive = running && i === activeIndex;
      const isDone = i < activeIndex || (!running && activeIndex >= count);
      const mat = isActive ? wpActiveMat : isDone ? wpDoneMat : wpQueuedMat;
      m.ring.material = mat;
      m.arrow.material = mat;
      m.beacon.visible = isActive;
      if (isActive) {
        m.beacon.position.y = 0.14 + Math.sin(elapsed * 4) * 0.018;
        m.beacon.rotation.y = elapsed * 2;
      }

      rAttr.setXYZ(i, wp.x, 0.012, -wp.y);
    }

    if (count >= 2) {
      rAttr.needsUpdate = true;
      routeGeo.setDrawRange(0, count);
      routeLine.computeLineDistances();
      routeLine.visible = true;
    } else {
      routeLine.visible = false;
    }
  };

  return {
    group,
    contactShadow,
    odomTrailLine,
    updateOdometryTrail,
    updateMission,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
