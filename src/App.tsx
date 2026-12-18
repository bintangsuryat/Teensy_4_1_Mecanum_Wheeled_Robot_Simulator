import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Eye,
  EyeOff,
  Code2,
  Sliders,
  MapPin,
  Terminal,
  ChevronDown,
  ChevronUp,
  Cpu,
  X,
  RotateCcw,
} from 'lucide-react';
import {
  RobotViewport,
  type CameraPreset,
  type SimControlBridge,
} from './components/RobotViewport';
import { ViewCube, type ViewCubeHandles } from './components/ViewCube';
import { VirtualJoystick } from './components/VirtualJoystick';
import {
  WorkbenchDrawer,
  type WorkbenchTab,
  type SerialLogEntry,
} from './components/WorkbenchDrawer';
import type { PidSamplePoint } from './components/PidChart';
import {
  HARDWARE_SPECS,
  type HardwarePartId,
} from './three/robotBuilder';
import {
  DEFAULT_ROBOT_PARAMS,
  parseFirmwareConfig,
  parseSerialCommand,
  type BodyVelocity,
  type MissionState,
  type PidGains,
  type RobotGeometryParams,
  type SimTelemetry,
  type WheelId,
} from './sim/kinematics';
import { TEENSY_SAMPLE_FIRMWARE } from './sim/firmwareSample';

const MAX_PID_SAMPLES = 60;

function nowTimeStr(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

const INITIAL_TELEMETRY: SimTelemetry = {
  pose: { x: 0, y: 0, theta: 0 },
  odomPose: { x: 0, y: 0, theta: 0 },
  bodyVel: { vx: 0, vy: 0, omega: 0 },
  bnoYawDeg: 0,
  bnoPitchDeg: 0,
  bnoRollDeg: 0,
  batteryVoltage: 12.4,
  totalCurrentAmps: 0.28,
  motors: {
    fl: { targetRpm: 0, actualRpm: 0, pwmDuty: 0, encoderTicks: 0, currentAmps: 0.08, pid: { integral: 0, prevError: 0, filteredDerivative: 0 } },
    fr: { targetRpm: 0, actualRpm: 0, pwmDuty: 0, encoderTicks: 0, currentAmps: 0.08, pid: { integral: 0, prevError: 0, filteredDerivative: 0 } },
    rl: { targetRpm: 0, actualRpm: 0, pwmDuty: 0, encoderTicks: 0, currentAmps: 0.08, pid: { integral: 0, prevError: 0, filteredDerivative: 0 } },
    rr: { targetRpm: 0, actualRpm: 0, pwmDuty: 0, encoderTicks: 0, currentAmps: 0.08, pid: { integral: 0, prevError: 0, filteredDerivative: 0 } },
  },
  mission: { waypoints: [], activeIndex: 0, running: false, loop: false },
  mode: 'ground',
};

export default function App() {
  const bridgeRef = useRef<SimControlBridge | null>(null);
  const cubeHandlesRef = useRef<ViewCubeHandles>({
    cubeEl: null,
    compassEl: null,
    angleEl: null,
  });

  const [mode, setMode] = useState<'ground' | 'bench'>('ground');
  const [showVectors, setShowVectors] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset | null>('isometric');
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [joystickVel, setJoystickVel] = useState<BodyVelocity>({ vx: 0, vy: 0, omega: 0 });
  const [keyboardVec, setKeyboardVec] = useState<{ vx: number; vy: number; omega: number }>({
    vx: 0,
    vy: 0,
    omega: 0,
  });

  // Collapsible / Auto-Hide UI state
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<WorkbenchTab>('ide');
  const [autoHideDrawer, setAutoHideDrawer] = useState(true);

  // Hardware Inspector
  const [selectedHardware, setSelectedHardware] = useState<HardwarePartId | null>(null);

  // Firmware, PID & Robot Geometry Params
  const [firmwareCode, setFirmwareCode] = useState(TEENSY_SAMPLE_FIRMWARE);
  const [compileStatus, setCompileStatus] = useState<{
    state: 'idle' | 'building' | 'success' | 'error';
    message: string;
  }>({ state: 'idle', message: '' });

  const [pidGains, setPidGains] = useState<PidGains>({
    kp: 1.45,
    ki: 0.65,
    kd: 0.03,
  });
  const [robotParams, setRobotParams] = useState<RobotGeometryParams>(DEFAULT_ROBOT_PARAMS);

  // Live Telemetry, PID Trace & Multi-Waypoint Mission
  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [odomTrail, setOdomTrail] = useState<Array<{ x: number; y: number }>>([{ x: 0, y: 0 }]);
  const wpSeqRef = useRef(1);
  const [mission, setMission] = useState<MissionState>({
    waypoints: [],
    activeIndex: 0,
    running: false,
    loop: false,
  });
  const [pidSamples, setPidSamples] = useState<Record<WheelId, PidSamplePoint[]>>({
    fl: [],
    fr: [],
    rl: [],
    rr: [],
  });

  // Serial Monitor Log
  const logIdRef = useRef(2);
  const [serialLogs, setSerialLogs] = useState<SerialLogEntry[]>([
    {
      id: 1,
      ts: nowTimeStr(),
      dir: 'sys',
      text: '[BOOT] Bean Electronics Lab · Teensy 4.1 (600MHz) + BNO055 + 4x BTS7960 Ready',
    },
    {
      id: 2,
      ts: nowTimeStr(),
      dir: 'rx',
      text: '[ENC] 4x JGB370 520 Encoders calibrated @ 1320 CPR (1:30 ratio)',
    },
  ]);

  const appendSerialLog = useCallback((dir: SerialLogEntry['dir'], text: string) => {
    const nextId = ++logIdRef.current;
    setSerialLogs((prev) => {
      const next = [...prev, { id: nextId, ts: nowTimeStr(), dir, text }];
      return next.length > 140 ? next.slice(next.length - 140) : next;
    });
  }, []);

  // Keyboard shortcut 'H' to toggle Zen/Hide HUD
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleJoystickChange = useCallback(
    (vx: number, vy: number, omega: number) => {
      setJoystickVel({ vx, vy, omega });
      if (autoHideDrawer && (Math.abs(vx) > 0.1 || Math.abs(vy) > 0.1 || Math.abs(omega) > 0.1)) {
        setDrawerOpen(false);
      }
    },
    [autoHideDrawer],
  );

  const handleUserDriveStart = useCallback(() => {
    if (autoHideDrawer) {
      setDrawerOpen(false);
    }
  }, [autoHideDrawer]);

  const handleTelemetry = useCallback((t: SimTelemetry) => {
    setTelemetry(t);
    setPidSamples((prev) => {
      const now = Date.now();
      const next = { ...prev };
      (['fl', 'fr', 'rl', 'rr'] as WheelId[]).forEach((id) => {
        const arr = [...prev[id], { t: now, target: t.motors[id].targetRpm, actual: t.motors[id].actualRpm }];
        next[id] = arr.length > MAX_PID_SAMPLES ? arr.slice(arr.length - MAX_PID_SAMPLES) : arr;
      });
      return next;
    });
  }, []);

  const handleAdvanceWaypoint = useCallback(() => {
    setMission((prev) => {
      if (!prev.running || prev.waypoints.length === 0) return prev;
      const doneIdx = prev.activeIndex;
      const nextIdx = doneIdx + 1;
      appendSerialLog(
        'rx',
        `[NAV] Waypoint ${doneIdx + 1} reached (${prev.waypoints[doneIdx].x.toFixed(2)}m, ${prev.waypoints[doneIdx].y.toFixed(2)}m, ${prev.waypoints[doneIdx].thetaDeg}°)`,
      );
      if (nextIdx >= prev.waypoints.length) {
        if (prev.loop) {
          return { ...prev, activeIndex: 0 };
        }
        appendSerialLog('sys', '[NAV] Multi-waypoint mission completed');
        return { ...prev, activeIndex: nextIdx, running: false };
      }
      return { ...prev, activeIndex: nextIdx };
    });
  }, [appendSerialLog]);

  const handleAddWaypoint = useCallback(
    (x: number, y: number, thetaDeg: number) => {
      const id = `wp-${wpSeqRef.current++}`;
      setMission((prev) => ({
        ...prev,
        waypoints: [...prev.waypoints, { id, x, y, thetaDeg }],
      }));
      appendSerialLog(
        'sys',
        `[NAV] Queued waypoint (${x.toFixed(2)}m, ${y.toFixed(2)}m, θ=${thetaDeg}°)`,
      );
    },
    [appendSerialLog],
  );

  const handleRemoveWaypoint = useCallback((id: string) => {
    setMission((prev) => {
      const nextWps = prev.waypoints.filter((w) => w.id !== id);
      return {
        ...prev,
        waypoints: nextWps,
        activeIndex: Math.min(prev.activeIndex, Math.max(0, nextWps.length - 1)),
        running: nextWps.length > 0 ? prev.running : false,
      };
    });
  }, []);

  const handleClearWaypoints = useCallback(() => {
    setMission((prev) => ({ ...prev, waypoints: [], activeIndex: 0, running: false }));
  }, []);

  const handleStartMission = useCallback(() => {
    setMode('ground');
    setMission((prev) => {
      if (prev.waypoints.length === 0) return prev;
      const startIdx = prev.activeIndex >= prev.waypoints.length ? 0 : prev.activeIndex;
      return { ...prev, activeIndex: startIdx, running: true };
    });
    appendSerialLog('sys', '[NAV] Autonomous multi-waypoint mission started');
  }, [appendSerialLog]);

  const handleStopMission = useCallback(() => {
    setMission((prev) => ({ ...prev, running: false }));
    appendSerialLog('sys', '[NAV] Mission paused');
  }, [appendSerialLog]);

  const handleToggleLoop = useCallback(() => {
    setMission((prev) => ({ ...prev, loop: !prev.loop }));
  }, []);

  const handleCompileAndUpload = useCallback(() => {
    setCompileStatus({ state: 'building', message: 'Compiling teensy41 firmware via PlatformIO...' });
    const parsed = parseFirmwareConfig(firmwareCode);

    if (parsed.errors.length > 0) {
      const msg = parsed.errors.join(' ');
      setCompileStatus({ state: 'error', message: msg });
      appendSerialLog('sys', `[BUILD ERR] ${msg}`);
      return { ok: false, message: msg };
    }

    setPidGains((prev) => ({
      kp: parsed.kp ?? prev.kp,
      ki: parsed.ki ?? prev.ki,
      kd: parsed.kd ?? prev.kd,
    }));
    setRobotParams((prev) => ({
      ...prev,
      maxRpm: parsed.maxRpm ?? prev.maxRpm,
      wheelRadius: parsed.wheelRadius ?? prev.wheelRadius,
      lx: parsed.lx ?? prev.lx,
      ly: parsed.ly ?? prev.ly,
    }));

    window.setTimeout(() => {
      const msg = `Uploaded to Teensy 4.1 (Flash: 42.8 KB) · PID(${(parsed.kp ?? pidGains.kp).toFixed(2)}, ${(parsed.ki ?? pidGains.ki).toFixed(2)}, ${(parsed.kd ?? pidGains.kd).toFixed(3)})`;
      setCompileStatus({ state: 'success', message: msg });
      appendSerialLog('sys', `[UPLOAD] ${msg}`);
    }, 320);

    return { ok: true, message: 'Build succeeded' };
  }, [firmwareCode, pidGains, appendSerialLog]);

  const handleSendSerial = useCallback(
    (raw: string) => {
      appendSerialLog('tx', `> ${raw}`);
      const cmd = parseSerialCommand(raw);
      switch (cmd.type) {
        case 'help':
          appendSerialLog(
            'rx',
            'Commands: MOVE <vx> <vy> <w> | GOTO <x> <y> [deg] | PID <kp> <ki> <kd> | MODE <ground|bench> | STATUS | RESET_ODOM | STOP',
          );
          break;
        case 'stop':
          setMission((prev) => ({ ...prev, running: false }));
          bridgeRef.current?.setSerialVel(0, 0, 0);
          appendSerialLog('rx', '[OK] Emergency stop — all 4x BTS7960 PWM = 0');
          break;
        case 'reset_odom':
          setMission((prev) => ({ ...prev, running: false, activeIndex: 0 }));
          bridgeRef.current?.resetPose();
          appendSerialLog('rx', '[ODOM] Pose reset to (0.00, 0.00, 0.0°)');
          break;
        case 'mode':
          setMode(cmd.mode);
          if (cmd.mode === 'bench') setShowVectors(true);
          appendSerialLog('rx', `[MODE] Switched to ${cmd.mode.toUpperCase()} mode`);
          break;
        case 'move':
          bridgeRef.current?.setSerialVel(cmd.vx, cmd.vy, cmd.omega);
          appendSerialLog(
            'rx',
            `[CMD] Driving vx=${cmd.vx.toFixed(2)} vy=${cmd.vy.toFixed(2)} w=${cmd.omega.toFixed(2)} (2.5s)`,
          );
          break;
        case 'goto': {
          setMode('ground');
          const id = `wp-${wpSeqRef.current++}`;
          const gx = Math.max(-1.25, Math.min(1.25, cmd.x));
          const gy = Math.max(-1.25, Math.min(1.25, cmd.y));
          setMission((prev) => ({
            ...prev,
            waypoints: [{ id, x: gx, y: gy, thetaDeg: cmd.thetaDeg }],
            activeIndex: 0,
            running: true,
          }));
          appendSerialLog(
            'rx',
            `[NAV] Driving to (${gx.toFixed(2)}m, ${gy.toFixed(2)}m, θ=${cmd.thetaDeg}°)`,
          );
          break;
        }
        case 'pid':
          setPidGains({ kp: cmd.kp, ki: cmd.ki, kd: cmd.kd });
          appendSerialLog('rx', `[PID] Gains updated -> Kp=${cmd.kp} Ki=${cmd.ki} Kd=${cmd.kd}`);
          break;
        case 'status':
          appendSerialLog(
            'rx',
            `[STATUS] Pose(${telemetry.odomPose.x.toFixed(2)}, ${telemetry.odomPose.y.toFixed(2)}, ${telemetry.bnoYawDeg.toFixed(1)}°) Batt=${telemetry.batteryVoltage.toFixed(2)}V I=${telemetry.totalCurrentAmps.toFixed(2)}A`,
          );
          break;
        default:
          appendSerialLog('rx', `[ERR] Unknown command "${cmd.raw}". Type HELP.`);
      }
    },
    [appendSerialLog, telemetry],
  );

  const openDrawerTab = (tab: WorkbenchTab) => {
    if (drawerOpen && drawerTab === tab) {
      setDrawerOpen(false);
    } else {
      setDrawerTab(tab);
      setDrawerOpen(true);
    }
  };

  const activeSpec = selectedHardware ? HARDWARE_SPECS[selectedHardware] : null;

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#EEF2F6] text-slate-900"
      data-mode={mode}
    >
      {/* Full-Viewport 3D Robotics Lab Canvas */}
      <RobotViewport
        mode={mode}
        showVectors={showVectors}
        cameraPreset={cameraPreset}
        cameraTrigger={cameraTrigger}
        joystickVel={joystickVel}
        pidGains={pidGains}
        robotParams={robotParams}
        mission={mission}
        selectedHardware={selectedHardware}
        onSelectHardware={setSelectedHardware}
        onTelemetry={handleTelemetry}
        onAdvanceWaypoint={handleAdvanceWaypoint}
        onTrailUpdate={setOdomTrail}
        onUserDriveStart={handleUserDriveStart}
        onKeyboardVecChange={setKeyboardVec}
        onExitFollowCamera={() => setCameraPreset(null)}
        cubeHandlesRef={cubeHandlesRef}
        bridgeRef={bridgeRef}
      />

      {/* Autodesk Inventor-Style 3D ViewCube (Change View Orientation & Rotate Angle) */}
      <ViewCube
        shiftedForDrawer={drawerOpen}
        onSelectOrientation={(dir, distance) => {
          setCameraPreset(null);
          bridgeRef.current?.setViewOrientation(dir, distance);
        }}
        onRotateAngle={(direction) => {
          setCameraPreset(null);
          bridgeRef.current?.rotateViewAngle(direction);
        }}
        onOrbitDrag={(dTheta, dPhi) => {
          setCameraPreset(null);
          bridgeRef.current?.orbitByDelta(dTheta, dPhi);
        }}
        cubeHandlesRef={cubeHandlesRef}
      />

      {/* Top Navigation / Brand Bar (Bean Electronics Lab logo top-left, responsive 3 zones) */}
      <header className="fixed top-0 inset-x-0 z-20 h-12 px-2.5 sm:px-4 bg-white/95 border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zone 1: Bean Electronics Lab Logo */}
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/assets/aistudio/bean_ee501aef.png"
            alt="Bean Electronics Lab"
            referrerPolicy="no-referrer"
            className="h-6 sm:h-7 w-auto object-contain"
          />
          <span className="hidden lg:inline text-xs text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="hidden lg:inline text-xs font-medium text-slate-600 whitespace-nowrap">
            Teensy 4.1 Mecanum 4WD Lab
          </span>
        </div>

        {/* Zone 2: Mode Switch (Ground Real-World vs Floating Vector Learning) */}
        <div
          role="group"
          aria-label="Simulation mode"
          className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 shrink-0"
        >
          <button
            type="button"
            onClick={() => setMode('ground')}
            className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'ground'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="sm:hidden">Ground</span>
            <span className="hidden sm:inline">Ground Arena</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('bench');
              setShowVectors(true);
            }}
            className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'bench'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="sm:hidden">Vectors</span>
            <span className="hidden sm:inline">Floating Vector Lab</span>
          </button>
        </div>

        {/* Zone 3: Primary Workbench Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="PlatformIO IDE"
            onClick={() => openDrawerTab('ide')}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'ide'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">PlatformIO</span>
          </button>
          <button
            type="button"
            aria-label="PID Tuning"
            onClick={() => openDrawerTab('pid')}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'pid'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden md:inline">PID</span>
          </button>
          <button
            type="button"
            aria-label="Odometry Map"
            onClick={() => openDrawerTab('odom')}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'odom'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Map</span>
          </button>
          <button
            type="button"
            aria-label="Serial Monitor"
            onClick={() => openDrawerTab('serial')}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'serial'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Serial</span>
          </button>
        </div>
      </header>

      {/* Subtle Top-Left Hardware Spec Card (only shown when user clicks a 3D hardware module) */}
      {activeSpec && (
        <div className="fixed top-14 left-3 z-20 w-72 bg-white border border-slate-200 rounded-xl shadow-md p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {activeSpec.name}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {activeSpec.subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHardware(null)}
              aria-label="Close hardware inspector"
              className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="mt-2.5 space-y-1 text-[11px] text-slate-600 list-disc pl-4">
            {activeSpec.specs.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Minimal Top-Left Live Odometry Strip (unobtrusive, disappears when inspecting part) */}
      {!activeSpec && !dockCollapsed && (
        <div className="fixed top-14 left-3 z-10 px-3 py-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-sm flex items-center gap-3 text-[11px] font-mono text-slate-700 tabular-nums pointer-events-auto">
          <span>
            X <strong className="text-slate-900">{telemetry.odomPose.x.toFixed(2)}m</strong>
          </span>
          <span className="text-slate-300">/</span>
          <span>
            Y <strong className="text-slate-900">{telemetry.odomPose.y.toFixed(2)}m</strong>
          </span>
          <span className="text-slate-300">/</span>
          <span>
            Yaw <strong className="text-slate-900">{telemetry.bnoYawDeg.toFixed(1)}°</strong>
          </span>
          <span className="hidden sm:inline text-slate-300">/</span>
          <span className="hidden sm:inline text-emerald-700 font-medium">
            {telemetry.batteryVoltage.toFixed(1)}V
          </span>
        </div>
      )}

      {/* Slide-over Workbench Drawer (IDE, PID, Odometry Map, Serial) */}
      <WorkbenchDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        autoHide={autoHideDrawer}
        onToggleAutoHide={() => setAutoHideDrawer((v) => !v)}
        code={firmwareCode}
        onChangeCode={setFirmwareCode}
        onCompileAndUpload={handleCompileAndUpload}
        compileStatus={compileStatus}
        telemetry={telemetry}
        pidGains={pidGains}
        onChangePidGains={setPidGains}
        pidSamples={pidSamples}
        onInjectStepPulse={() => bridgeRef.current?.injectStepPulse()}
        odomTrail={odomTrail}
        mission={mission}
        onAddWaypoint={handleAddWaypoint}
        onRemoveWaypoint={handleRemoveWaypoint}
        onClearWaypoints={handleClearWaypoints}
        onStartMission={handleStartMission}
        onStopMission={handleStopMission}
        onToggleLoop={handleToggleLoop}
        onResetOdometry={() => {
          setMission((prev) => ({ ...prev, running: false, activeIndex: 0 }));
          bridgeRef.current?.resetPose();
        }}
        serialLogs={serialLogs}
        onSendSerial={handleSendSerial}
        onClearSerial={() => setSerialLogs([])}
      />

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion; auto-hides behind open drawer on small screens) */}
      <div
        className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-20 transition-transform duration-200 max-w-[96vw] ${
          drawerOpen ? 'hidden sm:block' : ''
        } ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        {/* Vector Color Legend when Kinematics Vectors are active */}
        {(showVectors || mode === 'bench') && !dockCollapsed && (
          <div className="flex items-center justify-center gap-2.5 sm:gap-3 mb-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-white/95 border border-slate-200 shadow-sm text-[10px] sm:text-[11px] text-slate-700 mx-auto w-fit whitespace-nowrap">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block shrink-0" />
              Wheel Spin (↻/↺)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block shrink-0" />
              Tangent
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block shrink-0" />
              45° Thrust
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-600 inline-block shrink-0" />
              Net (Vx,Vy)
            </span>
          </div>
        )}

        {/* Collapse / Expand Handle */}
        <div className="flex justify-center mb-1">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-white border border-slate-200 shadow-sm text-[11px] font-medium text-slate-600 hover:text-slate-900"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Show Controls (H)
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Hide Controls (H)
              </>
            )}
          </button>
        </div>

        {/* Main Dock Panel */}
        <div className="bg-white/95 border border-slate-200 rounded-2xl shadow-lg px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-4">
          {/* Omni Joystick + Yaw (Animates on WASD/Arrow/Q/E keys) */}
          <VirtualJoystick onChange={handleJoystickChange} keyboardVec={keyboardVec} />

          <div className="hidden sm:block w-px h-16 bg-slate-200 shrink-0" />

          {/* Camera Presets & Kinematics Vector Toggles */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-medium text-slate-500 mr-1">
                Camera:
              </span>
              {(
                [
                  { id: 'isometric', label: 'Iso' },
                  { id: 'top', label: 'Top' },
                  { id: 'side', label: 'Side' },
                  { id: 'closeup', label: 'PCB' },
                  { id: 'follow', label: 'Follow' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setCameraPreset(cam.id);
                    setCameraTrigger((n) => n + 1);
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    cameraPreset === cam.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowVectors((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                  showVectors || mode === 'bench'
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {showVectors || mode === 'bench' ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                Vectors
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedHardware((cur) => (cur === 'teensy41' ? null : 'teensy41'))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedHardware
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                Hardware
              </button>

              <button
                type="button"
                onClick={() => {
                  setMission((prev) => ({ ...prev, running: false, activeIndex: 0 }));
                  bridgeRef.current?.resetPose();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
