export type WheelId = 'fl' | 'fr' | 'rl' | 'rr';

export interface WheelValues {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface RobotGeometryParams {
  wheelRadius: number; // meters (0.04m = 80mm mecanum wheel)
  lx: number; // half wheelbase (m)
  ly: number; // half trackwidth (m)
  cpr: number; // 30 * 44 = 1320 CPR at output shaft
  maxRpm: number; // JGB370 1:30 12V rated ~330 RPM
}

export const DEFAULT_ROBOT_PARAMS: RobotGeometryParams = {
  wheelRadius: 0.04,
  lx: 0.115,
  ly: 0.115,
  cpr: 1320,
  maxRpm: 330,
};

export interface BodyVelocity {
  vx: number; // m/s forward (+X_body)
  vy: number; // m/s strafe left (+Y_body)
  omega: number; // rad/s CCW yaw
}

export interface RobotPose {
  x: number; // meters in lab frame (+X right at theta=0)
  y: number; // meters in lab frame (+Y forward/up at theta=0)
  theta: number; // radians heading (CCW from +Y axis)
}

export interface PidGains {
  kp: number;
  ki: number;
  kd: number;
}

export interface PidState {
  integral: number;
  prevError: number;
  filteredDerivative: number;
}

export interface MotorChannelState {
  targetRpm: number;
  actualRpm: number;
  pwmDuty: number; // -255..255 for BTS7960
  encoderTicks: number; // cumulative 1320 CPR ticks
  currentAmps: number;
  pid: PidState;
}

export interface WaypointItem {
  id: string;
  x: number;
  y: number;
  thetaDeg: number;
}

export interface MissionState {
  waypoints: WaypointItem[];
  activeIndex: number;
  running: boolean;
  loop: boolean;
}

export interface SimTelemetry {
  pose: RobotPose;
  odomPose: RobotPose;
  bodyVel: BodyVelocity;
  bnoYawDeg: number;
  bnoPitchDeg: number;
  bnoRollDeg: number;
  batteryVoltage: number;
  totalCurrentAmps: number;
  motors: Record<WheelId, MotorChannelState>;
  mission: MissionState;
  mode: 'ground' | 'bench';
}

export function rpmToRadPerSec(rpm: number): number {
  return (rpm * Math.PI) / 30;
}

export function radPerSecToRpm(radPerSec: number): number {
  return (radPerSec * 30) / Math.PI;
}

/**
 * Inverse Kinematics for 4-Wheel Mecanum (Real Top-View X-Configuration)
 * Viewed from above, rollers form an 'X' pointing toward chassis center:
 * FL(\), FR(/), RL(/), RR(\).
 * Body frame: +vx forward, +vy strafe left, +omega CCW yaw
 */
export function bodyToWheelSpeeds(
  vel: BodyVelocity,
  params: RobotGeometryParams = DEFAULT_ROBOT_PARAMS,
): WheelValues {
  const { wheelRadius, lx, ly } = params;
  const k = lx + ly;
  return {
    fl: (vel.vx + vel.vy - k * vel.omega) / wheelRadius,
    fr: (vel.vx - vel.vy + k * vel.omega) / wheelRadius,
    rl: (vel.vx - vel.vy - k * vel.omega) / wheelRadius,
    rr: (vel.vx + vel.vy + k * vel.omega) / wheelRadius,
  };
}

/**
 * Forward Kinematics for 4-Wheel Mecanum (Real Top-View X-Configuration)
 */
export function wheelSpeedsToBody(
  wheels: WheelValues,
  params: RobotGeometryParams = DEFAULT_ROBOT_PARAMS,
): BodyVelocity {
  const { wheelRadius, lx, ly } = params;
  const k = lx + ly;
  const r4 = wheelRadius / 4;
  return {
    vx: (wheels.fl + wheels.fr + wheels.rl + wheels.rr) * r4,
    vy: (wheels.fl - wheels.fr - wheels.rl + wheels.rr) * r4,
    omega: (-wheels.fl + wheels.fr - wheels.rl + wheels.rr) * (r4 / k),
  };
}

/**
 * Scale wheel angular speeds proportionally if any wheel exceeds maxRpm
 */
export function clampWheelSpeedsProportional(
  wheels: WheelValues,
  maxRpm: number,
): WheelValues {
  const maxRad = rpmToRadPerSec(maxRpm);
  const peak = Math.max(
    Math.abs(wheels.fl),
    Math.abs(wheels.fr),
    Math.abs(wheels.rl),
    Math.abs(wheels.rr),
  );
  if (peak <= maxRad || peak === 0) return wheels;
  const scale = maxRad / peak;
  return {
    fl: wheels.fl * scale,
    fr: wheels.fr * scale,
    rl: wheels.rl * scale,
    rr: wheels.rr * scale,
  };
}

/**
 * JGB370 520 Encoder (44 CPR motor shaft * 1:30 gearbox = 1320 CPR output)
 */
export function radToEncoderTicks(
  radians: number,
  cpr: number = DEFAULT_ROBOT_PARAMS.cpr,
): number {
  return (radians / (2 * Math.PI)) * cpr;
}

export function encoderTicksToRad(
  ticks: number,
  cpr: number = DEFAULT_ROBOT_PARAMS.cpr,
): number {
  return (ticks / cpr) * 2 * Math.PI;
}

/**
 * Integrate 2D Odometry pose from wheel encoder tick deltas + optional BNO055 heading
 */
export function integrateOdometry(
  pose: RobotPose,
  deltaTicks: WheelValues,
  params: RobotGeometryParams = DEFAULT_ROBOT_PARAMS,
  bnoTheta?: number,
): RobotPose {
  const dRad: WheelValues = {
    fl: encoderTicksToRad(deltaTicks.fl, params.cpr),
    fr: encoderTicksToRad(deltaTicks.fr, params.cpr),
    rl: encoderTicksToRad(deltaTicks.rl, params.cpr),
    rr: encoderTicksToRad(deltaTicks.rr, params.cpr),
  };

  const { wheelRadius, lx, ly } = params;
  const k = lx + ly;
  const r4 = wheelRadius / 4;

  const dxBody = (dRad.fl + dRad.fr + dRad.rl + dRad.rr) * r4;
  const dyBody = (dRad.fl - dRad.fr - dRad.rl + dRad.rr) * r4;
  const dTheta = (-dRad.fl + dRad.fr - dRad.rl + dRad.rr) * (r4 / k);

  const nextTheta =
    bnoTheta !== undefined ? bnoTheta : normalizeAngle(pose.theta + dTheta);
  const midTheta = pose.theta + (bnoTheta !== undefined ? shortestAngleDiff(pose.theta, bnoTheta) * 0.5 : dTheta * 0.5);

  const cosT = Math.cos(midTheta);
  const sinT = Math.sin(midTheta);

  // At theta=0, robot forward (+dxBody) aligns with +Y and strafe left (+dyBody) aligns with -X
  return {
    x: pose.x - dxBody * sinT - dyBody * cosT,
    y: pose.y + dxBody * cosT - dyBody * sinT,
    theta: nextTheta,
  };
}

export function normalizeAngle(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function shortestAngleDiff(from: number, to: number): number {
  return normalizeAngle(to - from);
}

/**
 * Holonomic Mecanum Waypoint Controller:
 * Drives toward (target.x, target.y) while simultaneously rotating to match target.thetaDeg.
 */
export function computeHolonomicWaypointCommand(
  pose: RobotPose,
  target: { x: number; y: number; thetaDeg: number },
): { vx: number; vy: number; omega: number; reached: boolean } {
  const dx = target.x - pose.x;
  const dy = target.y - pose.y;
  const dist = Math.hypot(dx, dy);
  const targetTheta = normalizeAngle((target.thetaDeg * Math.PI) / 180);
  const headingErr = shortestAngleDiff(pose.theta, targetTheta);

  const posReached = dist < 0.04;
  const angleReached = Math.abs(headingErr) < (3 * Math.PI) / 180;

  if (posReached && angleReached) {
    return { vx: 0, vy: 0, omega: 0, reached: true };
  }

  let vx = 0;
  let vy = 0;
  if (!posReached && dist > 1e-6) {
    const speed = Math.min(0.68, Math.max(0.12, dist * 1.45));
    const worldVx = (dx / dist) * speed;
    const worldVy = (dy / dist) * speed;
    const cosT = Math.cos(pose.theta);
    const sinT = Math.sin(pose.theta);
    vx = -worldVx * sinT + worldVy * cosT;
    vy = -worldVx * cosT - worldVy * sinT;
  }

  const omega = angleReached
    ? 0
    : Math.max(-2.0, Math.min(2.0, headingErr * 2.2));

  return { vx, vy, omega, reached: false };
}

/**
 * Discrete PID controller step with anti-windup and derivative low-pass filter
 * Outputs PWM command in [-255, 255]
 */
export function stepPid(
  setpointRpm: number,
  measuredRpm: number,
  gains: PidGains,
  state: PidState,
  dt: number,
  maxRpm: number = DEFAULT_ROBOT_PARAMS.maxRpm,
): { pwm: number; nextState: PidState } {
  if (dt <= 0) {
    return { pwm: 0, nextState: state };
  }

  // Deadband stop when setpoint is zero and motor nearly stopped
  if (Math.abs(setpointRpm) < 0.5 && Math.abs(measuredRpm) < 2) {
    return {
      pwm: 0,
      nextState: {
        integral: state.integral * 0.7,
        prevError: 0,
        filteredDerivative: 0,
      },
    };
  }

  const error = setpointRpm - measuredRpm;
  const rawDeriv = (error - state.prevError) / dt;
  const alpha = Math.min(1, dt * 20);
  const filteredDerivative =
    state.filteredDerivative + alpha * (rawDeriv - state.filteredDerivative);

  // Feed-forward baseline PWM from motor RPM rating (255 PWM ~ maxRpm)
  const feedforward = (setpointRpm / maxRpm) * 255 * 0.72;

  const tentativeIntegral = Math.max(
    -150,
    Math.min(150, state.integral + error * dt),
  );

  const pTerm = gains.kp * error;
  const iTerm = gains.ki * tentativeIntegral;
  const dTerm = gains.kd * filteredDerivative;

  const rawPwm = feedforward + pTerm + iTerm + dTerm;
  const clampedPwm = Math.max(-255, Math.min(255, rawPwm));

  // Anti-windup: only commit integral if output didn't saturate further in same direction
  const saturated = Math.abs(rawPwm) > 255 && Math.sign(rawPwm) === Math.sign(error);
  const nextIntegral = saturated ? state.integral : tentativeIntegral;

  return {
    pwm: clampedPwm,
    nextState: {
      integral: nextIntegral,
      prevError: error,
      filteredDerivative,
    },
  };
}

/**
 * Simple first-order DC motor + gearbox plant dynamics step
 */
export function stepMotorPlant(
  currentRpm: number,
  pwmDuty: number,
  dt: number,
  maxRpm: number = DEFAULT_ROBOT_PARAMS.maxRpm,
  loadFriction: number = 0.08,
): number {
  const targetNoLoadRpm = (pwmDuty / 255) * maxRpm * (1 - loadFriction * 0.35);
  // Mechanical time constant ~0.095s for JGB370 1:30 under chassis load
  const tau = 0.095;
  const blend = 1 - Math.exp(-dt / tau);
  return currentRpm + (targetNoLoadRpm - currentRpm) * blend;
}

/**
 * Compute per-wheel roller force vectors (in robot local frame) for educational mode
 * Each wheel produces a thrust vector angled at ±45° relative to chassis forward axis
 */
export function computeRollerThrustVectors(wheels: WheelValues): Record<
  WheelId,
  { spinSign: number; fx: number; fy: number; angleDeg: number }
> {
  // Real Top-View X-config (FL\, FR/, RL/, RR\):
  // FL forward (+w) -> pushes (+1, +1)/sqrt(2) (forward-left)  -> angle +45 deg
  // FR forward (+w) -> pushes (+1, -1)/sqrt(2) (forward-right) -> angle -45 deg
  // RL forward (+w) -> pushes (+1, -1)/sqrt(2) (forward-right) -> angle -45 deg
  // RR forward (+w) -> pushes (+1, +1)/sqrt(2) (forward-left)  -> angle +45 deg
  const s = Math.SQRT1_2;
  return {
    fl: {
      spinSign: Math.sign(wheels.fl),
      fx: wheels.fl * s,
      fy: wheels.fl * s,
      angleDeg: 45,
    },
    fr: {
      spinSign: Math.sign(wheels.fr),
      fx: wheels.fr * s,
      fy: -wheels.fr * s,
      angleDeg: -45,
    },
    rl: {
      spinSign: Math.sign(wheels.rl),
      fx: wheels.rl * s,
      fy: -wheels.rl * s,
      angleDeg: -45,
    },
    rr: {
      spinSign: Math.sign(wheels.rr),
      fx: wheels.rr * s,
      fy: wheels.rr * s,
      angleDeg: 45,
    },
  };
}

export interface ParsedFirmwareConfig {
  kp?: number;
  ki?: number;
  kd?: number;
  maxRpm?: number;
  wheelRadius?: number;
  lx?: number;
  ly?: number;
  errors: string[];
}

/**
 * Parse Teensy 4.1 C++ source macros/constants so user edits in PlatformIO IDE
 * genuinely reconfigure the live simulator!
 */
export function parseFirmwareConfig(code: string): ParsedFirmwareConfig {
  const errors: string[] = [];

  if (!code.includes('setup()') || !code.includes('loop()')) {
    errors.push('Missing Arduino entry points: void setup() and void loop() are required.');
  }

  const extractFloat = (pattern: RegExp): number | undefined => {
    const match = code.match(pattern);
    if (!match) return undefined;
    const val = parseFloat(match[1]);
    return Number.isFinite(val) ? val : undefined;
  };

  const kp = extractFloat(/(?:#define\s+PID_KP|float\s+kp\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const ki = extractFloat(/(?:#define\s+PID_KI|float\s+ki\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const kd = extractFloat(/(?:#define\s+PID_KD|float\s+kd\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const maxRpm = extractFloat(/(?:#define\s+MAX_WHEEL_RPM|const\s+float\s+MAX_RPM\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const wheelRadius = extractFloat(/(?:#define\s+WHEEL_RADIUS_M|const\s+float\s+WHEEL_RADIUS\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const lx = extractFloat(/(?:#define\s+CHASSIS_LX_M|const\s+float\s+LX\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);
  const ly = extractFloat(/(?:#define\s+CHASSIS_LY_M|const\s+float\s+LY\s*=)\s*([0-9]+(?:\.[0-9]+)?)/i);

  return { kp, ki, kd, maxRpm, wheelRadius, lx, ly, errors };
}

export type SerialCommand =
  | { type: 'help' }
  | { type: 'stop' }
  | { type: 'reset_odom' }
  | { type: 'mode'; mode: 'ground' | 'bench' }
  | { type: 'move'; vx: number; vy: number; omega: number }
  | { type: 'goto'; x: number; y: number; thetaDeg: number }
  | { type: 'pid'; kp: number; ki: number; kd: number }
  | { type: 'status' }
  | { type: 'unknown'; raw: string };

export function parseSerialCommand(input: string): SerialCommand {
  const trimmed = input.trim();
  if (!trimmed) return { type: 'unknown', raw: '' };
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toUpperCase();

  switch (cmd) {
    case 'HELP':
      return { type: 'help' };
    case 'STOP':
      return { type: 'stop' };
    case 'RESET':
    case 'RESET_ODOM':
      return { type: 'reset_odom' };
    case 'STATUS':
      return { type: 'status' };
    case 'MODE': {
      const arg = (parts[1] || '').toLowerCase();
      if (arg === 'ground' || arg === 'bench' || arg === 'float') {
        return { type: 'mode', mode: arg === 'ground' ? 'ground' : 'bench' };
      }
      return { type: 'unknown', raw: trimmed };
    }
    case 'MOVE': {
      const vx = parseFloat(parts[1] ?? '0');
      const vy = parseFloat(parts[2] ?? '0');
      const omega = parseFloat(parts[3] ?? '0');
      if ([vx, vy, omega].every(Number.isFinite)) {
        return {
          type: 'move',
          vx: Math.max(-1.2, Math.min(1.2, vx)),
          vy: Math.max(-1.2, Math.min(1.2, vy)),
          omega: Math.max(-3.0, Math.min(3.0, omega)),
        };
      }
      return { type: 'unknown', raw: trimmed };
    }
    case 'GOTO': {
      const x = parseFloat(parts[1] ?? '');
      const y = parseFloat(parts[2] ?? '');
      const thetaDeg = parts[3] !== undefined ? parseFloat(parts[3]) : 0;
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(thetaDeg)) {
        return { type: 'goto', x, y, thetaDeg };
      }
      return { type: 'unknown', raw: trimmed };
    }
    case 'PID': {
      const kp = parseFloat(parts[1] ?? '');
      const ki = parseFloat(parts[2] ?? '');
      const kd = parseFloat(parts[3] ?? '');
      if ([kp, ki, kd].every((n) => Number.isFinite(n) && n >= 0)) {
        return { type: 'pid', kp, ki, kd };
      }
      return { type: 'unknown', raw: trimmed };
    }
    default:
      return { type: 'unknown', raw: trimmed };
  }
}
