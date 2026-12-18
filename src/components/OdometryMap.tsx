import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Plus,
  Trash2,
  RotateCcw,
  Repeat,
} from 'lucide-react';
import type { MissionState, RobotPose } from '../sim/kinematics';

interface OdometryMapProps {
  odomPose: RobotPose;
  trail: Array<{ x: number; y: number }>;
  mission: MissionState;
  onAddWaypoint: (x: number, y: number, thetaDeg: number) => void;
  onRemoveWaypoint: (id: string) => void;
  onClearWaypoints: () => void;
  onStartMission: () => void;
  onStopMission: () => void;
  onToggleLoop: () => void;
  onResetOdometry: () => void;
}

const ARENA_HALF_M = 1.25; // 2.5m x 2.5m arena (-1.25m to +1.25m)

export const OdometryMap: React.FC<OdometryMapProps> = ({
  odomPose,
  trail,
  mission,
  onAddWaypoint,
  onRemoveWaypoint,
  onClearWaypoints,
  onStartMission,
  onStopMission,
  onToggleLoop,
  onResetOdometry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [targetX, setTargetX] = useState('0.80');
  const [targetY, setTargetY] = useState('0.80');
  const [targetHeading, setTargetHeading] = useState('0');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const scale = (Math.min(w, h) * 0.45) / ARENA_HALF_M;

    const toPx = (mx: number, my: number) => ({
      px: cx + mx * scale,
      py: cy - my * scale,
    });

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Grid lines every 0.25m (major lines every 0.5m) across 2.5m x 2.5m (-1.25..+1.25)
    for (let m = -1.25; m <= 1.251; m += 0.25) {
      const isAxis = Math.abs(m) < 0.001;
      const isMajor = Math.abs(m % 0.5) < 0.01;
      ctx.strokeStyle = isAxis ? '#94a3b8' : isMajor ? '#cbd5e1' : '#e2e8f0';
      ctx.lineWidth = isAxis ? 1.5 : isMajor ? 1.1 : 0.7;

      const p1 = toPx(m, -ARENA_HALF_M);
      const p2 = toPx(m, ARENA_HALF_M);
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p2.px, p2.py);
      ctx.stroke();

      const q1 = toPx(-ARENA_HALF_M, m);
      const q2 = toPx(ARENA_HALF_M, m);
      ctx.beginPath();
      ctx.moveTo(q1.px, q1.py);
      ctx.lineTo(q2.px, q2.py);
      ctx.stroke();
    }

    // Outer arena boundary (-1.25m..+1.25m)
    const minCorner = toPx(-ARENA_HALF_M, ARENA_HALF_M);
    const maxCorner = toPx(ARENA_HALF_M, -ARENA_HALF_M);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(
      minCorner.px,
      minCorner.py,
      maxCorner.px - minCorner.px,
      maxCorner.py - minCorner.py,
    );

    // Axis labels & scale ticks
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('+X', w - 22, cy - 5);
    ctx.fillText('+Y', cx + 5, 12);

    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    for (const tick of [-1.0, -0.5, 0.5, 1.0]) {
      const tx = toPx(tick, 0);
      ctx.fillText(`${tick.toFixed(1)}`, tx.px - 9, cy + 11);
      const ty = toPx(0, tick);
      ctx.fillText(`${tick.toFixed(1)}`, cx + 4, ty.py + 3);
    }
    ctx.fillText('2.5m × 2.5m (±1.25m)', minCorner.px + 4, maxCorner.py - 5);

    // Odometry breadcrumb trail
    if (trail.length > 1) {
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.beginPath();
      trail.forEach((pt, idx) => {
        const { px, py } = toPx(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Planned Multi-Waypoint Connecting Route
    if (mission.waypoints.length >= 2) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      mission.waypoints.forEach((wp, idx) => {
        const { px, py } = toPx(wp.x, wp.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (mission.loop && mission.waypoints.length > 2) {
        const first = toPx(mission.waypoints[0].x, mission.waypoints[0].y);
        ctx.lineTo(first.px, first.py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw each waypoint marker with heading arrow & index number
    mission.waypoints.forEach((wp, idx) => {
      const p = toPx(wp.x, wp.y);
      const isCurrent = mission.running && idx === mission.activeIndex;
      const isDone = idx < mission.activeIndex || (!mission.running && mission.activeIndex >= mission.waypoints.length);
      const color = isCurrent ? '#2563eb' : isDone ? '#059669' : '#475569';

      // Heading direction arrow (0° = +Y up, CCW positive)
      const rad = (wp.thetaDeg * Math.PI) / 180;
      const ax = p.px - Math.sin(rad) * 16;
      const ay = p.py - Math.cos(rad) * 16;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(ax, ay);
      ctx.stroke();

      // Arrow tip
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ax, ay, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Waypoint circle badge
      ctx.fillStyle = isCurrent ? '#2563eb' : '#ffffff';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.px, p.py, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCurrent ? '#ffffff' : color;
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), p.px, p.py + 0.5);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Robot pose footprint (theta=0 points up toward +Y)
    const rp = toPx(odomPose.x, odomPose.y);
    ctx.save();
    ctx.translate(rp.px, rp.py);
    ctx.rotate(-odomPose.theta - Math.PI / 2);

    const rLen = 0.26 * scale;
    const rWid = 0.22 * scale;
    ctx.fillStyle = 'rgba(74, 210, 149, 0.85)';
    ctx.strokeStyle = '#065f46';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-rLen / 2, -rWid / 2, rLen, rWid);
    ctx.strokeRect(-rLen / 2, -rWid / 2, rLen, rWid);

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(rLen * 0.72, 0);
    ctx.lineTo(rLen * 0.5, -4);
    ctx.moveTo(rLen * 0.72, 0);
    ctx.lineTo(rLen * 0.5, 4);
    ctx.stroke();
    ctx.restore();
  }, [odomPose, trail, mission]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const scale = (Math.min(rect.width, rect.height) * 0.45) / ARENA_HALF_M;
    const clickX = (e.clientX - rect.left - cx) / scale;
    const clickY = -(e.clientY - rect.top - cy) / scale;
    const clampedX = Number(Math.max(-ARENA_HALF_M, Math.min(ARENA_HALF_M, clickX)).toFixed(2));
    const clampedY = Number(Math.max(-ARENA_HALF_M, Math.min(ARENA_HALF_M, clickY)).toFixed(2));
    const heading = parseFloat(targetHeading);
    const validHeading = Number.isFinite(heading) ? heading : 0;
    setTargetX(clampedX.toFixed(2));
    setTargetY(clampedY.toFixed(2));
    onAddWaypoint(clampedX, clampedY, validHeading);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const x = parseFloat(targetX);
    const y = parseFloat(targetY);
    const thetaDeg = parseFloat(targetHeading);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(thetaDeg)) return;
    onAddWaypoint(
      Math.max(-ARENA_HALF_M, Math.min(ARENA_HALF_M, x)),
      Math.max(-ARENA_HALF_M, Math.min(ARENA_HALF_M, y)),
      Math.max(-180, Math.min(180, thetaDeg)),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            Multi-Waypoint Odometry Map (2.5 × 2.5 m)
          </h4>
          <p className="text-[11px] text-slate-500">
            Klik peta atau isi X, Y (-1.25 s/d +1.25 m) &amp; θ (-180° s/d 180°)
          </p>
        </div>
        <button
          type="button"
          onClick={onResetOdometry}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          Reset Pose
        </button>
      </div>

      {/* 2D Map Canvas */}
      <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
        <canvas
          ref={canvasRef}
          width={320}
          height={320}
          onClick={handleCanvasClick}
          className="w-full max-w-[264px] aspect-square mx-auto cursor-crosshair block"
        />
        <div className="px-3 py-1.5 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-700 tabular-nums">
          <span>X: {odomPose.x.toFixed(2)}m</span>
          <span>Y: {odomPose.y.toFixed(2)}m</span>
          <span>θ: {((odomPose.theta * 180) / Math.PI).toFixed(1)}°</span>
        </div>
      </div>

      {/* Add Waypoint Coordinate + Heading Form */}
      <form
        onSubmit={handleAddSubmit}
        className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2"
      >
        <div className="flex items-center justify-between text-[10.5px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-2 py-1">
          <span>Batas input: <strong className="font-mono text-slate-700">X, Y: -1.25 .. +1.25 m</strong></span>
          <span className="font-mono text-slate-600">θ: -180°..180°</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label
              htmlFor="target-x"
              className="block text-[10.5px] font-medium text-slate-600 mb-0.5"
            >
              X (m)
            </label>
            <input
              id="target-x"
              type="number"
              step="0.05"
              min="-1.25"
              max="1.25"
              value={targetX}
              onChange={(e) => setTargetX(e.target.value)}
              className="w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="target-y"
              className="block text-[10.5px] font-medium text-slate-600 mb-0.5"
            >
              Y (m)
            </label>
            <input
              id="target-y"
              type="number"
              step="0.05"
              min="-1.25"
              max="1.25"
              value={targetY}
              onChange={(e) => setTargetY(e.target.value)}
              className="w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="target-heading"
              className="block text-[10.5px] font-medium text-slate-600 mb-0.5"
            >
              Heading (θ°)
            </label>
            <input
              id="target-heading"
              type="number"
              step="15"
              min="-180"
              max="180"
              value={targetHeading}
              onChange={(e) => setTargetHeading(e.target.value)}
              className="w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Waypoint
          </button>

          {mission.running ? (
            <button
              type="button"
              onClick={onStopMission}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors"
            >
              <Square className="w-3 h-3" />
              Stop Mission
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartMission}
              disabled={mission.waypoints.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors"
            >
              <Play className="w-3 h-3" />
              Run Mission
            </button>
          )}
        </div>
      </form>

      {/* Waypoint Queue List */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-800">
            Waypoints ({mission.waypoints.length})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLoop}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                mission.loop
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Repeat className="w-3 h-3" />
              Loop
            </button>
            {mission.waypoints.length > 0 && (
              <button
                type="button"
                onClick={onClearWaypoints}
                className="text-slate-500 hover:text-rose-600 text-[10.5px] font-medium"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {mission.waypoints.length === 0 ? (
          <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
            No waypoints queued. Click the map or press Add Waypoint.
          </div>
        ) : (
          <div className="max-h-32 overflow-y-auto lab-scroll divide-y divide-slate-100">
            {mission.waypoints.map((wp, idx) => {
              const isActive = mission.running && idx === mission.activeIndex;
              const isDone =
                idx < mission.activeIndex ||
                (!mission.running && mission.activeIndex >= mission.waypoints.length);
              return (
                <div
                  key={wp.id}
                  className={`px-3 py-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums ${
                    isActive ? 'bg-blue-50/80 text-blue-900' : 'text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">WP {idx + 1}</span>
                    <span>
                      ({wp.x.toFixed(2)}m, {wp.y.toFixed(2)}m)
                    </span>
                    <span className="text-slate-500">θ {wp.thetaDeg}°</span>
                    {isActive && (
                      <span className="text-[10px] font-sans font-medium text-blue-700">
                        Active
                      </span>
                    )}
                    {isDone && (
                      <span className="text-[10px] font-sans font-medium text-emerald-700">
                        Done
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove waypoint ${idx + 1}`}
                    onClick={() => onRemoveWaypoint(wp.id)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
