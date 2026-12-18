import React, { useMemo, useRef, useState } from 'react';
import { Home, RotateCcw, RotateCw } from 'lucide-react';
import {
  buildFaceCells,
  HOME_ISO_TARGET,
  type FaceCellSpec,
  type FaceId,
} from '../sim/viewCubeMath';

export interface ViewCubeHandles {
  cubeEl: HTMLDivElement | null;
  compassEl: HTMLDivElement | null;
  angleEl: HTMLSpanElement | null;
}

interface ViewCubeProps {
  visible?: boolean;
  shiftedForDrawer?: boolean;
  onSelectOrientation: (dir: [number, number, number], distance: number) => void;
  onRotateAngle: (direction: -1 | 1) => void;
  onOrbitDrag: (dThetaRad: number, dPhiRad: number) => void;
  cubeHandlesRef: React.MutableRefObject<ViewCubeHandles>;
}

const CUBE_SIZE = 72;
const HALF = CUBE_SIZE / 2;

const FACE_CONFIGS: Array<{
  id: FaceId;
  title: string;
  transform: string;
  shadeClass: string;
}> = [
  {
    id: 'front',
    title: 'FRONT',
    transform: `rotateY(180deg) translateZ(${HALF}px)`,
    shadeClass: 'from-slate-100 to-slate-200/95',
  },
  {
    id: 'back',
    title: 'BACK',
    transform: `translateZ(${HALF}px)`,
    shadeClass: 'from-slate-200 to-slate-300/95',
  },
  {
    id: 'right',
    title: 'RIGHT',
    transform: `rotateY(90deg) translateZ(${HALF}px)`,
    shadeClass: 'from-slate-100 to-slate-200/95',
  },
  {
    id: 'left',
    title: 'LEFT',
    transform: `rotateY(-90deg) translateZ(${HALF}px)`,
    shadeClass: 'from-slate-200 to-slate-300/95',
  },
  {
    id: 'top',
    title: 'TOP',
    transform: `rotateX(90deg) translateZ(${HALF}px)`,
    shadeClass: 'from-white to-slate-100',
  },
  {
    id: 'bottom',
    title: 'BOT',
    transform: `rotateX(-90deg) translateZ(${HALF}px)`,
    shadeClass: 'from-slate-300 to-slate-400/95',
  },
];

export const ViewCube: React.FC<ViewCubeProps> = ({
  visible = true,
  shiftedForDrawer = false,
  onSelectOrientation,
  onRotateAngle,
  onOrbitDrag,
  cubeHandlesRef,
}) => {
  const [hoveredCell, setHoveredCell] = useState<FaceCellSpec | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    pendingCell: FaceCellSpec | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    pendingCell: null,
  });

  const faceCellsMap = useMemo(() => {
    const map: Record<FaceId, FaceCellSpec[]> = {
      front: buildFaceCells('front'),
      back: buildFaceCells('back'),
      right: buildFaceCells('right'),
      left: buildFaceCells('left'),
      top: buildFaceCells('top'),
      bottom: buildFaceCells('bottom'),
    };
    return map;
  }, []);

  if (!visible) return null;

  const handleCubePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    cell: FaceCellSpec,
  ) => {
    e.stopPropagation();
    stageRef.current?.setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      pendingCell: cell,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds.active) return;
    const dx = e.clientX - ds.lastX;
    const dy = e.clientY - ds.lastY;
    ds.lastX = e.clientX;
    ds.lastY = e.clientY;

    if (!ds.moved && Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY) > 4) {
      ds.moved = true;
    }
    if (ds.moved) {
      onOrbitDrag(-dx * 0.012, -dy * 0.012);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds.active) return;
    ds.active = false;
    if (!ds.moved && ds.pendingCell) {
      onSelectOrientation(ds.pendingCell.dir, ds.pendingCell.distance);
    }
    ds.pendingCell = null;
    try {
      stageRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore if not captured
    }
  };

  return (
    <div
      data-testid="inventor-viewcube"
      className={`fixed top-14 z-20 select-none transition-all duration-200 flex flex-col items-center ${
        shiftedForDrawer ? 'hidden sm:flex sm:right-[474px]' : 'right-3'
      }`}
    >
      {/* Top Action Row: Home Iso + Rotate Angle CCW/CW */}
      <div className="flex items-center justify-between w-[132px] px-0.5 mb-0.5">
        <button
          type="button"
          title="Home View (Iso)"
          aria-label="Home isometric view"
          onClick={() =>
            onSelectOrientation(HOME_ISO_TARGET.dir, HOME_ISO_TARGET.distance)
          }
          className="w-6 h-6 rounded-md bg-white/90 hover:bg-sky-50 border border-slate-200/90 hover:border-sky-300 text-slate-600 hover:text-sky-700 shadow-sm flex items-center justify-center transition-colors"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        <div
          className="flex items-center gap-0.5 bg-white/90 border border-slate-200/90 rounded-md p-0.5 shadow-sm"
          role="group"
          aria-label="Rotate view angle"
        >
          <button
            type="button"
            title="Rotate View Counter-Clockwise"
            aria-label="Rotate view angle left"
            onClick={() => onRotateAngle(-1)}
            className="w-5 h-5 rounded hover:bg-sky-50 text-slate-600 hover:text-sky-700 flex items-center justify-center transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            title="Rotate View Clockwise"
            aria-label="Rotate view angle right"
            onClick={() => onRotateAngle(1)}
            className="w-5 h-5 rounded hover:bg-sky-50 text-slate-600 hover:text-sky-700 flex items-center justify-center transition-colors"
          >
            <RotateCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Autodesk Inventor Style 3D Perspective Stage + Compass Ring */}
      <div
        ref={stageRef}
        className="relative w-[124px] h-[112px] flex items-center justify-center cursor-grab active:cursor-grabbing"
        style={{ perspective: '420px' }}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onMouseLeave={() => setHoveredCell(null)}
      >
        {/* Cardinal Compass Ring (+Y / +X / -Y / -X) subtly underneath the cube */}
        <div
          ref={(el) => {
            cubeHandlesRef.current.compassEl = el;
          }}
          aria-hidden="true"
          className="pointer-events-none absolute w-[104px] h-[104px] rounded-full border border-slate-400/50 bg-white/25"
          style={{
            transform: 'rotateX(64deg)',
          }}
        >
          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[8px] font-mono font-bold text-amber-600 bg-white/85 px-1 rounded">
            +Y
          </span>
          <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 text-[8px] font-mono font-semibold text-slate-500 bg-white/80 px-1 rounded">
            -Y
          </span>
          <span className="absolute top-1/2 -right-3 -translate-y-1/2 text-[8px] font-mono font-bold text-sky-600 bg-white/85 px-1 rounded">
            +X
          </span>
          <span className="absolute top-1/2 -left-3 -translate-y-1/2 text-[8px] font-mono font-semibold text-slate-500 bg-white/80 px-1 rounded">
            -X
          </span>
        </div>

        {/* 3D CSS Preserve-3D Cube synced via matrix3d directly in animation loop */}
        <div
          ref={(el) => {
            cubeHandlesRef.current.cubeEl = el;
          }}
          className="relative"
          style={{
            width: `${CUBE_SIZE}px`,
            height: `${CUBE_SIZE}px`,
            transformStyle: 'preserve-3d',
            transform:
              'matrix3d(0.707107,-0.32,0.63,0,0,0.89,0.45,0,-0.707107,-0.32,0.63,0,0,0,0,1)',
          }}
        >
          {FACE_CONFIGS.map((fc) => {
            const cells = faceCellsMap[fc.id];
            return (
              <div
                key={fc.id}
                className={`absolute inset-0 bg-gradient-to-br ${fc.shadeClass} border border-slate-500/75 shadow-inner grid grid-cols-[14px_1fr_14px] grid-rows-[14px_1fr_14px]`}
                style={{
                  transform: fc.transform,
                  backfaceVisibility: 'hidden',
                }}
              >
                {cells.map((cell) => {
                  const isHovered = hoveredCell?.label === cell.label;
                  return (
                    <button
                      key={cell.id}
                      type="button"
                      aria-label={`View orientation ${cell.label}`}
                      onMouseEnter={() => setHoveredCell(cell)}
                      onPointerDown={(e) => handleCubePointerDown(e, cell)}
                      className={`p-0 m-0 border-0 outline-none flex items-center justify-center transition-colors ${
                        cell.kind === 'center'
                          ? `text-[10px] font-bold tracking-wider ${
                              isHovered
                                ? 'bg-sky-500/85 text-white'
                                : 'text-slate-700 hover:bg-sky-500/75 hover:text-white'
                            }`
                          : cell.kind === 'edge'
                            ? isHovered
                              ? 'bg-sky-400/80'
                              : 'hover:bg-sky-400/70'
                            : isHovered
                              ? 'bg-sky-600/85'
                              : 'hover:bg-sky-600/80'
                      } ${
                        cell.kind === 'center'
                          ? 'border border-slate-400/35 rounded-[2px]'
                          : ''
                      }`}
                    >
                      {cell.kind === 'center' ? fc.title : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Orientation Label & Live Rotate Angle Pill */}
      <div className="px-2 py-0.5 rounded-md bg-white/90 border border-slate-200/90 shadow-sm text-[10px] font-mono text-slate-700 whitespace-nowrap tabular-nums">
        {hoveredCell ? (
          <span className="font-semibold text-sky-700">{hoveredCell.label}</span>
        ) : (
          <span
            ref={(el) => {
              cubeHandlesRef.current.angleEl = el;
            }}
          >
            Az 135° · El 24°
          </span>
        )}
      </div>
    </div>
  );
};
