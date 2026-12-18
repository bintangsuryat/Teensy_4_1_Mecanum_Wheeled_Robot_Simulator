export type FaceId = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

export interface ViewCubeTarget {
  label: string;
  /** Direction vector from origin toward camera in Three.js world space */
  dir: [number, number, number];
  /** Preferred camera distance (meters) */
  distance: number;
}

/**
 * Normalizes a 3D direction vector, keeping a tiny +Z offset if pure vertical (±Y)
 * so OrbitControls maintains a deterministic screen-up axis (+Y_arena / -Z_world).
 */
export function normalizeViewDir(
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const safeZ = Math.abs(x) < 1e-4 && Math.abs(z) < 1e-4 ? 0.012 : z;
  const len = Math.hypot(x, y, safeZ) || 1;
  return [x / len, y / len, safeZ / len];
}

/**
 * Converts a Three.js camera.matrixWorldInverse column-major 16-element array
 * into a CSS `matrix3d(...)` string for a `transform-style: preserve-3d` cube
 * centered in CSS coordinates (X right, Y down, Z toward viewer).
 *
 * Maps world (wx, wy, wz) -> CSS (lx, ly, lz) = (wx, -wy, wz) via M = S * R_view * S.
 */
export function matrixWorldInverseToCss3d(elements: ArrayLike<number>): string {
  const c0x = elements[0];
  const c0y = -elements[1];
  const c0z = elements[2];

  const c1x = -elements[4];
  const c1y = elements[5];
  const c1z = -elements[6];

  const c2x = elements[8];
  const c2y = -elements[9];
  const c2z = elements[10];

  const f = (n: number) => (Math.abs(n) < 1e-6 ? '0' : n.toFixed(6));

  return `matrix3d(${f(c0x)},${f(c0y)},${f(c0z)},0,${f(c1x)},${f(c1y)},${f(c1z)},0,${f(c2x)},${f(c2y)},${f(c2z)},0,0,0,0,1)`;
}

/**
 * Computes human-readable azimuth (deg, 0° = Front/-Z) and elevation (deg, +90° = Top)
 * from camera offset vector relative to target.
 */
export function cameraOffsetToAngles(
  dx: number,
  dy: number,
  dz: number,
): { azimuthDeg: number; elevationDeg: number } {
  const horiz = Math.hypot(dx, dz);
  const elevationDeg = (Math.atan2(dy, horiz) * 180) / Math.PI;
  // Relative to Front (-Z): +X is Right (+90°), +Z is Back (180°), -X is Left (-90°)
  const azimuthDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return { azimuthDeg, elevationDeg };
}

/**
 * Builds the 3x3 face zone grid (Corner / Edge / Center Face) for a given cube face.
 * Each cell specifies the combined world-space camera direction & human-readable label.
 */
export interface FaceCellSpec {
  id: string;
  kind: 'center' | 'edge' | 'corner';
  label: string;
  dir: [number, number, number];
  distance: number;
}

const FACE_NORMALS: Record<FaceId, [number, number, number]> = {
  front: [0, 0, -1],
  back: [0, 0, 1],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
};

const FACE_SHORT_NAMES: Record<FaceId, string> = {
  front: 'FRONT',
  back: 'BACK',
  right: 'RIGHT',
  left: 'LEFT',
  top: 'TOP',
  bottom: 'BOT',
};

/**
 * Returns the 9 clickable 3x3 cells (row-major: top-left to bottom-right)
 * in the local 2D plane of the given CSS 3D cube face.
 */
export function buildFaceCells(face: FaceId): FaceCellSpec[] {
  // For each face as rendered in CSS 3D, define which neighbor faces sit at:
  // row=0 (local top), row=2 (local bottom), col=0 (local left), col=2 (local right)
  const adjacency: Record<
    FaceId,
    { up: FaceId; down: FaceId; left: FaceId; right: FaceId }
  > = {
    front: { up: 'top', down: 'bottom', left: 'right', right: 'left' },
    back: { up: 'top', down: 'bottom', left: 'left', right: 'right' },
    right: { up: 'top', down: 'bottom', left: 'back', right: 'front' },
    left: { up: 'top', down: 'bottom', left: 'front', right: 'back' },
    top: { up: 'front', down: 'back', left: 'left', right: 'right' },
    bottom: { up: 'back', down: 'front', left: 'left', right: 'right' },
  };

  const adj = adjacency[face];
  const base = FACE_NORMALS[face];
  const cells: FaceCellSpec[] = [];

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const parts: FaceId[] = [face];
      if (row === 0) parts.push(adj.up);
      if (row === 2) parts.push(adj.down);
      if (col === 0) parts.push(adj.left);
      if (col === 2) parts.push(adj.right);

      let vx = base[0];
      let vy = base[1];
      let vz = base[2];
      for (let i = 1; i < parts.length; i++) {
        const n = FACE_NORMALS[parts[i]];
        vx += n[0];
        vy += n[1];
        vz += n[2];
      }

      const kind: FaceCellSpec['kind'] =
        parts.length === 1 ? 'center' : parts.length === 2 ? 'edge' : 'corner';

      // Canonical ordering of labels (TOP/BOT first, then FRONT/BACK, then LEFT/RIGHT)
      const order: FaceId[] = ['top', 'bottom', 'front', 'back', 'left', 'right'];
      const sorted = [...parts].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const label = sorted.map((p) => FACE_SHORT_NAMES[p]).join(' · ');

      const distance =
        parts.length === 1 && (face === 'top' || face === 'bottom') ? 1.02 : 0.74;

      cells.push({
        id: `${face}-${row}-${col}`,
        kind,
        label,
        dir: normalizeViewDir(vx, vy, vz),
        distance,
      });
    }
  }

  return cells;
}

export const HOME_ISO_TARGET: ViewCubeTarget = {
  label: 'TOP · FRONT · RIGHT (Home)',
  dir: normalizeViewDir(1, 0.72, -1),
  distance: 0.75,
};
