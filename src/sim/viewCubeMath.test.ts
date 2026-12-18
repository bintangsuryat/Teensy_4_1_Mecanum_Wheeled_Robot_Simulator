import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFaceCells,
  cameraOffsetToAngles,
  matrixWorldInverseToCss3d,
  normalizeViewDir,
} from './viewCubeMath';

test('normalizeViewDir preserves horizontal components and adds tiny Z offset for vertical views', () => {
  const top = normalizeViewDir(0, 1, 0);
  assert.ok(Math.abs(top[1] - 1) < 0.001);
  assert.ok(top[2] > 0);
  assert.ok(Math.abs(Math.hypot(top[0], top[1], top[2]) - 1) < 1e-6);

  const iso = normalizeViewDir(1, 1, -1);
  assert.ok(Math.abs(Math.hypot(iso[0], iso[1], iso[2]) - 1) < 1e-6);
});

test('matrixWorldInverseToCss3d maps Three.js Top view matrix correctly to CSS 3D space', () => {
  // For Top view (camera looking -Y, world +X -> +X, world +Y -> +Z, world +Z -> -Y):
  // Column-major 4x4 elements:
  const elements = [
    1, 0, 0, 0, // col 0: world +X -> (1, 0, 0)
    0, 0, 1, 0, // col 1: world +Y -> (0, 0, 1)
    0, -1, 0, 0, // col 2: world +Z -> (0, -1, 0)
    0, 0, 0, 1,
  ];
  const css = matrixWorldInverseToCss3d(elements);
  assert.equal(
    css,
    'matrix3d(1.000000,0,0,0,0,0,-1.000000,0,0,1.000000,0,0,0,0,0,1)',
  );
});

test('buildFaceCells generates 9 cells per face with exact center, edge, and corner kinds', () => {
  const topCells = buildFaceCells('top');
  assert.equal(topCells.length, 9);
  assert.equal(topCells[4].kind, 'center');
  assert.equal(topCells[4].label, 'TOP');
  assert.equal(topCells[0].kind, 'corner');
  assert.equal(topCells[0].label, 'TOP · FRONT · LEFT');
  assert.equal(topCells[1].kind, 'edge');
  assert.equal(topCells[1].label, 'TOP · FRONT');

  const frontCells = buildFaceCells('front');
  assert.equal(frontCells[4].label, 'FRONT');
  // Looking at Front (-Z) from outside, local left corresponds to world +X (RIGHT)
  assert.equal(frontCells[3].label, 'FRONT · RIGHT');
});

test('cameraOffsetToAngles reports 0 azimuth for Front (-Z) and +90 elevation for Top (+Y)', () => {
  const front = cameraOffsetToAngles(0, 0, -1);
  assert.ok(Math.abs(front.azimuthDeg) < 1e-6);
  assert.ok(Math.abs(front.elevationDeg) < 1e-6);

  const top = cameraOffsetToAngles(0, 1, 0.01);
  assert.ok(top.elevationDeg > 89);
});
