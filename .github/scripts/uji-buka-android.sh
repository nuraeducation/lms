#!/usr/bin/env bash
# Uji buka aplikasi Android Nura LMS di emulator: pasang APK, buka, tunggu 30 detik,
# lalu pastikan aplikasi masih berjalan di depan. Bila tertutup sendiri, pesan kerusakannya
# (logcat) ditampilkan sebagai anotasi di halaman alur kerja GitHub.
# Pemakaian: uji-buka-android.sh <file.apk> <api-level>
set -u
APK="$1"
API="${2:-?}"
PAKET=id.nuraeducation.lms
mkdir -p uji-android

# Anotasi GitHub: baris baru ditulis %0A agar pesan tampil utuh.
anotasi() {
  local s="$3"
  s="${s//'%'/'%25'}"
  s="${s//$'\r'/}"
  s="${s//$'\n'/%0A}"
  echo "::$1 title=$2::$s"
}

if ! hasil=$(adb install -r "$APK" 2>&1); then
  anotasi error "Gagal memasang APK (API $API)" "$hasil"
  exit 1
fi
adb logcat -c
adb shell am start -W -n "$PAKET/.MainActivity" | tee uji-android/am-start.txt
sleep 30

pid=$(adb shell pidof "$PAKET" | tr -d '\r')
adb exec-out screencap -p > "uji-android/layar-api$API.png" || true
adb logcat -d -b crash > uji-android/crash.txt 2>/dev/null || true
adb logcat -d -v brief > uji-android/logcat.txt
depan=$(adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" | head -n 2 | tr -d '\r')

if [ -z "$pid" ] || [ -s uji-android/crash.txt ] || ! grep -q "$PAKET" <<< "$depan"; then
  isi="PID: ${pid:-tidak ada}
Aktivitas di depan: $depan
--- crash ---
$(head -c 6000 uji-android/crash.txt)
--- logcat ---
$(grep -E 'AndroidRuntime|FATAL|chromium|cr_|WebView|nura|ActivityManager: (Process|Force)' uji-android/logcat.txt | tail -n 60 | cut -c1-300)"
  anotasi error "Aplikasi tertutup sendiri (API $API)" "$isi"
  exit 1
fi
anotasi notice "Aplikasi berjalan normal (API $API)" "PID $pid
$depan"
