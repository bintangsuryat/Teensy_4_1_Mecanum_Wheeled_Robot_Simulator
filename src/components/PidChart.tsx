import React from 'react';
import type { PidGains, WheelId } from '../sim/kinematics';

export interface PidSamplePoint {
  t: number;
  target: number;
  actual: number;
}

interface PidChartProps {
  selectedWheel: WheelId;
  onSelectWheel: (w: WheelId) => void;
  samples: PidSamplePoint[];
  gains: PidGains;
  onChangeGains: (gains: PidGains) => void;
  onInjectStepPulse: () => void;
}

const WHEEL_LABELS: Record<WheelId, string> = {
  fl: 'FL (M1)',
  fr: 'FR (M2)',
  rl: 'RL (M3)',
  rr: 'RR (M4)',
};

export const PidChart: React.FC<PidChartProps> = ({
  selectedWheel,
  onSelectWheel,
  samples,
  gains,
  onChangeGains,
  onInjectStepPulse,
}) => {
  const width = 400;
  const height = 148;
  const padL = 36;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minRpm = -350;
  const maxRpm = 350;

  const mapY = (rpm: number) => {
    const clamped = Math.max(minRpm, Math.min(maxRpm, rpm));
    return padT + ((maxRpm - clamped) / (maxRpm - minRpm)) * plotH;
  };

  const toPath = (key: 'target' | 'actual') => {
    if (samples.length < 2) return '';
    return samples
      .map((s, idx) => {
        const x = padL + (idx / Math.max(1, samples.length - 1)) * plotW;
        const y = mapY(s[key]);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const latest = samples[samples.length - 1] ?? { target: 0, actual: 0 };
  const errRpm = latest.target - latest.actual;

  return (
    <div className="space-y-3">
      {/* Wheel selector + Step Test */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
          {(['fl', 'fr', 'rl', 'rr'] as WheelId[]).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onSelectWheel(w)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedWheel === w
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {WHEEL_LABELS[w]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onInjectStepPulse}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          Step Test (200 RPM)
        </button>
      </div>

      {/* Live PID Plot */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="w-3 h-0.5 bg-blue-600 inline-block" />
              Setpoint
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
              Actual (1320 CPR)
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            Err: {errRpm >= 0 ? '+' : ''}
            {errRpm.toFixed(1)} RPM
          </span>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-36 overflow-visible"
          aria-label="Real-time PID RPM response graph"
        >
          {/* Horizontal RPM grid lines */}
          {[-300, -150, 0, 150, 300].map((tick) => {
            const y = mapY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={tick === 0 ? '#94a3b8' : '#e2e8f0'}
                  strokeWidth={tick === 0 ? 1.2 : 0.8}
                  strokeDasharray={tick === 0 ? undefined : '3,3'}
                />
                <text
                  x={padL - 4}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Setpoint path */}
          <path
            d={toPath('target')}
            fill="none"
            stroke="#2563eb"
            strokeWidth={1.8}
            strokeDasharray="4,2"
          />

          {/* Actual RPM path */}
          <path
            d={toPath('actual')}
            fill="none"
            stroke="#059669"
            strokeWidth={2}
          />
        </svg>
      </div>

      {/* Interactive Kp / Ki / Kd Sliders */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">
            PID Controller Gains
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeGains({ kp: 1.45, ki: 0.65, kd: 0.03 })}
              className="px-2 py-0.5 text-[11px] rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Balanced
            </button>
            <button
              type="button"
              onClick={() => onChangeGains({ kp: 2.8, ki: 1.8, kd: 0.005 })}
              className="px-2 py-0.5 text-[11px] rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Underdamped
            </button>
            <button
              type="button"
              onClick={() => onChangeGains({ kp: 0.65, ki: 0.25, kd: 0.08 })}
              className="px-2 py-0.5 text-[11px] rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Smooth
            </button>
          </div>
        </div>

        {(
          [
            { key: 'kp', label: 'Proportional (Kp)', min: 0, max: 4, step: 0.05 },
            { key: 'ki', label: 'Integral (Ki)', min: 0, max: 3, step: 0.05 },
            { key: 'kd', label: 'Derivative (Kd)', min: 0, max: 0.25, step: 0.005 },
          ] as const
        ).map((item) => (
          <div key={item.key} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`pid-${item.key}`} className="text-slate-600">
                {item.label}
              </label>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {gains[item.key].toFixed(item.key === 'kd' ? 3 : 2)}
              </span>
            </div>
            <input
              id={`pid-${item.key}`}
              type="range"
              min={item.min}
              max={item.max}
              step={item.step}
              value={gains[item.key]}
              onChange={(e) =>
                onChangeGains({
                  ...gains,
                  [item.key]: parseFloat(e.target.value),
                })
              }
              className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
