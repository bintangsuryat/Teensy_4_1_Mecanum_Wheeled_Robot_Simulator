import React, { useState, useRef, useEffect } from 'react';
import {
  Code2,
  Terminal,
  Sliders,
  MapPin,
  Upload,
  CheckCircle2,
  AlertCircle,
  Send,
  Trash2,
  X,
  Pin,
  PinOff,
} from 'lucide-react';
import type { MissionState, PidGains, SimTelemetry, WheelId } from '../sim/kinematics';
import { TEENSY_PLATFORMIO_INI } from '../sim/firmwareSample';
import { PidChart, type PidSamplePoint } from './PidChart';
import { OdometryMap } from './OdometryMap';

export type WorkbenchTab = 'ide' | 'pid' | 'odom' | 'serial';

export interface SerialLogEntry {
  id: number;
  ts: string;
  dir: 'rx' | 'tx' | 'sys';
  text: string;
}

interface WorkbenchDrawerProps {
  open: boolean;
  activeTab: WorkbenchTab;
  onTabChange: (tab: WorkbenchTab) => void;
  onClose: () => void;
  autoHide: boolean;
  onToggleAutoHide: () => void;
  code: string;
  onChangeCode: (code: string) => void;
  onCompileAndUpload: () => { ok: boolean; message: string };
  compileStatus: { state: 'idle' | 'building' | 'success' | 'error'; message: string };
  telemetry: SimTelemetry;
  pidGains: PidGains;
  onChangePidGains: (gains: PidGains) => void;
  pidSamples: Record<WheelId, PidSamplePoint[]>;
  onInjectStepPulse: () => void;
  odomTrail: Array<{ x: number; y: number }>;
  mission: MissionState;
  onAddWaypoint: (x: number, y: number, thetaDeg: number) => void;
  onRemoveWaypoint: (id: string) => void;
  onClearWaypoints: () => void;
  onStartMission: () => void;
  onStopMission: () => void;
  onToggleLoop: () => void;
  onResetOdometry: () => void;
  serialLogs: SerialLogEntry[];
  onSendSerial: (cmd: string) => void;
  onClearSerial: () => void;
}

export const WorkbenchDrawer: React.FC<WorkbenchDrawerProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  autoHide,
  onToggleAutoHide,
  code,
  onChangeCode,
  onCompileAndUpload,
  compileStatus,
  telemetry,
  pidGains,
  onChangePidGains,
  pidSamples,
  onInjectStepPulse,
  odomTrail,
  mission,
  onAddWaypoint,
  onRemoveWaypoint,
  onClearWaypoints,
  onStartMission,
  onStopMission,
  onToggleLoop,
  onResetOdometry,
  serialLogs,
  onSendSerial,
  onClearSerial,
}) => {
  const [selectedWheel, setSelectedWheel] = useState<WheelId>('fl');
  const [serialInput, setSerialInput] = useState('');
  const [showIni, setShowIni] = useState(false);
  const serialBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'serial' && serialBottomRef.current) {
      serialBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [serialLogs.length, activeTab]);

  if (!open) return null;

  const handleSerialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialInput.trim()) return;
    onSendSerial(serialInput);
    setSerialInput('');
  };

  return (
    <aside
      aria-label="Teensy 4.1 Engineering Workbench"
      className="fixed top-14 right-3 bottom-3 sm:bottom-24 z-30 w-[calc(100vw-24px)] sm:w-[440px] bg-white border border-slate-200 rounded-2xl shadow-lg flex flex-col overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 min-w-0">
          {(
            [
              { id: 'ide', label: 'PlatformIO', icon: Code2 },
              { id: 'pid', label: 'PID', icon: Sliders },
              { id: 'odom', label: 'Map', icon: MapPin },
              { id: 'serial', label: 'Serial', icon: Terminal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleAutoHide}
            title={
              autoHide
                ? 'Auto-hide enabled: panel closes when driving'
                : 'Pinned open while driving'
            }
            aria-label={autoHide ? 'Disable panel auto-hide' : 'Enable panel auto-hide'}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              autoHide
                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                : 'text-slate-500 hover:bg-slate-200/60'
            }`}
          >
            {autoHide ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workbench panel"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto lab-scroll p-3.5 bg-[#F8FAFC]">
        {activeTab === 'ide' && (
          <div className="flex flex-col h-full gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => setShowIni(false)}
                  className={`px-2 py-1 rounded font-mono text-[11px] ${
                    !showIni
                      ? 'bg-white border border-slate-200 text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  src/main.cpp
                </button>
                <button
                  type="button"
                  onClick={() => setShowIni(true)}
                  className={`px-2 py-1 rounded font-mono text-[11px] ${
                    showIni
                      ? 'bg-white border border-slate-200 text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  platformio.ini
                </button>
              </div>

              <button
                type="button"
                onClick={onCompileAndUpload}
                disabled={compileStatus.state === 'building'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {compileStatus.state === 'building'
                  ? 'Uploading...'
                  : 'Upload to Teensy 4.1'}
              </button>
            </div>

            {compileStatus.state !== 'idle' && (
              <div
                className={`px-3 py-2 rounded-lg text-xs flex items-start gap-2 border ${
                  compileStatus.state === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : compileStatus.state === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                {compileStatus.state === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="font-mono text-[11px] leading-relaxed">
                  {compileStatus.message}
                </span>
              </div>
            )}

            {showIni ? (
              <pre className="flex-1 p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11.5px] leading-relaxed overflow-auto lab-scroll border border-slate-800">
                {TEENSY_PLATFORMIO_INI}
              </pre>
            ) : (
              <textarea
                aria-label="Teensy 4.1 C++ source code editor"
                value={code}
                onChange={(e) => onChangeCode(e.target.value)}
                spellCheck={false}
                className="flex-1 min-h-[340px] w-full p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11.5px] leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500 lab-scroll border border-slate-800"
              />
            )}

            <p className="text-[11px] text-slate-500">
              Edit <code className="text-slate-700">#define PID_KP / KI / KD</code> or geometry macros and upload to update the live Teensy 4.1 firmware.
            </p>
          </div>
        )}

        {activeTab === 'pid' && (
          <div className="space-y-3">
            <PidChart
              selectedWheel={selectedWheel}
              onSelectWheel={setSelectedWheel}
              samples={pidSamples[selectedWheel]}
              gains={pidGains}
              onChangeGains={onChangePidGains}
              onInjectStepPulse={onInjectStepPulse}
            />

            {/* Per-wheel JGB370 + BTS7960 Telemetry Table */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  JGB370 1320 CPR & BTS7960 Channels
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {telemetry.batteryVoltage.toFixed(1)}V · {telemetry.totalCurrentAmps.toFixed(2)}A
                </span>
              </div>
              <div className="divide-y divide-slate-100 text-[11px] font-mono tabular-nums">
                {(['fl', 'fr', 'rl', 'rr'] as WheelId[]).map((id) => {
                  const m = telemetry.motors[id];
                  return (
                    <div
                      key={id}
                      className="px-3 py-1.5 grid grid-cols-4 items-center text-slate-700"
                    >
                      <span className="font-semibold uppercase text-slate-900">
                        {id}
                      </span>
                      <span>{m.actualRpm.toFixed(0)} RPM</span>
                      <span>PWM {m.pwmDuty.toFixed(0)}</span>
                      <span className="text-right text-slate-500">
                        {Math.round(m.encoderTicks)} t
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'odom' && (
          <div className="space-y-3">
            <OdometryMap
              odomPose={telemetry.odomPose}
              trail={odomTrail}
              mission={mission}
              onAddWaypoint={onAddWaypoint}
              onRemoveWaypoint={onRemoveWaypoint}
              onClearWaypoints={onClearWaypoints}
              onStartMission={onStartMission}
              onStopMission={onStopMission}
              onToggleLoop={onToggleLoop}
              onResetOdometry={onResetOdometry}
            />

            {/* BNO055 9-DOF Sensor Readout */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-xs font-semibold text-slate-800 mb-2">
                BNO055 9-DOF IMU Orientation
              </div>
              <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                <div className="rounded-lg bg-slate-50 py-1.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Yaw (Heading)</div>
                  <div className="text-xs font-semibold text-slate-900">
                    {telemetry.bnoYawDeg.toFixed(1)}°
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Pitch</div>
                  <div className="text-xs font-semibold text-slate-900">
                    {telemetry.bnoPitchDeg.toFixed(1)}°
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Roll</div>
                  <div className="text-xs font-semibold text-slate-900">
                    {telemetry.bnoRollDeg.toFixed(1)}°
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'serial' && (
          <div className="flex flex-col h-full gap-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono">
                Port: Teensy 4.1 USB · 115200 baud
              </span>
              <button
                type="button"
                onClick={onClearSerial}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>

            <div className="flex-1 min-h-[290px] rounded-xl bg-slate-900 text-slate-100 p-3 font-mono text-[11px] leading-relaxed overflow-y-auto lab-scroll border border-slate-800 space-y-1">
              {serialLogs.map((entry) => (
                <div key={entry.id} className="break-words">
                  <span className="text-slate-500 mr-2">{entry.ts}</span>
                  <span
                    className={
                      entry.dir === 'tx'
                        ? 'text-sky-400'
                        : entry.dir === 'sys'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }
                  >
                    {entry.text}
                  </span>
                </div>
              ))}
              <div ref={serialBottomRef} />
            </div>

            {/* Quick Commands */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {['HELP', 'STATUS', 'GOTO 0.8 0.8', 'MODE BENCH', 'STOP'].map(
                (cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => onSendSerial(cmd)}
                    className="px-2 py-1 text-[10.5px] font-mono rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  >
                    {cmd}
                  </button>
                ),
              )}
            </div>

            <form onSubmit={handleSerialSubmit} className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Serial command input"
                placeholder="Type command (e.g. MOVE 0.5 0 0, GOTO 1 1, PID 1.5 0.6 0.03)..."
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                aria-label="Send serial command"
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </form>
          </div>
        )}
      </div>
    </aside>
  );
};
