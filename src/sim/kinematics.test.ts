import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROBOT_PARAMS,
  bodyToWheelSpeeds,
  wheelSpeedsToBody,
  radToEncoderTicks,
  encoderTicksToRad,
  integrateOdometry,
  stepPid,
  parseFirmwareConfig,
  parseSerialCommand,
  clampWheelSpeedsProportional,
  computeHolonomicWaypointCommand,
} from './kinematics';

test('Inverse kinematics produces equal positive wheel speeds for pure forward motion', () => {
  const w = bodyToWheelSpeeds({ vx: 0.8, vy: 0, omega: 0 });
  assert.ok(w.fl > 0);
  assert.equal(w.fl, w.fr);
  assert.equal(w.fr, w.rl);
  assert.equal(w.rl, w.rr);
});

test('Inverse kinematics produces correct X-pattern wheel signs for strafe left and rotation', () => {
  const strafeLeft = bodyToWheelSpeeds({ vx: 0, vy: 0.6, omega: 0 });
  assert.ok(strafeLeft.fl > 0);
  assert.ok(strafeLeft.fr < 0);
  assert.ok(strafeLeft.rl < 0);
  assert.ok(strafeLeft.rr > 0);

  const rotateCCW = bodyToWheelSpeeds({ vx: 0, vy: 0, omega: 1.5 });
  assert.ok(rotateCCW.fl < 0);
  assert.ok(rotateCCW.rl < 0);
  assert.ok(rotateCCW.fr > 0);
  assert.ok(rotateCCW.rr > 0);
});

test('Forward kinematics is exact inverse of inverse kinematics', () => {
  const input = { vx: 0.52, vy: -0.31, omega: 0.85 };
  const wheels = bodyToWheelSpeeds(input);
  const recovered = wheelSpeedsToBody(wheels);
  assert.ok(Math.abs(recovered.vx - input.vx) < 1e-9);
  assert.ok(Math.abs(recovered.vy - input.vy) < 1e-9);
  assert.ok(Math.abs(recovered.omega - input.omega) < 1e-9);
});

test('JGB370 520 encoder 1:30 gear ratio equals 1320 CPR per output revolution', () => {
  const ticks = radToEncoderTicks(2 * Math.PI, DEFAULT_ROBOT_PARAMS.cpr);
  assert.ok(Math.abs(ticks - 1320) < 1e-9);
  const radBack = encoderTicksToRad(1320, DEFAULT_ROBOT_PARAMS.cpr);
  assert.ok(Math.abs(radBack - 2 * Math.PI) < 1e-9);
});

test('Odometry integration tracks forward distance along +Y accurately from 1320 ticks', () => {
  // 1 full wheel revolution -> distance = 2 * pi * 0.04 m along +Y at theta=0
  const oneRevTicks = { fl: 1320, fr: 1320, rl: 1320, rr: 1320 };
  const pose = integrateOdometry({ x: 0, y: 0, theta: 0 }, oneRevTicks);
  const expectedDist = 2 * Math.PI * DEFAULT_ROBOT_PARAMS.wheelRadius;
  assert.ok(Math.abs(pose.x) < 1e-9);
  assert.ok(Math.abs(pose.y - expectedDist) < 1e-6);
  assert.ok(Math.abs(pose.theta) < 1e-9);
});

test('Proportional clamping keeps direction ratio while respecting max RPM', () => {
  const raw = { fl: 100, fr: 50, rl: 50, rr: 100 };
  const clamped = clampWheelSpeedsProportional(raw, 330);
  const maxRad = (330 * Math.PI) / 30;
  assert.ok(Math.abs(clamped.fl - maxRad) < 1e-6);
  assert.ok(Math.abs(clamped.fr - maxRad * 0.5) < 1e-6);
});

test('PID controller drives positive PWM toward positive setpoint without exceeding 255', () => {
  const { pwm, nextState } = stepPid(
    180,
    0,
    { kp: 1.4, ki: 0.4, kd: 0.02 },
    { integral: 0, prevError: 0, filteredDerivative: 0 },
    0.02,
  );
  assert.ok(pwm > 0 && pwm <= 255);
  assert.ok(nextState.integral >= 0);
});

test('Holonomic waypoint controller drives translation and target heading simultaneously', () => {
  const cmd = computeHolonomicWaypointCommand(
    { x: 0, y: 0, theta: 0 },
    { x: 0, y: 1.0, thetaDeg: 90 },
  );
  assert.equal(cmd.reached, false);
  assert.ok(cmd.vx > 0.1);
  assert.ok(cmd.omega > 0.5);

  const arrived = computeHolonomicWaypointCommand(
    { x: 1.0, y: 1.0, theta: Math.PI / 2 },
    { x: 1.0, y: 1.0, thetaDeg: 90 },
  );
  assert.equal(arrived.reached, true);
});

test('Firmware parser extracts PID and chassis macros and flags missing entry points', () => {
  const parsed = parseFirmwareConfig(`
    #define PID_KP 2.15
    #define PID_KI 0.45
    #define PID_KD 0.08
    #define WHEEL_RADIUS_M 0.040
    void setup() {}
    void loop() {}
  `);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.kp, 2.15);
  assert.equal(parsed.ki, 0.45);
  assert.equal(parsed.kd, 0.08);
  assert.equal(parsed.wheelRadius, 0.04);

  const invalid = parseFirmwareConfig(`#define PID_KP 1.0`);
  assert.equal(invalid.errors.length, 1);
});

test('Serial command parser parses MOVE, GOTO with optional heading, PID, MODE, and RESET_ODOM', () => {
  assert.deepEqual(parseSerialCommand('MOVE 0.5 -0.2 1.1'), {
    type: 'move',
    vx: 0.5,
    vy: -0.2,
    omega: 1.1,
  });
  assert.deepEqual(parseSerialCommand('GOTO 1.5 -0.8 45'), {
    type: 'goto',
    x: 1.5,
    y: -0.8,
    thetaDeg: 45,
  });
  assert.deepEqual(parseSerialCommand('GOTO 1.5 -0.8'), {
    type: 'goto',
    x: 1.5,
    y: -0.8,
    thetaDeg: 0,
  });
  assert.deepEqual(parseSerialCommand('PID 1.8 0.5 0.04'), {
    type: 'pid',
    kp: 1.8,
    ki: 0.5,
    kd: 0.04,
  });
  assert.deepEqual(parseSerialCommand('MODE bench'), {
    type: 'mode',
    mode: 'bench',
  });
  assert.deepEqual(parseSerialCommand('RESET_ODOM'), { type: 'reset_odom' });
});
