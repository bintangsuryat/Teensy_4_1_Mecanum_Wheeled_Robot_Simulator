import * as THREE from 'three';
import type { WheelId, WheelValues, BodyVelocity } from '../sim/kinematics';
import { computeRollerThrustVectors } from '../sim/kinematics';

export type HardwarePartId =
  | 'teensy41'
  | 'bno055'
  | 'bts7960_drivers'
  | 'jgb370_motors'
  | 'mecanum_wheels'
  | 'battery_12v'
  | 'chassis'
  | 'spacer_deck';

export interface HardwareSpec {
  id: HardwarePartId;
  name: string;
  subtitle: string;
  specs: string[];
}

export const HARDWARE_SPECS: Record<HardwarePartId, HardwareSpec> = {
  teensy41: {
    id: 'teensy41',
    name: 'Teensy 4.1 Microcontroller',
    subtitle: 'ARM Cortex-M7 @ 600 MHz · Main Kinematics Controller',
    specs: [
      'NXP i.MX RT1062 (1 MB RAM, 8 MB Flash)',
      'Runs 100 Hz Mecanum IK, 4x PID loops & Odometry',
      'Hardware quadrature interrupts for 4x 1320 CPR encoders',
      '20 kHz FlexPWM output to 4x BTS7960 drivers',
    ],
  },
  bno055: {
    id: 'bno055',
    name: 'Bosch BNO055 9-DOF IMU',
    subtitle: 'Absolute Orientation Sensor · I2C (0x28)',
    specs: [
      '3-axis Accelerometer + Gyroscope + Magnetometer',
      'On-chip sensor fusion outputs drift-free Yaw/Pitch/Roll',
      'Mounted on level-2 acrylic deck centered on Z-axis',
    ],
  },
  bts7960_drivers: {
    id: 'bts7960_drivers',
    name: '4x BTS7960 43A Motor Drivers',
    subtitle: 'Dual Half-Bridge High-Current H-Bridge Modules',
    specs: [
      'Up to 43A peak current per channel (5.5V–27V)',
      'Driven via RPWM / LPWM 20 kHz signals from Teensy 4.1',
      'Ribbed black aluminum heatsinks & screw terminals',
    ],
  },
  jgb370_motors: {
    id: 'jgb370_motors',
    name: '4x JGB370 12V DC Motors + 520 Encoder',
    subtitle: '1:30 Metal Gearbox · 1320 CPR Output Resolution',
    specs: [
      'Gear Ratio 1:30 · Base Encoder 44 CPR → 30 × 44 = 1320 CPR',
      'Rated 12V DC · ~330 RPM output speed',
      'Mounted in lower aluminum chassis bay',
    ],
  },
  mecanum_wheels: {
    id: 'mecanum_wheels',
    name: '4x 80mm Mecanum Wheels (X-Config)',
    subtitle: '±45° Offset Rubber Rollers · Omni-Directional Drive',
    specs: [
      'Machined 5-spoke aluminum hubs + 9 contoured barrel rollers/wheel',
      'True X-pattern roller cradle forks enable holonomic Vx, Vy, ω',
    ],
  },
  battery_12v: {
    id: 'battery_12v',
    name: '12V 3S Li-Ion Battery Pack',
    subtitle: 'Main Power Supply · XT60 Bus + Master Switch',
    specs: [
      'Nominal 12.0V (11.1V–12.6V) high-discharge pack',
      'Feeds 4x BTS7960 power rails & 5V buck to Teensy 4.1',
    ],
  },
  chassis: {
    id: 'chassis',
    name: 'Yahboom-Style Anodized Aluminum Chassis',
    subtitle: 'CNC Bent 6061 Aluminum Frame · Mint Green Finish',
    specs: [
      'Chamfered front/rear bumpers & oblong cable/weight slots',
      'Houses 4x JGB370 motors & 12V battery in lower bay',
    ],
  },
  spacer_deck: {
    id: 'spacer_deck',
    name: 'Level-2 Acrylic Electronics Deck & Brass Spacers',
    subtitle: '4x M3 42mm Brass Hex Standoffs + Smoked Polycarbonate Plate',
    specs: [
      'Elevates Teensy 4.1 & BNO055 cleanly above the 4x BTS7960 drivers',
      'Preserves full visibility and airflow to lower power stage',
    ],
  },
};

export interface RobotAssembly {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  benchStandGroup: THREE.Group;
  wheels: Record<WheelId, THREE.Group>;
  vectorGroup: THREE.Group;
  teensyLed: THREE.Mesh;
  updateVectors: (
    wheelSpeeds: WheelValues,
    bodyVel: BodyVelocity,
    showVectors: boolean,
  ) => void;
  setHighlight: (hwId: HardwarePartId | null) => void;
  dispose: () => void;
}

function tagHardware(obj: THREE.Object3D, hwId: HardwarePartId) {
  obj.traverse((child) => {
    child.userData.hwId = hwId;
  });
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 112 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createBatteryLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(24, 24, 464, 208);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(24, 24, 464, 36);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('BEAN LAB · 12V 3S Li-Ion', 40, 50);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px monospace';
  ctx.fillText('12.0V  5200mAh', 42, 128);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px monospace';
  ctx.fillText('3S2P · 30A BMS · XT60 OUTPUT', 42, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTeensySilkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f5132';
  ctx.fillRect(0, 0, 512, 160);

  // Gold solder pads along top and bottom edges
  ctx.fillStyle = '#eab308';
  for (let i = 0; i < 24; i++) {
    const x = 18 + i * 20;
    ctx.beginPath();
    ctx.arc(x, 16, 5.5, 0, Math.PI * 2);
    ctx.arc(x, 144, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // White silkscreen
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('TEENSY 4.1', 160, 58);
  ctx.font = '14px monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('i.MX RT1062 · 600MHz', 160, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBnoSilkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4c1d95';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, 200);
  ctx.lineTo(110, 200);
  ctx.moveTo(40, 200);
  ctx.lineTo(40, 130);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('BNO055', 66, 52);
  ctx.font = 'bold 20px monospace';
  ctx.fillText('9-DOF IMU', 66, 82);
  ctx.fillText('+X', 118, 206);
  ctx.fillText('+Y', 26, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addRoundedSlot(
  shape: THREE.Shape,
  cx: number,
  cz: number,
  length: number,
  width: number,
) {
  const r = width / 2;
  const halfStraight = length / 2 - r;
  const hole = new THREE.Path();
  hole.moveTo(cx - halfStraight, cz - r);
  hole.lineTo(cx + halfStraight, cz - r);
  hole.absarc(cx + halfStraight, cz, r, -Math.PI / 2, Math.PI / 2, false);
  hole.lineTo(cx - halfStraight, cz + r);
  hole.absarc(cx - halfStraight, cz, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  shape.holes.push(hole);
}

/**
 * Builds an 80mm diameter Mecanum Wheel with machined 5-spoke aluminum flanges,
 * hub bolts, brass hex coupler, ±45° angled roller-cradle forks, and 9 contoured barrel rollers
 */
function buildMecanumWheel(
  rollerSign: 1 | -1,
  zOutSign: 1 | -1,
  hubMat: THREE.Material,
  forkMat: THREE.Material,
  rubberMat: THREE.Material,
  steelMat: THREE.Material,
  brassMat: THREE.Material,
  disposables: { geometries: THREE.BufferGeometry[]; textures: THREE.Texture[] },
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const wheelRadius = 0.04; // 80mm OD
  const wheelWidth = 0.036;

  // Contoured barrel roller geometry (radius 0.009m at crown, length 0.025m)
  const rollerPts: THREE.Vector2[] = [];
  const rollerHalfLen = 0.0124;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 - 1; // -1 to 1
    const r = 0.009 * (1 - 0.30 * t * t);
    rollerPts.push(new THREE.Vector2(r, t * rollerHalfLen));
  }
  const rollerGeo = new THREE.LatheGeometry(rollerPts, 16);
  disposables.geometries.push(rollerGeo);

  const pinGeo = new THREE.CylinderGeometry(0.0015, 0.0015, 0.0295, 8);
  disposables.geometries.push(pinGeo);

  // Inner dark structural hub drum
  const innerCoreGeo = new THREE.CylinderGeometry(0.0245, 0.0245, wheelWidth * 0.72, 24);
  innerCoreGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(innerCoreGeo);
  const innerCore = new THREE.Mesh(innerCoreGeo, forkMat);
  innerCore.castShadow = true;
  wheelGroup.add(innerCore);

  // Twin machined aluminum outer rim rings (front & back faces of hub)
  const rimRingGeo = new THREE.TorusGeometry(0.0245, 0.0022, 8, 24);
  disposables.geometries.push(rimRingGeo);
  for (const side of [-1, 1]) {
    const ring = new THREE.Mesh(rimRingGeo, hubMat);
    ring.position.z = side * (wheelWidth * 0.35);
    wheelGroup.add(ring);
  }

  // Center aluminum hub boss
  const hubCapGeo = new THREE.CylinderGeometry(0.0105, 0.0105, wheelWidth * 0.84, 18);
  hubCapGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(hubCapGeo);
  const hubCap = new THREE.Mesh(hubCapGeo, hubMat);
  wheelGroup.add(hubCap);

  // Outward-facing brass hex motor-shaft coupler + stainless center axle bolt
  const couplerGeo = new THREE.CylinderGeometry(0.0056, 0.0056, 0.011, 6);
  couplerGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(couplerGeo);
  const coupler = new THREE.Mesh(couplerGeo, brassMat);
  coupler.position.z = zOutSign * (wheelWidth * 0.44);
  wheelGroup.add(coupler);

  const centerBoltGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 0.004, 12);
  centerBoltGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(centerBoltGeo);
  const centerBolt = new THREE.Mesh(centerBoltGeo, steelMat);
  centerBolt.position.z = zOutSign * (wheelWidth * 0.56);
  wheelGroup.add(centerBolt);

  // 5 machined radial spokes + 5 stainless M3 hub flange bolts on outer face
  const spokeGeo = new THREE.BoxGeometry(0.0058, 0.048, wheelWidth * 0.72);
  const flangeBoltGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 0.003, 8);
  flangeBoltGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(spokeGeo, flangeBoltGeo);

  for (let s = 0; s < 5; s++) {
    const a = (s * Math.PI * 2) / 5;
    const spoke = new THREE.Mesh(spokeGeo, hubMat);
    spoke.rotation.z = a;
    wheelGroup.add(spoke);

    const bolt = new THREE.Mesh(flangeBoltGeo, steelMat);
    bolt.position.set(
      Math.cos(a) * 0.0072,
      Math.sin(a) * 0.0072,
      zOutSign * (wheelWidth * 0.43),
    );
    wheelGroup.add(bolt);
  }

  // 9 Barrel Rollers + angled aluminum/gunmetal cradle fork brackets (Yahboom X-config)
  const rollerOrbitR = wheelRadius - 0.009;
  const rollerCount = 9;
  const forkGeo = new THREE.BoxGeometry(0.0145, 0.0072, 0.0024);
  disposables.geometries.push(forkGeo);

  for (let i = 0; i < rollerCount; i++) {
    const angle = (i / rollerCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.position.set(
      Math.cos(angle) * rollerOrbitR,
      Math.sin(angle) * rollerOrbitR,
      0,
    );
    holder.rotation.z = angle;

    const rollerTilt = new THREE.Group();
    // Tilt roller around radial X axis by ±45 deg for true Mecanum X-pattern
    rollerTilt.rotation.x = rollerSign * (Math.PI / 4);

    const rollerMesh = new THREE.Mesh(rollerGeo, rubberMat);
    rollerMesh.rotation.x = Math.PI / 2;
    rollerMesh.castShadow = true;
    rollerMesh.receiveShadow = true;
    rollerTilt.add(rollerMesh);

    const pinMesh = new THREE.Mesh(pinGeo, steelMat);
    pinMesh.rotation.x = Math.PI / 2;
    rollerTilt.add(pinMesh);

    // Pair of angled fork brackets physically cradling both pin ends back to the hub drum
    for (const endSign of [-1, 1]) {
      const fork = new THREE.Mesh(forkGeo, forkMat);
      fork.position.set(-0.0068, 0, endSign * 0.0136);
      fork.castShadow = true;
      rollerTilt.add(fork);
    }

    holder.add(rollerTilt);
    wheelGroup.add(holder);
  }

  return wheelGroup;
}

/**
 * Builds a BTS7960 43A H-Bridge Motor Driver Module
 */
function buildBts7960Module(
  pcbMat: THREE.Material,
  heatsinkMat: THREE.Material,
  terminalMat: THREE.Material,
  pinMat: THREE.Material,
  disposables: { geometries: THREE.BufferGeometry[] },
): THREE.Group {
  const grp = new THREE.Group();

  // Blue/dark PCB (43mm x 43mm)
  const pcbGeo = new THREE.BoxGeometry(0.043, 0.0022, 0.043);
  disposables.geometries.push(pcbGeo);
  const pcb = new THREE.Mesh(pcbGeo, pcbMat);
  pcb.castShadow = true;
  grp.add(pcb);

  // Dual ribbed aluminum heatsink blocks on underside/topside
  const sinkBaseGeo = new THREE.BoxGeometry(0.038, 0.005, 0.014);
  const finGeo = new THREE.BoxGeometry(0.038, 0.011, 0.0018);
  disposables.geometries.push(sinkBaseGeo, finGeo);

  const sinkBase = new THREE.Mesh(sinkBaseGeo, heatsinkMat);
  sinkBase.position.set(0, 0.0036, -0.008);
  sinkBase.castShadow = true;
  grp.add(sinkBase);

  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(finGeo, heatsinkMat);
    fin.position.set(0, 0.009, -0.008 + f * 0.0031);
    fin.castShadow = true;
    grp.add(fin);
  }

  // Green 4-way high-current screw terminal block (B+, B-, M+, M-)
  const termGeo = new THREE.BoxGeometry(0.032, 0.010, 0.009);
  disposables.geometries.push(termGeo);
  const term = new THREE.Mesh(termGeo, terminalMat);
  term.position.set(0, 0.006, 0.014);
  term.castShadow = true;
  grp.add(term);

  // Screw heads on terminal
  const screwGeo = new THREE.CylinderGeometry(0.002, 0.002, 0.002, 10);
  disposables.geometries.push(screwGeo);
  for (let i = -1.5; i <= 1.5; i += 1) {
    const screw = new THREE.Mesh(screwGeo, pinMat);
    screw.position.set(i * 0.0075, 0.0115, 0.014);
    grp.add(screw);
  }

  // 8-pin logic header
  const hdrGeo = new THREE.BoxGeometry(0.020, 0.006, 0.005);
  disposables.geometries.push(hdrGeo);
  const hdr = new THREE.Mesh(hdrGeo, pinMat);
  hdr.position.set(0, 0.004, 0.004);
  grp.add(hdr);

  return grp;
}

/**
 * Builds a JGB370 12V DC Motor with 1:30 Gearbox & Rear 520 Quadrature Encoder
 */
function buildJgb370Motor(
  gearMat: THREE.Material,
  canMat: THREE.Material,
  encPcbMat: THREE.Material,
  blackPlasticMat: THREE.Material,
  disposables: { geometries: THREE.BufferGeometry[] },
): THREE.Group {
  const grp = new THREE.Group();

  // Gearbox cylinder (37mm diameter -> r=0.0165m, len=0.022m)
  const gearGeo = new THREE.CylinderGeometry(0.0165, 0.0165, 0.022, 18);
  gearGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(gearGeo);
  const gearbox = new THREE.Mesh(gearGeo, gearMat);
  gearbox.position.z = 0.032;
  gearbox.castShadow = true;
  grp.add(gearbox);

  // Output shaft extending toward wheel
  const shaftGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.016, 12);
  shaftGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(shaftGeo);
  const shaft = new THREE.Mesh(shaftGeo, gearMat);
  shaft.position.z = 0.049;
  grp.add(shaft);

  // 370 motor steel can
  const canGeo = new THREE.CylinderGeometry(0.0122, 0.0122, 0.031, 16);
  canGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(canGeo);
  const can = new THREE.Mesh(canGeo, canMat);
  can.position.z = 0.006;
  can.castShadow = true;
  grp.add(can);

  // Rear 520 Encoder cap & green PCB + Hall disc
  const encCapGeo = new THREE.CylinderGeometry(0.0125, 0.0125, 0.005, 16);
  encCapGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(encCapGeo);
  const encCap = new THREE.Mesh(encCapGeo, blackPlasticMat);
  encCap.position.z = -0.011;
  grp.add(encCap);

  const encPcbGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.0022, 16);
  encPcbGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(encPcbGeo);
  const encPcb = new THREE.Mesh(encPcbGeo, encPcbMat);
  encPcb.position.z = -0.015;
  grp.add(encPcb);

  return grp;
}

export function createMecanumRobot(): RobotAssembly {
  const disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.materials.push(m);
    return m;
  };

  const brushedMap = createBrushedMetalTexture();
  disposables.textures.push(brushedMap);

  // Signature Yahboom anodized mint-green aluminum
  const greenChassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4ad295,
      metalness: 0.65,
      roughness: 0.3,
      bumpMap: brushedMap,
      bumpScale: 0.0005,
    }),
  );

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.35,
    }),
  );

  const silverAlumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.88,
      roughness: 0.22,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a430,
      metalness: 0.86,
      roughness: 0.24,
    }),
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1e22,
      metalness: 0.04,
      roughness: 0.84,
    }),
  );

  const heatsinkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x18181b,
      metalness: 0.65,
      roughness: 0.36,
    }),
  );

  const driverPcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a8a,
      metalness: 0.15,
      roughness: 0.45,
    }),
  );

  const terminalGreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      metalness: 0.05,
      roughness: 0.5,
    }),
  );

  const encoderPcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      metalness: 0.15,
      roughness: 0.45,
    }),
  );

  const acrylicDeckMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.05,
      roughness: 0.12,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      clearcoat: 0.8,
    }),
  );

  const batteryLabelTex = createBatteryLabelTexture();
  disposables.textures.push(batteryLabelTex);
  const batteryMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: batteryLabelTex,
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.08,
    }),
  );

  const teensyTex = createTeensySilkTexture();
  disposables.textures.push(teensyTex);
  const teensyPcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: teensyTex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.15,
    }),
  );

  const bnoTex = createBnoSilkTexture();
  disposables.textures.push(bnoTex);
  const bnoPcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bnoTex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.15,
    }),
  );

  const chipBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.55,
      metalness: 0.1,
    }),
  );

  const yellowPlasticMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.4,
      metalness: 0.05,
    }),
  );

  const ledAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    }),
  );

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // =========================================================================
  // 1. YAHBOOM GREEN ANODIZED CHASSIS (Primary Silhouette)
  // =========================================================================
  const chassisGroup = new THREE.Group();
  const deckY = 0.082; // Top aluminum plate height (above 80mm wheels)
  const plateThick = 0.003;

  // Main top plate with 4 signature oblong cutouts
  const deckShape = new THREE.Shape();
  const halfL = 0.132;
  const halfW = 0.082;
  const chamfer = 0.01;
  deckShape.moveTo(-halfL + chamfer, -halfW);
  deckShape.lineTo(halfL - chamfer, -halfW);
  deckShape.lineTo(halfL, -halfW + chamfer);
  deckShape.lineTo(halfL, halfW - chamfer);
  deckShape.lineTo(halfL - chamfer, halfW);
  deckShape.lineTo(-halfL + chamfer, halfW);
  deckShape.lineTo(-halfL, halfW - chamfer);
  deckShape.lineTo(-halfL, -halfW + chamfer);
  deckShape.closePath();

  // 4 signature Yahboom slots along X
  addRoundedSlot(deckShape, -0.078, 0, 0.022, 0.095);
  addRoundedSlot(deckShape, -0.026, 0, 0.022, 0.095);
  addRoundedSlot(deckShape, 0.026, 0, 0.022, 0.095);
  addRoundedSlot(deckShape, 0.078, 0, 0.022, 0.095);

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: plateThick,
    bevelEnabled: true,
    bevelThickness: 0.0006,
    bevelSize: 0.0006,
    bevelSegments: 2,
  });
  deckGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(deckGeo);

  const topDeckMesh = new THREE.Mesh(deckGeo, greenChassisMat);
  topDeckMesh.position.y = deckY;
  topDeckMesh.castShadow = true;
  topDeckMesh.receiveShadow = true;
  chassisGroup.add(topDeckMesh);

  // Side bent skirt plates (±Z)
  const skirtGeo = new THREE.BoxGeometry(0.244, 0.056, 0.0028);
  disposables.geometries.push(skirtGeo);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, greenChassisMat);
    skirt.position.set(0, deckY - 0.029, side * 0.0805);
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    chassisGroup.add(skirt);
  }

  // Front & rear bumper plates (±X)
  const bumperGeo = new THREE.BoxGeometry(0.0028, 0.056, 0.142);
  disposables.geometries.push(bumperGeo);
  for (const end of [-1, 1]) {
    const bumper = new THREE.Mesh(bumperGeo, greenChassisMat);
    bumper.position.set(end * 0.1305, deckY - 0.029, 0);
    bumper.castShadow = true;
    bumper.receiveShadow = true;
    chassisGroup.add(bumper);
  }

  // 4x 45-degree corner chamfer plates closing the Yahboom sheet-metal corners
  const cornerGeo = new THREE.BoxGeometry(0.0028, 0.056, 0.016);
  disposables.geometries.push(cornerGeo);
  for (const ex of [-1, 1]) {
    for (const ez of [-1, 1]) {
      const corner = new THREE.Mesh(cornerGeo, greenChassisMat);
      corner.position.set(ex * 0.126, deckY - 0.029, ez * 0.076);
      corner.rotation.y = ex * ez * (Math.PI / 4);
      corner.castShadow = true;
      chassisGroup.add(corner);
    }
  }

  // Front Heading Marker (+X front bumper: dark bezel, dual bright headlight LEDs, center amber beacon)
  const frontBezelGeo = new THREE.BoxGeometry(0.004, 0.018, 0.096);
  const frontLedGeo = new THREE.BoxGeometry(0.0032, 0.008, 0.018);
  const frontCenterBarGeo = new THREE.BoxGeometry(0.0035, 0.008, 0.022);

  // Precision extruded forward heading arrow pointing strictly +X (zero axis ambiguity)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0.016, 0);
  arrowShape.lineTo(-0.004, 0.014);
  arrowShape.lineTo(-0.001, 0.0055);
  arrowShape.lineTo(-0.016, 0.0055);
  arrowShape.lineTo(-0.016, -0.0055);
  arrowShape.lineTo(-0.001, -0.0055);
  arrowShape.lineTo(-0.004, -0.014);
  arrowShape.closePath();

  const frontArrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
    depth: 0.0026,
    bevelEnabled: false,
  });
  frontArrowGeo.rotateX(-Math.PI / 2); // Shape +X stays +X, depth extrudes +Y
  disposables.geometries.push(frontBezelGeo, frontLedGeo, frontCenterBarGeo, frontArrowGeo);

  const frontLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );
  const headingOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.3,
      roughness: 0.3,
      metalness: 0.12,
    }),
  );

  const frontBezel = new THREE.Mesh(frontBezelGeo, darkMetalMat);
  frontBezel.position.set(0.132, deckY - 0.026, 0);
  chassisGroup.add(frontBezel);

  for (const lz of [-0.034, 0.034]) {
    const headlight = new THREE.Mesh(frontLedGeo, frontLedMat);
    headlight.position.set(0.1335, deckY - 0.026, lz);
    chassisGroup.add(headlight);
  }

  const bumperCenterLed = new THREE.Mesh(frontCenterBarGeo, headingOrangeMat);
  bumperCenterLed.position.set(0.1335, deckY - 0.026, 0);
  chassisGroup.add(bumperCenterLed);

  // Lower aluminum belly tray holding motors & battery
  const bellyGeo = new THREE.BoxGeometry(0.248, 0.0025, 0.156);
  disposables.geometries.push(bellyGeo);
  const belly = new THREE.Mesh(bellyGeo, greenChassisMat);
  belly.position.y = 0.023;
  belly.castShadow = true;
  belly.receiveShadow = true;
  chassisGroup.add(belly);

  tagHardware(chassisGroup, 'chassis');
  bodyGroup.add(chassisGroup);

  // =========================================================================
  // 2. 12V BATTERY PACK (Lower Bay, visible through slots & sides)
  // =========================================================================
  const batteryGroup = new THREE.Group();
  const battBodyGeo = new THREE.BoxGeometry(0.115, 0.028, 0.068);
  disposables.geometries.push(battBodyGeo);
  const battBody = new THREE.Mesh(battBodyGeo, batteryMat);
  battBody.position.set(0, 0.039, 0);
  battBody.castShadow = true;
  batteryGroup.add(battBody);

  // XT60 yellow plug & power switch
  const xt60Geo = new THREE.BoxGeometry(0.016, 0.01, 0.016);
  disposables.geometries.push(xt60Geo);
  const xt60 = new THREE.Mesh(xt60Geo, yellowPlasticMat);
  xt60.position.set(0.068, 0.04, 0.022);
  batteryGroup.add(xt60);

  tagHardware(batteryGroup, 'battery_12v');
  bodyGroup.add(batteryGroup);

  // =========================================================================
  // 3. 4x JGB370 12V DC MOTORS + 1:30 GEARBOX + 520 ENCODERS (1320 CPR)
  // =========================================================================
  const motorsGroup = new THREE.Group();
  const motorPositions: Array<{ id: WheelId; x: number; zSign: 1 | -1 }> = [
    { id: 'fl', x: 0.095, zSign: -1 },
    { id: 'fr', x: 0.095, zSign: 1 },
    { id: 'rl', x: -0.095, zSign: -1 },
    { id: 'rr', x: -0.095, zSign: 1 },
  ];

  for (const mp of motorPositions) {
    const motor = buildJgb370Motor(
      steelMat,
      silverAlumMat,
      encoderPcbMat,
      darkMetalMat,
      disposables,
    );
    motor.position.set(mp.x, 0.04, mp.zSign * 0.045);
    if (mp.zSign === -1) {
      motor.rotation.y = Math.PI;
    }
    motorsGroup.add(motor);
  }
  tagHardware(motorsGroup, 'jgb370_motors');
  bodyGroup.add(motorsGroup);

  // =========================================================================
  // 4. 4x MECANUM WHEELS (80mm OD, bottom touches y=0, real Top-View X-config)
  // =========================================================================
  const wheelSpecs: Array<{
    id: WheelId;
    x: number;
    z: number;
    rollerSign: 1 | -1;
    zOutSign: 1 | -1;
  }> = [
    { id: 'fl', x: 0.095, z: -0.108, rollerSign: -1, zOutSign: -1 },
    { id: 'fr', x: 0.095, z: 0.108, rollerSign: 1, zOutSign: 1 },
    { id: 'rl', x: -0.095, z: -0.108, rollerSign: 1, zOutSign: -1 },
    { id: 'rr', x: -0.095, z: 0.108, rollerSign: -1, zOutSign: 1 },
  ];

  const wheels = {} as Record<WheelId, THREE.Group>;
  for (const ws of wheelSpecs) {
    const wheel = buildMecanumWheel(
      ws.rollerSign,
      ws.zOutSign,
      silverAlumMat,
      darkMetalMat,
      rubberMat,
      steelMat,
      brassMat,
      disposables,
    );
    wheel.position.set(ws.x, 0.04, ws.z);
    tagHardware(wheel, 'mecanum_wheels');
    bodyGroup.add(wheel);
    wheels[ws.id] = wheel;
  }

  // =========================================================================
  // 5. 4x BTS7960 43A MOTOR DRIVERS (Mounted symmetrically on main green deck)
  // =========================================================================
  const driversGroup = new THREE.Group();
  const driverPositions = [
    { x: 0.068, z: -0.048, rotY: 0 },
    { x: 0.068, z: 0.048, rotY: Math.PI },
    { x: -0.068, z: -0.048, rotY: 0 },
    { x: -0.068, z: 0.048, rotY: Math.PI },
  ];
  for (const dp of driverPositions) {
    const drv = buildBts7960Module(
      driverPcbMat,
      heatsinkMat,
      terminalGreenMat,
      silverAlumMat,
      disposables,
    );
    drv.position.set(dp.x, deckY + 0.0055, dp.z);
    drv.rotation.y = dp.rotY;
    driversGroup.add(drv);
  }
  tagHardware(driversGroup, 'bts7960_drivers');
  bodyGroup.add(driversGroup);

  // =========================================================================
  // 6. TIER-2 SPACER STANDOFFS & ACRYLIC ELECTRONICS DECK
  // =========================================================================
  const spacerDeckGroup = new THREE.Group();
  const upperDeckY = deckY + 0.044; // 44mm above main green deck
  const standoffGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.043, 6);
  const screwCapGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.003, 12);
  disposables.geometries.push(standoffGeo, screwCapGeo);

  const standoffOffsets = [
    [-0.108, -0.068],
    [0.108, -0.068],
    [-0.108, 0.068],
    [0.108, 0.068],
  ];
  for (const [sx, sz] of standoffOffsets) {
    const pillar = new THREE.Mesh(standoffGeo, brassMat);
    pillar.position.set(sx, deckY + 0.0215, sz);
    pillar.castShadow = true;
    spacerDeckGroup.add(pillar);

    const screw = new THREE.Mesh(screwCapGeo, steelMat);
    screw.position.set(sx, upperDeckY + 0.003, sz);
    spacerDeckGroup.add(screw);
  }

  const upperDeckGeo = new THREE.BoxGeometry(0.236, 0.0032, 0.152);
  disposables.geometries.push(upperDeckGeo);
  const upperDeck = new THREE.Mesh(upperDeckGeo, acrylicDeckMat);
  upperDeck.position.set(0, upperDeckY, 0);
  upperDeck.renderOrder = 2;
  spacerDeckGroup.add(upperDeck);

  // Thin edge trim frame around acrylic plate so edges catch studio light crisply
  const edgesGeo = new THREE.EdgesGeometry(upperDeckGeo);
  disposables.geometries.push(edgesGeo);
  const edgesMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.6 }),
  );
  const deckEdges = new THREE.LineSegments(edgesGeo, edgesMat);
  deckEdges.position.copy(upperDeck.position);
  spacerDeckGroup.add(deckEdges);

  // Upper acrylic deck Front Heading Arrow (+X nose, always razor-sharp from Top/Iso)
  const upperFrontOutline = new THREE.Mesh(frontArrowGeo, darkMetalMat);
  upperFrontOutline.scale.set(1.18, 0.7, 1.18);
  upperFrontOutline.position.set(0.098, upperDeckY + 0.0018, 0);
  spacerDeckGroup.add(upperFrontOutline);

  const upperFrontArrow = new THREE.Mesh(frontArrowGeo, headingOrangeMat);
  upperFrontArrow.position.set(0.098, upperDeckY + 0.0026, 0);
  spacerDeckGroup.add(upperFrontArrow);

  tagHardware(spacerDeckGroup, 'spacer_deck');
  bodyGroup.add(spacerDeckGroup);

  // =========================================================================
  // 7. TEENSY 4.1 MICROCONTROLLER (Upper Deck)
  // =========================================================================
  const teensyGroup = new THREE.Group();
  const teensyY = upperDeckY + 0.008;

  // Dual female pin headers
  const headerGeo = new THREE.BoxGeometry(0.062, 0.006, 0.0026);
  disposables.geometries.push(headerGeo);
  for (const hz of [-0.0075, 0.0075]) {
    const hdr = new THREE.Mesh(headerGeo, chipBlackMat);
    hdr.position.set(0, -0.003, hz);
    teensyGroup.add(hdr);
  }

  // Teensy 4.1 PCB (61mm x 18mm)
  const teensyPcbGeo = new THREE.BoxGeometry(0.064, 0.002, 0.02);
  disposables.geometries.push(teensyPcbGeo);
  const teensyPcb = new THREE.Mesh(teensyPcbGeo, teensyPcbMat);
  teensyPcb.castShadow = true;
  teensyGroup.add(teensyPcb);

  // NXP i.MX RT1062 MCU chip
  const mcuGeo = new THREE.BoxGeometry(0.013, 0.0022, 0.013);
  disposables.geometries.push(mcuGeo);
  const mcu = new THREE.Mesh(mcuGeo, chipBlackMat);
  mcu.position.set(0.004, 0.0018, 0);
  teensyGroup.add(mcu);

  // Micro-USB port (front +X edge of Teensy)
  const usbGeo = new THREE.BoxGeometry(0.007, 0.0038, 0.0085);
  disposables.geometries.push(usbGeo);
  const usb = new THREE.Mesh(usbGeo, silverAlumMat);
  usb.position.set(0.030, 0.0025, 0);
  teensyGroup.add(usb);

  // MicroSD card slot (rear -X edge of Teensy)
  const sdGeo = new THREE.BoxGeometry(0.014, 0.0025, 0.012);
  disposables.geometries.push(sdGeo);
  const sdSlot = new THREE.Mesh(sdGeo, silverAlumMat);
  sdSlot.position.set(-0.024, 0.002, 0);
  teensyGroup.add(sdSlot);

  // Teensy pin-13 status LED
  const ledGeo = new THREE.BoxGeometry(0.003, 0.0018, 0.002);
  disposables.geometries.push(ledGeo);
  const teensyLed = new THREE.Mesh(ledGeo, ledAmberMat);
  teensyLed.position.set(0.018, 0.0018, -0.005);
  teensyGroup.add(teensyLed);

  teensyGroup.position.set(-0.02, teensyY, 0);
  tagHardware(teensyGroup, 'teensy41');
  bodyGroup.add(teensyGroup);

  // =========================================================================
  // 8. BOSCH BNO055 9-DOF IMU (Upper Deck, Center-Front)
  // =========================================================================
  const bnoGroup = new THREE.Group();
  const bnoPcbGeo = new THREE.BoxGeometry(0.028, 0.002, 0.026);
  disposables.geometries.push(bnoPcbGeo);
  const bnoPcb = new THREE.Mesh(bnoPcbGeo, bnoPcbMat);
  bnoPcb.castShadow = true;
  bnoGroup.add(bnoPcb);

  const bnoIcGeo = new THREE.BoxGeometry(0.006, 0.0018, 0.006);
  disposables.geometries.push(bnoIcGeo);
  const bnoIc = new THREE.Mesh(bnoIcGeo, chipBlackMat);
  bnoIc.position.set(0, 0.0018, 0);
  bnoGroup.add(bnoIc);

  bnoGroup.position.set(0.056, upperDeckY + 0.004, 0);
  tagHardware(bnoGroup, 'bno055');
  bodyGroup.add(bnoGroup);

  // =========================================================================
  // 9. WIRING HARNESS (Teensy -> BTS7960 & BNO055)
  // =========================================================================
  const wireRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 }),
  );
  const wireBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 }),
  );
  const wireYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 }),
  );

  const wireRoutes: Array<{ pts: THREE.Vector3[]; mat: THREE.Material }> = [
    // I2C harness Teensy -> BNO055
    {
      pts: [
        new THREE.Vector3(0.012, teensyY, 0.005),
        new THREE.Vector3(0.028, upperDeckY + 0.014, 0.012),
        new THREE.Vector3(0.044, upperDeckY + 0.005, 0.004),
      ],
      mat: wireYellowMat,
    },
    // Signal bundles Teensy -> 4x BTS7960 drivers
    {
      pts: [
        new THREE.Vector3(-0.015, teensyY - 0.002, -0.01),
        new THREE.Vector3(0.03, upperDeckY - 0.01, -0.038),
        new THREE.Vector3(0.068, deckY + 0.012, -0.044),
      ],
      mat: wireBlueMat,
    },
    {
      pts: [
        new THREE.Vector3(-0.015, teensyY - 0.002, 0.01),
        new THREE.Vector3(0.03, upperDeckY - 0.01, 0.038),
        new THREE.Vector3(0.068, deckY + 0.012, 0.044),
      ],
      mat: wireBlueMat,
    },
    {
      pts: [
        new THREE.Vector3(-0.038, teensyY - 0.002, -0.01),
        new THREE.Vector3(-0.056, upperDeckY - 0.012, -0.036),
        new THREE.Vector3(-0.068, deckY + 0.012, -0.044),
      ],
      mat: wireRedMat,
    },
    {
      pts: [
        new THREE.Vector3(-0.038, teensyY - 0.002, 0.01),
        new THREE.Vector3(-0.056, upperDeckY - 0.012, 0.036),
        new THREE.Vector3(-0.068, deckY + 0.012, 0.044),
      ],
      mat: wireRedMat,
    },
  ];

  for (const wr of wireRoutes) {
    const curve = new THREE.CatmullRomCurve3(wr.pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 14, 0.0018, 6, false);
    disposables.geometries.push(tubeGeo);
    const wireMesh = new THREE.Mesh(tubeGeo, wr.mat);
    bodyGroup.add(wireMesh);
  }

  // =========================================================================
  // 10. BENCH CALIBRATION LIFT STAND (Visible in 'bench' floating vector mode)
  // =========================================================================
  const benchStandGroup = new THREE.Group();
  const standBaseGeo = new THREE.BoxGeometry(0.18, 0.008, 0.14);
  const standColGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.072, 16);
  const standTopGeo = new THREE.BoxGeometry(0.14, 0.006, 0.1);
  disposables.geometries.push(standBaseGeo, standColGeo, standTopGeo);

  const standBase = new THREE.Mesh(standBaseGeo, darkMetalMat);
  standBase.position.y = 0.004;
  standBase.receiveShadow = true;
  benchStandGroup.add(standBase);

  const standCol = new THREE.Mesh(standColGeo, silverAlumMat);
  standCol.position.y = 0.042;
  standCol.castShadow = true;
  benchStandGroup.add(standCol);

  const standTop = new THREE.Mesh(standTopGeo, darkMetalMat);
  standTop.position.y = 0.078;
  benchStandGroup.add(standTop);

  benchStandGroup.visible = false;
  root.add(benchStandGroup);

  // =========================================================================
  // 11. 3D KINEMATIC FORCE & VELOCITY VECTOR ARROWS
  // =========================================================================
  const vectorGroup = new THREE.Group();
  bodyGroup.add(vectorGroup);

  const createVectorArrow = (color: number) => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({ color }),
    );
    const shaftGeo = new THREE.CylinderGeometry(0.003, 0.003, 1, 10);
    shaftGeo.translate(0, 0.5, 0);
    shaftGeo.rotateZ(-Math.PI / 2); // Point along +X by default
    const headGeo = new THREE.ConeGeometry(0.009, 0.024, 12);
    headGeo.rotateZ(-Math.PI / 2);
    disposables.geometries.push(shaftGeo, headGeo);

    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeo, mat);
    const head = new THREE.Mesh(headGeo, mat);
    arrow.add(shaft);
    arrow.add(head);
    return { arrow, shaft, head };
  };

  const rollerArrows: Record<WheelId, ReturnType<typeof createVectorArrow>> = {
    fl: createVectorArrow(0x2563eb),
    fr: createVectorArrow(0x2563eb),
    rl: createVectorArrow(0x2563eb),
    rr: createVectorArrow(0x2563eb),
  };

  const spinArrows: Record<WheelId, ReturnType<typeof createVectorArrow>> = {
    fl: createVectorArrow(0x059669),
    fr: createVectorArrow(0x059669),
    rl: createVectorArrow(0x059669),
    rr: createVectorArrow(0x059669),
  };

  const netVelArrow = createVectorArrow(0xe11d48);

  // Curved per-wheel rotational spin direction arcs (↻ CW = forward +omega, ↺ CCW = reverse -omega)
  const spinArcMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const arcRadius = 0.052;
  const arcStart = 0.14 * Math.PI;
  const arcSweep = 0.72 * Math.PI;
  const spinArcGeo = new THREE.TorusGeometry(arcRadius, 0.0028, 8, 24, arcSweep);
  const spinArcHeadGeo = new THREE.ConeGeometry(0.0082, 0.019, 10);
  disposables.geometries.push(spinArcGeo, spinArcHeadGeo);

  const createCurvedSpinArrow = () => {
    const grp = new THREE.Group();
    const arc = new THREE.Mesh(spinArcGeo, spinArcMat);
    arc.rotation.z = arcStart;
    grp.add(arc);

    // Arrowhead at right tip (phi = arcStart) pointing CW tangent (+Y rotated by arcStart - PI)
    const head = new THREE.Mesh(spinArcHeadGeo, spinArcMat);
    head.position.set(
      Math.cos(arcStart) * arcRadius,
      Math.sin(arcStart) * arcRadius,
      0,
    );
    head.rotation.z = arcStart - Math.PI;
    grp.add(head);
    return grp;
  };

  const spinCurvedArrows: Record<WheelId, THREE.Group> = {
    fl: createCurvedSpinArrow(),
    fr: createCurvedSpinArrow(),
    rl: createCurvedSpinArrow(),
    rr: createCurvedSpinArrow(),
  };

  for (const ws of wheelSpecs) {
    const zOut = ws.z < 0 ? -0.136 : 0.136;
    const ra = rollerArrows[ws.id].arrow;
    ra.position.set(ws.x, 0.098, zOut);
    vectorGroup.add(ra);

    const sa = spinArrows[ws.id].arrow;
    sa.position.set(ws.x, 0.045, zOut);
    vectorGroup.add(sa);

    const sca = spinCurvedArrows[ws.id];
    sca.position.set(ws.x, 0.04, ws.z < 0 ? -0.131 : 0.131);
    vectorGroup.add(sca);
  }
  netVelArrow.arrow.position.set(0, upperDeckY + 0.056, 0);
  vectorGroup.add(netVelArrow.arrow);

  const setArrowLength = (
    item: ReturnType<typeof createVectorArrow>,
    length: number,
  ) => {
    if (length < 0.012) {
      item.arrow.visible = false;
      return;
    }
    item.arrow.visible = true;
    const shaftLen = Math.max(0.005, length - 0.022);
    item.shaft.scale.set(shaftLen, 1, 1);
    item.head.position.set(shaftLen + 0.01, 0, 0);
  };

  const updateVectors = (
    wheelSpeeds: WheelValues,
    bodyVel: BodyVelocity,
    showVectors: boolean,
  ) => {
    vectorGroup.visible = showVectors;
    if (!showVectors) return;

    const thrusts = computeRollerThrustVectors(wheelSpeeds);
    const maxOmega = 35;

    (Object.keys(thrusts) as WheelId[]).forEach((id) => {
      const t = thrusts[id];
      const wVal = wheelSpeeds[id];
      const normW = Math.min(1.1, Math.abs(wVal) / maxOmega);

      // Roller 45° thrust force arrow (in robot frame: +X forward, -Z left)
      const fLen = normW * 0.14;
      const forceAngle = Math.atan2(-t.fy, t.fx); // atan2(worldZ_local, worldX_local) -> rotation.y = -angle
      rollerArrows[id].arrow.rotation.y = -forceAngle;
      setArrowLength(rollerArrows[id], fLen);

      // Tangential wheel spin arrow along ±X
      const sLen = normW * 0.11;
      spinArrows[id].arrow.rotation.y = wVal >= 0 ? 0 : Math.PI;
      setArrowLength(spinArrows[id], sLen);

      // Curved wheel rotation direction arc (↻ CW for +omega, mirrored ↺ CCW for -omega)
      const sca = spinCurvedArrows[id];
      if (Math.abs(wVal) > 0.35) {
        sca.visible = true;
        sca.scale.x = wVal >= 0 ? 1 : -1;
      } else {
        sca.visible = false;
      }
    });

    // Net velocity vector above Teensy/BNO055
    const speedMag = Math.hypot(bodyVel.vx, bodyVel.vy);
    const netLen = Math.min(0.24, speedMag * 0.22);
    if (netLen < 0.012) {
      netVelArrow.arrow.visible = false;
    } else {
      const netAngle = Math.atan2(-bodyVel.vy, bodyVel.vx);
      netVelArrow.arrow.rotation.y = -netAngle;
      setArrowLength(netVelArrow, netLen);
    }
  };

  // Highlight selected hardware component subtly via emissive tint
  const originalEmissives = new Map<THREE.Mesh, THREE.Color>();
  const setHighlight = (hwId: HardwarePartId | null) => {
    bodyGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        if (child === teensyLed) return;
        if (!originalEmissives.has(child)) {
          originalEmissives.set(child, child.material.emissive.clone());
        }
        const match = hwId !== null && child.userData.hwId === hwId;
        if (match) {
          // Clone material once per highlighted mesh if shared, or tint cleanly
          if (!child.userData._matCloned) {
            child.material = child.material.clone();
            disposables.materials.push(child.material);
            child.userData._matCloned = true;
          }
          child.material.emissive.setHex(0x2563eb);
          child.material.emissiveIntensity = 0.28;
        } else if (child.userData._matCloned) {
          const orig = originalEmissives.get(child);
          if (orig) child.material.emissive.copy(orig);
          child.material.emissiveIntensity = 1;
        }
      }
    });
  };

  return {
    root,
    bodyGroup,
    benchStandGroup,
    wheels,
    vectorGroup,
    teensyLed,
    updateVectors,
    setHighlight,
    dispose: () => {
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((t) => t.dispose());
    },
  };
}
