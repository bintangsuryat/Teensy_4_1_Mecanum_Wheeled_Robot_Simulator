import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createMecanumRobot,
  type HardwarePartId,
} from '../three/robotBuilder';
import { createLabEnvironment } from '../three/labEnvironment';
import type { ViewCubeHandles } from './ViewCube';
import {
  cameraOffsetToAngles,
  matrixWorldInverseToCss3d,
} from '../sim/viewCubeMath';
import {
  type BodyVelocity,
  type MissionState,
  type PidGains,
  type RobotGeometryParams,
  type RobotPose,
  type SimTelemetry,
  type WheelId,
  type WheelValues,
  bodyToWheelSpeeds,
  clampWheelSpeedsProportional,
  computeHolonomicWaypointCommand,
  integrateOdometry,
  normalizeAngle,
  radPerSecToRpm,
  radToEncoderTicks,
  rpmToRadPerSec,
  stepMotorPlant,
  stepPid,
  wheelSpeedsToBody,
} from '../sim/kinematics';

export type CameraPreset = 'isometric' | 'top' | 'side' | 'closeup' | 'follow';

export interface SimControlBridge {
  resetPose: () => void;
  injectStepPulse: () => void;
  setSerialVel: (vx: number, vy: number, omega: number) => void;
  setViewOrientation: (dir: [number, number, number], distance?: number) => void;
  rotateViewAngle: (direction: -1 | 1) => void;
  orbitByDelta: (dThetaRad: number, dPhiRad: number) => void;
}

interface RobotViewportProps {
  mode: 'ground' | 'bench';
  showVectors: boolean;
  cameraPreset: CameraPreset | null;
  cameraTrigger: number;
  joystickVel: BodyVelocity;
  pidGains: PidGains;
  robotParams: RobotGeometryParams;
  mission: MissionState;
  selectedHardware: HardwarePartId | null;
  onSelectHardware: (id: HardwarePartId | null) => void;
  onTelemetry: (telemetry: SimTelemetry) => void;
  onAdvanceWaypoint: () => void;
  onTrailUpdate: (trail: Array<{ x: number; y: number }>) => void;
  onUserDriveStart: () => void;
  onKeyboardVecChange: (vec: { vx: number; vy: number; omega: number }) => void;
  onExitFollowCamera?: () => void;
  cubeHandlesRef?: React.MutableRefObject<ViewCubeHandles>;
  bridgeRef: React.MutableRefObject<SimControlBridge | null>;
}

const PRESET_OFFSETS: Record<
  Exclude<CameraPreset, 'follow'>,
  { pos: THREE.Vector3; targetY: number }
> = {
  isometric: { pos: new THREE.Vector3(0.48, 0.32, -0.48), targetY: 0.08 },
  top: { pos: new THREE.Vector3(0, 1.02, 0.012), targetY: 0.06 },
  side: { pos: new THREE.Vector3(0.56, 0.18, 0.0), targetY: 0.08 },
  closeup: { pos: new THREE.Vector3(0.22, 0.28, -0.18), targetY: 0.13 },
};

function isSoftwareGlContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createSafeRenderer(): THREE.WebGLRenderer | null {
  const attempts: THREE.WebGLRendererParameters[] = [
    { antialias: true, powerPreference: 'default' },
    { antialias: false, powerPreference: 'default' },
    { antialias: false },
  ];
  for (const opts of attempts) {
    try {
      return new THREE.WebGLRenderer(opts);
    } catch {
      // Try next fallback configuration without crashing
    }
  }
  return null;
}

export const RobotViewport: React.FC<RobotViewportProps> = ({
  mode,
  showVectors,
  cameraPreset,
  cameraTrigger,
  joystickVel,
  pidGains,
  robotParams,
  mission,
  selectedHardware,
  onSelectHardware,
  onTelemetry,
  onAdvanceWaypoint,
  onTrailUpdate,
  onUserDriveStart,
  onKeyboardVecChange,
  onExitFollowCamera,
  cubeHandlesRef,
  bridgeRef,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  // Refs to keep Three.js loop independent of React re-renders
  const propsRef = useRef({
    mode,
    showVectors,
    cameraPreset,
    joystickVel,
    pidGains,
    robotParams,
    mission,
    selectedHardware,
    onSelectHardware,
    onTelemetry,
    onAdvanceWaypoint,
    onTrailUpdate,
    onUserDriveStart,
    onKeyboardVecChange,
    onExitFollowCamera,
    cubeHandlesRef,
  });

  propsRef.current = {
    mode,
    showVectors,
    cameraPreset,
    joystickVel,
    pidGains,
    robotParams,
    mission,
    selectedHardware,
    onSelectHardware,
    onTelemetry,
    onAdvanceWaypoint,
    onTrailUpdate,
    onUserDriveStart,
    onKeyboardVecChange,
    onExitFollowCamera,
    cubeHandlesRef,
  };

  const presetAnimRef = useRef<{
    active: boolean;
    preset: CameraPreset | null;
  }>({ active: true, preset: cameraPreset });

  const highlightFnRef = useRef<((id: HardwarePartId | null) => void) | null>(null);

  useEffect(() => {
    presetAnimRef.current = { active: cameraPreset !== null, preset: cameraPreset };
  }, [cameraPreset, cameraTrigger]);

  useEffect(() => {
    highlightFnRef.current?.(selectedHardware);
  }, [selectedHardware]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const maybeRenderer = createSafeRenderer();
    if (!maybeRenderer) {
      setWebglUnavailable(true);
      return;
    }
    const renderer: THREE.WebGLRenderer = maybeRenderer;
    setWebglUnavailable(false);

    const isSoftwareGl = isSoftwareGlContext(renderer.getContext());

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    // Scene & Indoor Studio Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc2cddb);
    scene.fog = new THREE.Fog(0xc6d1de, 11, 26);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Camera & OrbitControls (stay inside the 11.6m x 11.6m indoor workshop room)
    const camera = new THREE.PerspectiveCamera(
      44,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.02,
      50,
    );
    camera.position.set(0.48, 0.32, -0.48);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.22;
    controls.maxDistance = 5.2;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.target.set(0, 0.08, 0);
    controls.update();

    let customCamAnim: {
      active: boolean;
      offset: THREE.Vector3;
      targetY: number;
    } = {
      active: false,
      offset: new THREE.Vector3(),
      targetY: 0.08,
    };

    controls.addEventListener('start', () => {
      // Stop preset tween if user manually grabs camera
      if (propsRef.current.cameraPreset !== 'follow') {
        presetAnimRef.current.active = false;
      }
      customCamAnim.active = false;
    });

    // 3-Point Lab Lighting Rig (warm key + cool hemisphere fill + rim)
    const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0xdbe2ea, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(2.8, 4.5, 2.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -1.8;
    keyLight.shadow.camera.right = 1.8;
    keyLight.shadow.camera.top = 1.8;
    keyLight.shadow.camera.bottom = -1.8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rimLight.position.set(-2.5, 2.2, -3.0);
    scene.add(rimLight);

    // Lab Arena & Robot Model
    const labEnv = createLabEnvironment(scene, renderer);
    const robot = createMecanumRobot();
    scene.add(robot.root);
    highlightFnRef.current = robot.setHighlight;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================================
    // Simulation State (Mutable inside loop, zero-GC)
    // =========================================================================
    const keysDown = new Set<string>();
    let serialVel: BodyVelocity = { vx: 0, vy: 0, omega: 0 };
    let serialVelTimer = 0;
    let stepPulseTimer = 0;
    let driveNotified = false;

    let pose: RobotPose = { x: 0, y: 0, theta: 0 };
    let odomPose: RobotPose = { x: 0, y: 0, theta: 0 };
    let trail: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
    let liftHeight = 0;

    const createMotorState = () => ({
      targetRpm: 0,
      actualRpm: 0,
      pwmDuty: 0,
      encoderTicks: 0,
      currentAmps: 0.05,
      pid: { integral: 0, prevError: 0, filteredDerivative: 0 },
    });

    let motors = {
      fl: createMotorState(),
      fr: createMotorState(),
      rl: createMotorState(),
      rr: createMotorState(),
    };

    const _spherical = new THREE.Spherical();
    const _camOffsetTmp = new THREE.Vector3();

    bridgeRef.current = {
      resetPose: () => {
        pose = { x: 0, y: 0, theta: 0 };
        odomPose = { x: 0, y: 0, theta: 0 };
        trail = [{ x: 0, y: 0 }];
        motors = {
          fl: createMotorState(),
          fr: createMotorState(),
          rl: createMotorState(),
          rr: createMotorState(),
        };
        labEnv.updateOdometryTrail(trail);
        propsRef.current.onTrailUpdate([...trail]);
      },
      injectStepPulse: () => {
        stepPulseTimer = 1.6;
      },
      setSerialVel: (vx, vy, omega) => {
        serialVel = { vx, vy, omega };
        serialVelTimer = 2.5;
      },
      setViewOrientation: (dir, distance) => {
        if (propsRef.current.cameraPreset === 'follow') {
          propsRef.current.onExitFollowCamera?.();
        }
        presetAnimRef.current.active = false;
        const currentDist = THREE.MathUtils.clamp(
          camera.position.distanceTo(controls.target),
          0.45,
          1.45,
        );
        const targetDist = distance ?? currentDist;
        customCamAnim.offset
          .set(dir[0], dir[1], dir[2])
          .normalize()
          .multiplyScalar(targetDist);
        customCamAnim.targetY = 0.08;
        customCamAnim.active = true;
      },
      rotateViewAngle: (direction) => {
        if (propsRef.current.cameraPreset === 'follow') {
          propsRef.current.onExitFollowCamera?.();
        }
        presetAnimRef.current.active = false;
        if (customCamAnim.active) {
          _camOffsetTmp.copy(customCamAnim.offset);
        } else {
          _camOffsetTmp.copy(camera.position).sub(controls.target);
        }
        _spherical.setFromVector3(_camOffsetTmp);
        // Rotate 90° when near overhead/bottom views, 45° for 3D isometric/side views
        const isPolar = _spherical.phi < 0.32 || _spherical.phi > Math.PI - 0.32;
        const stepRad = ((isPolar ? 90 : 45) * Math.PI) / 180;
        _spherical.theta += direction * stepRad;
        _spherical.phi = THREE.MathUtils.clamp(_spherical.phi, 0.012, Math.PI * 0.88);
        customCamAnim.offset.setFromSpherical(_spherical);
        customCamAnim.targetY = 0.08;
        customCamAnim.active = true;
      },
      orbitByDelta: (dThetaRad, dPhiRad) => {
        if (propsRef.current.cameraPreset === 'follow') {
          propsRef.current.onExitFollowCamera?.();
        }
        presetAnimRef.current.active = false;
        customCamAnim.active = false;
        _camOffsetTmp.copy(camera.position).sub(controls.target);
        _spherical.setFromVector3(_camOffsetTmp);
        _spherical.theta += dThetaRad;
        _spherical.phi = THREE.MathUtils.clamp(_spherical.phi + dPhiRad, 0.012, Math.PI * 0.88);
        _camOffsetTmp.setFromSpherical(_spherical);
        camera.position.copy(controls.target).add(_camOffsetTmp);
        controls.update();
      },
    };

    const syncKeyboardVector = () => {
      let kvx = 0;
      let kvy = 0;
      let komega = 0;
      if (keysDown.has('w') || keysDown.has('arrowup')) kvx += 1;
      if (keysDown.has('s') || keysDown.has('arrowdown')) kvx -= 1;
      if (keysDown.has('a') || keysDown.has('arrowleft')) kvy += 1;
      if (keysDown.has('d') || keysDown.has('arrowright')) kvy -= 1;
      if (keysDown.has('q')) komega += 1;
      if (keysDown.has('e')) komega -= 1;
      propsRef.current.onKeyboardVecChange({ vx: kvx, vy: kvy, omega: komega });
    };

    // Keyboard input listeners on window (ignored when typing in input/textarea)
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        const hadKey = keysDown.has(k);
        keysDown.add(k);
        if (k === ' ') {
          serialVel = { vx: 0, vy: 0, omega: 0 };
          serialVelTimer = 0;
        }
        if (!hadKey) syncKeyboardVector();
        if (!driveNotified) {
          driveNotified = true;
          propsRef.current.onUserDriveStart();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (keysDown.delete(k)) {
        syncKeyboardVector();
      }
      if (keysDown.size === 0) driveNotified = false;
    };
    const onWindowBlur = () => {
      if (keysDown.size > 0) {
        keysDown.clear();
        driveNotified = false;
        syncKeyboardVector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    // Raycast click to inspect hardware components
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // Was an orbit drag, not a click
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(robot.bodyGroup, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        let hwId: HardwarePartId | null = null;
        while (obj) {
          if (obj.userData?.hwId) {
            hwId = obj.userData.hwId as HardwarePartId;
            break;
          }
          obj = obj.parent;
        }
        propsRef.current.onSelectHardware(hwId);
      } else {
        propsRef.current.onSelectHardware(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp viewport sizing
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    // Pre-allocated scratch vectors
    const _desiredCamPos = new THREE.Vector3();
    const _desiredTarget = new THREE.Vector3();
    const _rotatedOffset = new THREE.Vector3();

    let lastTime = performance.now();
    let elapsedTotal = 0;
    let telemetryAcc = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function' || gl.isContextLost()) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let waypointCooldown = 0;

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      elapsedTotal += dt;
      if (waypointCooldown > 0) waypointCooldown = Math.max(0, waypointCooldown - dt);

      const {
        mode: curMode,
        showVectors: curVectors,
        cameraPreset: curPreset,
        joystickVel: curJoy,
        pidGains: curPid,
        robotParams: curParams,
        mission: curMission,
      } = propsRef.current;

      // 1. Determine commanded body velocity (Keyboard + Virtual Joystick + Serial + Autonomous Multi-Waypoint)
      let cmdVx = curJoy.vx * 0.85;
      let cmdVy = curJoy.vy * 0.85;
      let cmdOmega = curJoy.omega * 2.2;

      if (keysDown.has('w') || keysDown.has('arrowup')) cmdVx += 0.85;
      if (keysDown.has('s') || keysDown.has('arrowdown')) cmdVx -= 0.85;
      if (keysDown.has('a') || keysDown.has('arrowleft')) cmdVy += 0.85;
      if (keysDown.has('d') || keysDown.has('arrowright')) cmdVy -= 0.85;
      if (keysDown.has('q')) cmdOmega += 2.2;
      if (keysDown.has('e')) cmdOmega -= 2.2;

      if (serialVelTimer > 0) {
        serialVelTimer = Math.max(0, serialVelTimer - dt);
        cmdVx += serialVel.vx;
        cmdVy += serialVel.vy;
        cmdOmega += serialVel.omega;
      }

      const manualActive =
        Math.abs(cmdVx) > 0.02 || Math.abs(cmdVy) > 0.02 || Math.abs(cmdOmega) > 0.02;

      // Autonomous Holonomic Multi-Waypoint Controller (position + target heading)
      const activeWp =
        curMission.running && curMission.activeIndex < curMission.waypoints.length
          ? curMission.waypoints[curMission.activeIndex]
          : null;

      if (!manualActive && curMode === 'ground' && activeWp) {
        const clampedWp = {
          ...activeWp,
          x: Math.max(-1.12, Math.min(1.12, activeWp.x)),
          y: Math.max(-1.12, Math.min(1.12, activeWp.y)),
        };
        const nav = computeHolonomicWaypointCommand(odomPose, clampedWp);
        if (nav.reached) {
          if (waypointCooldown <= 0) {
            waypointCooldown = 0.25;
            propsRef.current.onAdvanceWaypoint();
          }
        } else {
          cmdVx = nav.vx;
          cmdVy = nav.vy;
          cmdOmega = nav.omega;
        }
      }

      // 2. Inverse Kinematics -> Wheel Target RPM
      let targetWheelRad = clampWheelSpeedsProportional(
        bodyToWheelSpeeds({ vx: cmdVx, vy: cmdVy, omega: cmdOmega }, curParams),
        curParams.maxRpm,
      );

      // Step response test pulse override
      if (stepPulseTimer > 0) {
        stepPulseTimer = Math.max(0, stepPulseTimer - dt);
        const pulseRad = rpmToRadPerSec(200);
        targetWheelRad = { fl: pulseRad, fr: pulseRad, rl: pulseRad, rr: pulseRad };
      }

      // 3. PID Controller + JGB370 1:30 Motor Plant + 1320 CPR Encoder Ticks
      const wheelIds: WheelId[] = ['fl', 'fr', 'rl', 'rr'];
      const deltaTicks: WheelValues = { fl: 0, fr: 0, rl: 0, rr: 0 };
      const actualWheelRad: WheelValues = { fl: 0, fr: 0, rl: 0, rr: 0 };
      let totalCurrent = 0.28; // Teensy 4.1 + BNO055 idle draw

      const subSteps = 2;
      const subDt = dt / subSteps;

      for (const id of wheelIds) {
        const m = motors[id];
        m.targetRpm = radPerSecToRpm(targetWheelRad[id]);
        for (let s = 0; s < subSteps; s++) {
          const pidRes = stepPid(m.targetRpm, m.actualRpm, curPid, m.pid, subDt, curParams.maxRpm);
          m.pwmDuty = pidRes.pwm;
          m.pid = pidRes.nextState;

          const friction = curMode === 'bench' ? 0.015 : 0.085;
          m.actualRpm = stepMotorPlant(m.actualRpm, m.pwmDuty, subDt, curParams.maxRpm, friction);

          const omegaRad = rpmToRadPerSec(m.actualRpm);
          const dTicks = radToEncoderTicks(omegaRad * subDt, curParams.cpr);
          m.encoderTicks += dTicks;
          deltaTicks[id] += dTicks;
        }
        actualWheelRad[id] = rpmToRadPerSec(m.actualRpm);
        m.currentAmps = 0.08 + (Math.abs(m.pwmDuty) / 255) * 1.45;
        totalCurrent += m.currentAmps;

        // Spin 3D Mecanum Wheel (top moves +X when omega > 0 -> rotation.z decreases)
        robot.wheels[id].rotation.z -= actualWheelRad[id] * dt;
      }

      // 4. Forward Kinematics & World Motion (Ground vs Bench Floating Mode)
      const actualBodyVel = wheelSpeedsToBody(actualWheelRad, curParams);
      if (curMode === 'ground') {
        const prevPose = pose;
        const nextPose = integrateOdometry(pose, deltaTicks, curParams);
        // Clamp within 2.5m x 2.5m arena boundary (-1.12..1.12m inside curb rails)
        nextPose.x = Math.max(-1.12, Math.min(1.12, nextPose.x));
        nextPose.y = Math.max(-1.12, Math.min(1.12, nextPose.y));
        pose = nextPose;

        // BNO055-fused odometry pose advances only by real wall-constrained displacement
        // so pushing against the arena curb does not draw trajectory outside the mat
        odomPose = {
          x: Math.max(-1.12, Math.min(1.12, odomPose.x + (pose.x - prevPose.x))),
          y: Math.max(-1.12, Math.min(1.12, odomPose.y + (pose.y - prevPose.y))),
          theta: pose.theta,
        };

        // Append odometry trail point when moved > 2cm
        const lastPt = trail[trail.length - 1];
        if (!lastPt || Math.hypot(odomPose.x - lastPt.x, odomPose.y - lastPt.y) > 0.03) {
          trail.push({ x: odomPose.x, y: odomPose.y });
          if (trail.length > 580) trail.shift();
          labEnv.updateOdometryTrail(trail);
        }
      }

      // Smoothly lift robot onto bench stand when in 'bench' mode
      const targetLift = curMode === 'bench' ? 0.055 : 0;
      liftHeight = THREE.MathUtils.damp(liftHeight, targetLift, 9, dt);
      robot.benchStandGroup.visible = liftHeight > 0.004;
      robot.benchStandGroup.scale.y = Math.max(0.05, liftHeight / 0.055);
      robot.bodyGroup.position.y = liftHeight;

      // Subtle chassis suspension pitch/roll during acceleration in ground mode
      const pitchTilt = curMode === 'ground' ? THREE.MathUtils.clamp(-actualBodyVel.vx * 0.015, -0.025, 0.025) : 0;
      const rollTilt = curMode === 'ground' ? THREE.MathUtils.clamp(actualBodyVel.vy * 0.015, -0.025, 0.025) : 0;
      robot.bodyGroup.rotation.z = THREE.MathUtils.damp(robot.bodyGroup.rotation.z, pitchTilt, 10, dt);
      robot.bodyGroup.rotation.x = THREE.MathUtils.damp(robot.bodyGroup.rotation.x, rollTilt, 10, dt);

      // Place robot in Three.js world (+x_odom -> +X, +y_odom -> -Z; theta=0 faces +Y_odom = -Z_world)
      robot.root.position.set(pose.x, 0, -pose.y);
      robot.root.rotation.y = pose.theta + Math.PI / 2;

      // Contact shadow tracks robot X/Z and softens slightly when lifted
      labEnv.contactShadow.position.set(pose.x, 0.004, -pose.y);
      (labEnv.contactShadow.material as THREE.MeshBasicMaterial).opacity =
        0.92 - (liftHeight / 0.055) * 0.35;

      // Teensy 4.1 heartbeat LED pulse
      const ledMat = robot.teensyLed.material as THREE.MeshStandardMaterial;
      ledMat.emissiveIntensity = 0.7 + 0.8 * Math.sin(elapsedTotal * 6);

      // 5. Update 3D Kinematic Vector Arrows & Multi-Waypoint Route Markers
      robot.updateVectors(actualWheelRad, actualBodyVel, curVectors || curMode === 'bench');
      labEnv.updateMission(curMission, elapsedTotal);

      // 6. Camera Preset, ViewCube Orientation Tween & Follow Damping
      const camDt = Math.min(0.25, Math.max(0.001, rawDt));
      if (curPreset === 'follow') {
        customCamAnim.active = false;
        _desiredTarget.set(pose.x, 0.08 + liftHeight * 0.5, -pose.y);
        _rotatedOffset
          .set(-0.46, 0.32, 0.24)
          .applyAxisAngle(THREE.Object3D.DEFAULT_UP, pose.theta + Math.PI / 2);
        _desiredCamPos.copy(_desiredTarget).add(_rotatedOffset);
        controls.target.lerp(_desiredTarget, 1 - Math.exp(-7 * camDt));
        camera.position.lerp(_desiredCamPos, 1 - Math.exp(-5 * camDt));
      } else if (customCamAnim.active) {
        _desiredTarget.set(pose.x, customCamAnim.targetY + liftHeight * 0.5, -pose.y);
        _desiredCamPos.copy(customCamAnim.offset).add(_desiredTarget);
        const alpha = 1 - Math.exp(-13 * camDt);
        controls.target.lerp(_desiredTarget, alpha);
        camera.position.lerp(_desiredCamPos, alpha);
        if (camera.position.distanceTo(_desiredCamPos) < 0.015) {
          controls.target.copy(_desiredTarget);
          camera.position.copy(_desiredCamPos);
          customCamAnim.active = false;
        }
      } else if (presetAnimRef.current.active && curPreset) {
        const cfg = PRESET_OFFSETS[curPreset];
        _desiredTarget.set(pose.x, cfg.targetY + liftHeight * 0.5, -pose.y);
        _desiredCamPos.copy(cfg.pos).add(new THREE.Vector3(pose.x, 0, -pose.y));
        const alpha = 1 - Math.exp(-12 * camDt);
        controls.target.lerp(_desiredTarget, alpha);
        camera.position.lerp(_desiredCamPos, alpha);
        if (camera.position.distanceTo(_desiredCamPos) < 0.02) {
          controls.target.copy(_desiredTarget);
          camera.position.copy(_desiredCamPos);
          presetAnimRef.current.active = false;
        }
      }

      controls.update();
      camera.updateMatrixWorld();

      // Sync Autodesk Inventor ViewCube 3D matrix + compass ring directly via DOM refs (0 React re-renders)
      const vc = propsRef.current.cubeHandlesRef?.current;
      if (vc) {
        const matCss = matrixWorldInverseToCss3d(camera.matrixWorldInverse.elements);
        if (vc.cubeEl && vc.cubeEl.style.transform !== matCss) {
          vc.cubeEl.style.transform = matCss;
        }
        _camOffsetTmp.copy(camera.position).sub(controls.target);
        const { azimuthDeg, elevationDeg } = cameraOffsetToAngles(
          _camOffsetTmp.x,
          _camOffsetTmp.y,
          _camOffsetTmp.z,
        );
        if (vc.compassEl) {
          vc.compassEl.style.transform = `rotateX(64deg) rotateZ(${azimuthDeg.toFixed(1)}deg)`;
        }
        if (vc.angleEl) {
          vc.angleEl.textContent = `Az ${Math.round(azimuthDeg)}° · El ${Math.round(elevationDeg)}°`;
        }
      }

      if (!contextLost) {
        renderer.render(scene, camera);
      }

      // 7. Throttled Telemetry & Map Trail Sync (~10 Hz)
      telemetryAcc += dt;
      if (telemetryAcc >= 0.1) {
        telemetryAcc = 0;
        const bnoYawDeg = ((normalizeAngle(pose.theta) * 180) / Math.PI);
        const sag = Math.min(0.8, totalCurrent * 0.075);
        propsRef.current.onTelemetry({
          pose: { ...pose },
          odomPose: { ...odomPose },
          bodyVel: actualBodyVel,
          bnoYawDeg,
          bnoPitchDeg: (pitchTilt * 180) / Math.PI,
          bnoRollDeg: (rollTilt * 180) / Math.PI,
          batteryVoltage: 12.4 - sag,
          totalCurrentAmps: totalCurrent,
          motors: {
            fl: { ...motors.fl, pid: { ...motors.fl.pid } },
            fr: { ...motors.fr, pid: { ...motors.fr.pid } },
            rl: { ...motors.rl, pid: { ...motors.rl.pid } },
            rr: { ...motors.rr, pid: { ...motors.rr.pid } },
          },
          mission: curMission,
          mode: curMode,
        });
        propsRef.current.onTrailUpdate([...trail]);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      resizeObs.disconnect();
      controls.dispose();
      robot.dispose();
      labEnv.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [bridgeRef, retryToken]);

  return (
    <div
      ref={mountRef}
      data-testid="robot-3d-viewport"
      className="w-full h-full relative select-none"
    >
      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 z-10">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm text-center space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              WebGL 3D Context Temporarily Blocked
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your browser blocked 3D WebGL context creation after an earlier context loss. Reload the page or reopen the preview tab to restore 3D rendering, or continue using PlatformIO IDE, PID Tuning, Odometry Map, and Serial Monitor.
            </p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
            >
              Retry 3D Viewport
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
