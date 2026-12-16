#!/usr/bin/env bash
# Uji buka aplikasi Android Nura LMS di emulator. Bila aplikasi tertutup sendiri, pesan kerusakannya
# (logcat) ditampilkan sebagai anotasi di halaman alur kerja GitHub.
#   1. pasang APK, buka, tunggu 30 detik: aplikasi harus masih berjalan di depan;
#   2. tutup paksa lalu buka lagi (seperti pengguna membuka ulang);
#   3. matikan Android System WebView: aplikasi harus menampilkan petunjuk, bukan tertutup.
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

buka() { # $1 = nama langkah, $2 = detik menunggu
  adb logcat -c
  adb shell am force-stop "$PAKET"
  adb shell am start -W -n "$PAKET/.MainActivity" > "uji-android/am-start-$1.txt" 2>&1
  sleep "$2"
}

periksa() { # $1 = nama langkah; gagal bila aplikasi tidak berjalan di depan
  local pid depan isi
  pid=$(adb shell pidof "$PAKET" | tr -d '\r')
  adb exec-out screencap -p > "uji-android/layar-api$API-$1.png" || true
  adb logcat -d -b crash > "uji-android/crash-$1.txt" 2>/dev/null || true
  adb logcat -d -v brief > "uji-android/logcat-$1.txt"
  depan=$(adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" | head -n 2 | tr -d '\r')
  if [ -z "$pid" ] || [ -s "uji-android/crash-$1.txt" ] || ! grep -q "$PAKET" <<< "$depan"; then
    isi="Versi terpasang: $(adb shell dumpsys package "$PAKET" | grep -m1 -o 'versionName=[^ ]*' | tr -d '\r')
PID: ${pid:-tidak ada}
Aktivitas di depan: $depan
--- crash (penyebab & baris kode aplikasi) ---
$(sed -E 's/^.*AndroidRuntime: //' "uji-android/crash-$1.txt" | grep -E 'FATAL|Process:|Exception|Error|Caused by|nuraeducation' | grep -vE '^\s+at (android|com\.android|java|dalvik)\.' | head -n 40 | cut -c1-400)
--- logcat NuraLMS / WebView ---
$(grep -E 'NuraLMS|WebViewFactory|MissingWebView|ActivityManager: (Process|Force)' "uji-android/logcat-$1.txt" | tail -n 25 | cut -c1-300)"
    anotasi error "Aplikasi tertutup sendiri: $1 (API $API)" "$isi"
    return 1
  fi
}

teks_layar() {
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb shell cat /sdcard/ui.xml 2>/dev/null | tr -d '\r'
}

if ! hasil=$(adb install -r "$APK" 2>&1); then
  anotasi error "Gagal memasang APK (API $API)" "$hasil"
  exit 1
fi
gagal=0

buka pertama 30
periksa pertama || gagal=1

buka ulang 20
periksa ulang || gagal=1

# Android System WebView dimatikan (keadaan yang membuat aplikasi WebView tertutup di sebagian HP).
WV=$(adb shell dumpsys webviewupdate | tr -d '\r' | sed -nE 's/.*Current WebView package \(name, version\): \(([^,]+),.*/\1/p' | head -n 1)
if [ -n "$WV" ] && adb shell pm disable-user --user 0 "$WV" > /dev/null 2>&1; then
  buka tanpa-webview 10
  if periksa tanpa-webview; then
    if teks_layar | grep -q "Tampilan LMS tidak dapat dibuka"; then
      anotasi notice "WebView dimatikan: petunjuk tampil (API $API)" "Paket WebView $WV dimatikan; aplikasi tetap terbuka dan menampilkan petunjuk."
    else
      anotasi notice "WebView dimatikan: aplikasi tetap terbuka (API $API)" "Paket WebView $WV dimatikan; Android memakai WebView cadangan atau aplikasi tetap berjalan."
    fi
  else
    gagal=1
  fi
  adb shell pm enable --user 0 "$WV" > /dev/null 2>&1 || true
else
  anotasi notice "Uji tanpa WebView dilewati (API $API)" "Paket WebView tidak dapat dimatikan di emulator ini (${WV:-tidak terbaca})."
fi

[ "$gagal" = 0 ] && anotasi notice "Aplikasi berjalan normal (API $API)" "Dibuka, dibuka ulang, dan diuji tanpa WebView."
exit "$gagal"
