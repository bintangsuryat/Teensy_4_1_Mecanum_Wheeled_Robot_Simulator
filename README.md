<p align="left">
  <img src="public/assets/aistudio/bean_ee501aef.png" alt="Bean Electronics Lab Logo" width="240" />
</p>

# Bean Electronics Lab — Simulator Robot Mecanum 4WD 3D

Simulator interaktif berbasis web untuk mempelajari **kinematika roda Mecanum 4WD**, kontrol **PID kecepatan motor**, **odometri & navigasi waypoint**, serta simulasi firmware **Teensy 4.1 + BNO055 + 4× BTS7960** di dalam arena 3D berukuran **2,5 m × 2,5 m**.

---

## Tampilan Simulator

![Tampilan Simulator Bean Electronics Lab](docs/simulator-preview.png)

**Elemen Utama Antarmuka:**
- **Bar Atas**: Logo *Bean Electronics Lab*, pemilih mode (*Ground Arena* vs *Floating Vector Lab*), serta tombol panel **PlatformIO**, **PID**, **Map**, dan **Serial**.
- **Pojok Kiri Atas**: Telemetri real-time posisi odometri (`X`, `Y`), orientasi IMU `Yaw (°)`, dan tegangan baterai (`12.4V`).
- **Pojok Kanan Atas**: **ViewCube 3D** (seperti Autodesk Inventor) untuk memutar sudut pandang kamera ke sisi `TOP`, `FRONT`, `RIGHT`, `LEFT`, `BACK`, atau reset ke tampilan Isometrik.
- **Area Tengah & Bawah**: Arena 2,5 m × 2,5 m dengan jejak lintasan robot, joystick virtual, pemilih sudut kamera (`Iso`, `Top`, `Side`, `PCB`, `Follow`), dan tombol vektor gaya.

---

## Demo Singkat Pergerakan & Vektor Mecanum

![Demo Animasi Simulator Bean Electronics Lab](docs/simulator-demo.gif)

Saat mode **Vectors** aktif, simulator menampilkan arah putaran tiap roda (`↻ / ↺`), gaya tangensial roda, vektor dorong roller `45°`, serta vektor resultan gerak bersih (*Net Vx, Vy*) beserta jejak lintasan hijau pada lantai arena.

---

## Tutorial Instalasi hingga Menjalankan Localhost

Ikuti langkah-langkah berikut untuk menjalankan simulator ini di komputer Anda sendiri.

### 1. Install Node.js & `npm`

Simulator ini dijalankan menggunakan **Node.js** (yang sudah otomatis menyertakan **`npm`** di dalamnya).

1. Buka situs resmi Node.js: **[https://nodejs.org](https://nodejs.org)**
2. Unduh versi **LTS (Long Term Support)** sesuai sistem operasi Anda (Windows, macOS, atau Linux).
3. Jalankan file installer hingga selesai (pada Windows, pastikan opsi *"Add to PATH"* tetap tercentang — ini aktif secara default).
4. Buka **Terminal** (atau **Command Prompt / PowerShell** di Windows), lalu cek apakah instalasi berhasil:

```bash
node -v
npm -v
```

Jika keduanya menampilkan nomor versi (misalnya `v20.x.x` dan `10.x.x`), berarti Node.js dan `npm` sudah siap digunakan.

---

### 2. Unduh & Masuk ke Folder Proyek

Jika Anda mengunduh proyek dalam bentuk **ZIP**, ekstrak terlebih dahulu lalu buka foldernya di terminal. Jika menggunakan **Git**, jalankan:

```bash
git clone <URL_REPOSITORY_ANDA>
cd <NAMA_FOLDER_PROYEK>
```

> **Tips untuk pengguna Windows:** Anda bisa membuka folder proyek di File Explorer, klik bilah alamat di atas, ketik `cmd`, lalu tekan **Enter** agar terminal langsung terbuka di dalam folder proyek.

---

### 3. Install Paket Dependensi (`npm install`)

Jalankan perintah berikut **satu kali saja** di dalam folder proyek untuk mengunduh semua pustaka pendukung (React, Vite, Three.js, Tailwind CSS, dan ikon):

```bash
npm install
```

Tunggu hingga proses instalasi selesai dan muncul folder `node_modules`.

---

### 4. Jalankan Simulator di Localhost (`npm run dev`)

Setelah dependensi terpasang, jalankan server pengembangan lokal:

```bash
npm run dev
```

Terminal akan menampilkan pesan bahwa aplikasi berjalan di alamat lokal:

```text
  Local:   http://localhost:3000/
```

Buka browser modern (**Google Chrome**, **Microsoft Edge**, atau **Firefox**), lalu kunjungi:

👉 **[http://localhost:3000](http://localhost:3000)**

> **Menghentikan Server:** Kembali ke terminal dan tekan **`Ctrl + C`**, lalu konfirmasi bila diminta.

---

### (Opsional) Build Produksi

Jika ingin memeriksa hasil kompilasi produksi statis ke folder `dist/`:

```bash
npm run build
npm run preview
```

---

## Panduan Cepat Menggunakan Simulator

### A. Menggerakkan Robot (Keyboard & Joystick)

Anda dapat mengendalikan robot menggunakan **Joystick Virtual** di bagian bawah layar atau langsung dengan keyboard:

| Tombol Keyboard | Fungsi Gerakan |
| --- | --- |
| **`W`** / **`↑`** | Maju searah heading depan robot |
| **`S`** / **`↓`** | Mundur |
| **`A`** / **`←`** | Geser menyamping ke kiri (*strafe left*) |
| **`D`** / **`→`** | Geser menyamping ke kanan (*strafe right*) |
| **`Q`** | Putar di tempat berlawanan arah jarum jam (*Yaw CCW*) |
| **`E`** | Putar di tempat searah jarum jam (*Yaw CW*) |
| **`Spasi`** | Rem darurat (*Emergency Stop*) |
| **`H`** | Sembunyikan / tampilkan dok kontrol bawah |

> **Kombinasi Diagonal:** Tekan dua tombol sekaligus (misalnya **`W` + `D`**) untuk menggerakkan robot secara diagonal.

---

### B. Mengatur Kamera & ViewCube 3D

- **Geser Bebas (Orbit)**: Klik-tahan dan seret area 3D untuk memutar kamera; scroll mouse untuk zoom; klik kanan-seret untuk menggeser (*pan*).
- **ViewCube (Kanan Atas)**:
  - Klik sisi kubus (`TOP`, `FRONT`, `RIGHT`, `BACK`, `LEFT`, `BOT`) atau bagian tepi/sudutnya untuk mengarahkan kamera tepat tegak lurus ke sisi tersebut.
  - Klik ikon **Rumah (Home)** untuk kembali ke sudut isometrik awal.
  - Klik tombol **`↺` / `↻`** di atas ViewCube untuk memutar sudut kamera per 45°.
- **Preset Kamera Bawah**: Pilih cepat antara **`Iso`**, **`Top`** (heading robot menghadap sumbu `+Y`), **`Side`**, **`PCB`** (zoom ke Teensy 4.1 & driver motor), atau **`Follow`** (kamera mengikuti robot).

---

### C. Fitur Pembelajaran & Eksperimen Hardware

1. **Ground Arena vs Floating Vector Lab**
   - **Ground Arena**: Simulasi robot di lantai ESD ukuran 2,5 m × 2,5 m lengkap dengan pembatas dinding dan jejak lintasan odometri.
   - **Floating Vector Lab**: Robot diangkat di meja uji melayang untuk fokus mengamati arah putaran 4 roda Mecanum dan resultan vektornya tanpa berpindah tempat.
2. **Inspeksi Komponen 3D (`Hardware`)**
   - Klik langsung papan **Teensy 4.1**, sensor **BNO055 IMU**, driver **BTS7960**, motor **JGB370 (1320 CPR)**, atau **Baterai 12V** pada robot 3D (atau tekan tombol **`Hardware`**) untuk melihat spesifikasi pin dan data teknisnya.
3. **PlatformIO IDE**
   - Ubah konstanta `#define` seperti `WHEEL_RADIUS_M`, `CHASSIS_LX_M`, `CHASSIS_LY_M`, `MAX_WHEEL_RPM`, `PID_KP`, `PID_KI`, dan `PID_KD`, lalu klik tombol upload untuk langsung menguji perubahan pada simulator.
4. **PID Tuning**
   - Geser nilai **`Kp`**, **`Ki`**, dan **`Kd`** sambil memantau grafik **Target RPM vs Actual RPM** tiap roda secara real-time, serta uji respons lonjakan menggunakan **Step Pulse**.
5. **Odometry Map (2,5 m × 2,5 m)**
   - Klik langsung pada peta odometri untuk menaruh titik *waypoint* (jangkauan aman dinding `±1,12 m`), lalu tekan **Start Mission** agar robot bernavigasi otomatis berurutan dari satu titik ke titik berikutnya.
6. **Serial Monitor**
   - Kirim perintah langsung ke controller virtual. Ketik **`HELP`** atau gunakan perintah berikut:
     - `MOVE <vx> <vy> <w>` — gerakkan robot dengan kecepatan tertentu (misal: `MOVE 0.4 0.2 0`)
     - `GOTO <x> <y> [deg]` — arahkan robot ke koordinat arena (misal: `GOTO 0.6 0.6 45`)
     - `PID <kp> <ki> <kd>` — ubah gain PID lewat serial
     - `MODE ground` atau `MODE bench` — ganti mode simulasi
     - `STATUS` / `RESET_ODOM` / `STOP` — cek telemetri, reset posisi, atau hentikan robot

---

## Pemecahan Masalah Umum (Troubleshooting)

- **Perintah `npm` tidak dikenali (`command not found` / `not recognized`)**: Tutup terminal, buka kembali terminal baru setelah menginstal Node.js; jika masih muncul di Windows, restart komputer agar variabel `PATH` terbarui.
- **Layar 3D tampak hitam atau error WebGL**: Pastikan akselerasi grafis (*Hardware Acceleration*) aktif di pengaturan browser Chrome/Edge dan tidak membuka terlalu banyak tab WebGL berat secara bersamaan.
- **Port 3000 sudah dipakai aplikasi lain**: Hentikan aplikasi lain yang memakai port `3000`, atau jalankan Vite di port lain dengan `npx vite --port=3001`.
