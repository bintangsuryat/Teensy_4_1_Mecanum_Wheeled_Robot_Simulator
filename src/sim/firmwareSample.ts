export const TEENSY_PLATFORMIO_INI = `[env:teensy41]
platform = teensy
board = teensy41
framework = arduino
monitor_speed = 115200
lib_deps =
  adafruit/Adafruit BNO055 @ ^1.6.3
  paulstoffregen/Encoder @ ^1.4.4
  adafruit/Adafruit Unified Sensor @ ^1.1.14`;

export const TEENSY_SAMPLE_FIRMWARE = `// Bean Electronics Lab — Teensy 4.1 4WD Mecanum Firmware
// Hardware: Teensy 4.1 + BNO055 (I2C Wire) + 4x BTS7960 + 4x JGB370 1320 CPR

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_BNO055.h>
#include <Encoder.h>

// --- Physical & Encoder Parameters ---
#define WHEEL_RADIUS_M   0.040    // 80 mm Mecanum wheel radius
#define CHASSIS_LX_M     0.115    // Half wheelbase (m)
#define CHASSIS_LY_M     0.115    // Half trackwidth (m)
#define ENCODER_CPR      1320.0   // JGB370 520 (44 CPR * 1:30 gear)
#define MAX_WHEEL_RPM    330.0    // 12V JGB370 rated output speed

// --- PID Velocity Control Gains (Live Tunable) ---
#define PID_KP           1.45
#define PID_KI           0.65
#define PID_KD           0.03

// --- BTS7960 Driver Pin Map (RPWM / LPWM + Hardware PWM) ---
const int FL_RPWM = 2,  FL_LPWM = 3;
const int FR_RPWM = 4,  FR_LPWM = 5;
const int RL_RPWM = 6,  RL_LPWM = 7;
const int RR_RPWM = 8,  RR_LPWM = 9;

// --- Quadrature Encoders (Teensy 4.1 Hardware Interrupts) ---
Encoder encFL(24, 25);
Encoder encFR(26, 27);
Encoder encRL(28, 29);
Encoder encRR(30, 31);

Adafruit_BNO055 bno = Adafruit_BNO055(55, 0x28, &Wire);

struct PidState { float integral = 0.0f; float prevErr = 0.0f; };
PidState pidFL, pidFR, pidRL, pidRR;

float targetVx = 0.0f, targetVy = 0.0f, targetOmega = 0.0f;
float odomX = 0.0f, odomY = 0.0f, odomTheta = 0.0f;
long prevTicks[4] = {0, 0, 0, 0};

void setBts7960Pwm(int rpwmPin, int lpwmPin, int pwm) {
  pwm = constrain(pwm, -255, 255);
  if (pwm >= 0) {
    analogWrite(rpwmPin, pwm);
    analogWrite(lpwmPin, 0);
  } else {
    analogWrite(rpwmPin, 0);
    analogWrite(lpwmPin, -pwm);
  }
}

float computePid(float targetRpm, float actualRpm, PidState &st, float dt) {
  float err = targetRpm - actualRpm;
  st.integral = constrain(st.integral + err * dt, -150.0f, 150.0f);
  float deriv = (err - st.prevErr) / dt;
  st.prevErr = err;
  float ff = (targetRpm / MAX_WHEEL_RPM) * 255.0f * 0.72f;
  return constrain(ff + PID_KP * err + PID_KI * st.integral + PID_KD * deriv, -255.0f, 255.0f);
}

void computeMecanumIK(float vx, float vy, float omega, float *outRpm) {
  float k = CHASSIS_LX_M + CHASSIS_LY_M;
  float rad2rpm = 30.0f / PI;
  outRpm[0] = ((vx + vy - k * omega) / WHEEL_RADIUS_M) * rad2rpm; // FL
  outRpm[1] = ((vx - vy + k * omega) / WHEEL_RADIUS_M) * rad2rpm; // FR
  outRpm[2] = ((vx - vy - k * omega) / WHEEL_RADIUS_M) * rad2rpm; // RL
  outRpm[3] = ((vx + vy + k * omega) / WHEEL_RADIUS_M) * rad2rpm; // RR
}

void setup() {
  Serial.begin(115200);
  analogWriteFrequency(FL_RPWM, 20000); // 20 kHz silent BTS7960 PWM
  if (!bno.begin()) {
    Serial.println("[ERR] BNO055 not detected on I2C 0x28");
  }
  bno.setExtCrystalUse(true);
  Serial.println("[BOOT] Bean Electronics Lab Teensy 4.1 Ready");
}

void loop() {
  static uint32_t lastMicros = micros();
  uint32_t now = micros();
  float dt = (now - lastMicros) * 1e-6f;
  if (dt < 0.010f) return; // 100 Hz Control Loop
  lastMicros = now;

  // 1. Read BNO055 Absolute Orientation Yaw
  sensors_event_t orientation;
  bno.getEvent(&orientation);
  odomTheta = radians(orientation.orientation.x);

  // 2. Read 1320 CPR Quadrature Encoders & Update Odometry
  long ticks[4] = { encFL.read(), encFR.read(), encRL.read(), encRR.read() };
  float rpm[4];
  for (int i = 0; i < 4; i++) {
    long dTicks = ticks[i] - prevTicks[i];
    prevTicks[i] = ticks[i];
    rpm[i] = ((float)dTicks / ENCODER_CPR) / dt * 60.0f;
  }

  // 3. Inverse Kinematics -> Wheel Target RPM -> PID -> BTS7960 PWM
  float targetRpm[4];
  computeMecanumIK(targetVx, targetVy, targetOmega, targetRpm);

  setBts7960Pwm(FL_RPWM, FL_LPWM, (int)computePid(targetRpm[0], rpm[0], pidFL, dt));
  setBts7960Pwm(FR_RPWM, FR_LPWM, (int)computePid(targetRpm[1], rpm[1], pidFR, dt));
  setBts7960Pwm(RL_RPWM, RL_LPWM, (int)computePid(targetRpm[2], rpm[2], pidRL, dt));
  setBts7960Pwm(RR_RPWM, RR_LPWM, (int)computePid(targetRpm[3], rpm[3], pidRR, dt));
}
`;
