import React, { useRef, useState, useCallback } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';

interface VirtualJoystickProps {
  onChange: (vxNorm: number, vyNorm: number, omegaNorm: number) => void;
  keyboardVec?: { vx: number; vy: number; omega: number };
  disabled?: boolean;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onChange,
  keyboardVec = { vx: 0, vy: 0, omega: 0 },
  disabled = false,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const [pointerKnob, setPointerKnob] = useState({ x: 0, y: 0 });
  const [pointerOmega, setPointerOmega] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const emit = useCallback(
    (kx: number, ky: number, w: number) => {
      // Pad: up (ky < 0) -> +vx forward; left (kx < 0) -> +vy strafe left
      onChange(-ky, -kx, w);
    },
    [onChange],
  );

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    setPointerKnob({ x: dx, y: dy });
    emit(dx, dy, pointerOmega);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    setIsDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || disabled) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    setPointerKnob({ x: 0, y: 0 });
    emit(0, 0, pointerOmega);
  };

  const triggerRotate = (val: number) => {
    if (disabled) return;
    setPointerOmega(val);
    emit(pointerKnob.x, pointerKnob.y, val);
  };

  // Combine pointer drag with live keyboard WASD / Arrow / QE state for visual animation
  let kbX = -keyboardVec.vy;
  let kbY = -keyboardVec.vx;
  const kbMag = Math.hypot(kbX, kbY);
  if (kbMag > 1) {
    kbX /= kbMag;
    kbY /= kbMag;
  }

  const displayX = isDragging ? pointerKnob.x : Math.abs(kbX) > 0.01 ? kbX : pointerKnob.x;
  const displayY = isDragging ? pointerKnob.y : Math.abs(kbY) > 0.01 ? kbY : pointerKnob.y;
  const activeOmega = pointerOmega !== 0 ? pointerOmega : keyboardVec.omega;

  const fwdActive = displayY < -0.25;
  const revActive = displayY > 0.25;
  const leftActive = displayX < -0.25;
  const rightActive = displayX > 0.25;

  return (
    <div className="flex items-center gap-3 select-none">
      {/* Omni XY Joystick */}
      <div
        ref={padRef}
        role="application"
        aria-label="Omni-directional XY virtual joystick"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative w-24 h-24 rounded-full bg-slate-100 border border-slate-300 shadow-inner touch-none cursor-grab active:cursor-grabbing flex items-center justify-center shrink-0"
      >
        {/* Crosshair guides */}
        <div className="absolute inset-x-3 h-px bg-slate-300/80 pointer-events-none" />
        <div className="absolute inset-y-3 w-px bg-slate-300/80 pointer-events-none" />
        <span
          className={`absolute top-1 text-[9px] font-mono transition-colors pointer-events-none ${
            fwdActive ? 'text-emerald-700 font-bold' : 'text-slate-400'
          }`}
        >
          FWD
        </span>
        <span
          className={`absolute bottom-1 text-[9px] font-mono transition-colors pointer-events-none ${
            revActive ? 'text-emerald-700 font-bold' : 'text-slate-400'
          }`}
        >
          REV
        </span>
        <span
          className={`absolute left-1.5 text-[9px] font-mono transition-colors pointer-events-none ${
            leftActive ? 'text-emerald-700 font-bold' : 'text-slate-400'
          }`}
        >
          L
        </span>
        <span
          className={`absolute right-1.5 text-[9px] font-mono transition-colors pointer-events-none ${
            rightActive ? 'text-emerald-700 font-bold' : 'text-slate-400'
          }`}
        >
          R
        </span>

        {/* Animated Knob (responds smoothly to both pointer drag and WASD/Arrow keys) */}
        <div
          data-testid="joystick-knob"
          style={{
            transform: `translate(${(displayX * 28).toFixed(1)}px, ${(displayY * 28).toFixed(1)}px) scale(${
              Math.hypot(displayX, displayY) > 0.1 ? 1.06 : 1
            })`,
          }}
          className="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white shadow-md pointer-events-none transition-transform duration-100 ease-out"
        />
      </div>

      {/* Yaw Rotation Controls */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-slate-500">Yaw (ω)</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Rotate counter-clockwise"
            onPointerDown={() => triggerRotate(1)}
            onPointerUp={() => triggerRotate(0)}
            onPointerLeave={() => pointerOmega !== 0 && triggerRotate(0)}
            onPointerCancel={() => triggerRotate(0)}
            className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-all duration-100 ${
              activeOmega > 0.1
                ? 'bg-emerald-600 border-emerald-700 text-white scale-95 shadow-inner'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Rotate clockwise"
            onPointerDown={() => triggerRotate(-1)}
            onPointerUp={() => triggerRotate(0)}
            onPointerLeave={() => pointerOmega !== 0 && triggerRotate(0)}
            onPointerCancel={() => triggerRotate(0)}
            className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-all duration-100 ${
              activeOmega < -0.1
                ? 'bg-emerald-600 border-emerald-700 text-white scale-95 shadow-inner'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          Q / E · WASD
        </span>
      </div>
    </div>
  );
};
