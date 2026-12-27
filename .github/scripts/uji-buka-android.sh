#!/usr/bin/env bash
# Uji buka aplikasi Android Nura LMS di emulator. Bila aplikasi tertutup sendiri, pesan kerusakannya
# (logcat) ditampilkan sebagai anotasi di halaman alur kerja GitHub.
#   1. pasang APK, buka, tunggu 30 detik: aplikasi harus masih berjalan di depan;
#   2. tutup paksa lalu buka lagi (seperti pengguna membuka ulang);
#   3. halaman login LMS harus terlihat (situs yang sedang berjalan, di WebView bawaan emulator yang bisa sangat lama).
#      Hanya dilaporkan: jaringan emulator yang lambat tidak menggagalkan uji;
#   4. matikan Android System WebView: aplikasi harus menampilkan petunjuk, bukan tertutup.
# Hanya kerusakan milik LMS yang dihitung: aplikasi bawaan emulator (mis. Messages di Android 8) kadang tertutup sendiri.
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

# Sambungan adb ke emulator dapat putus sesaat (terutama Android 15). Tanpa diulang, keadaan aplikasi tidak terbaca dan
# aplikasi yang sehat dilaporkan "tertutup sendiri".
adb() {
  local i galat kode=0
  for i in 1 2 3 4 5 6; do
    { galat=$(command adb "$@" 2>&1 >&3 3>&-); kode=$?; } 3>&1
    grep -qE "^(adb|error): (device offline|no devices|closed|protocol fault|device .* not found)|cannot connect to daemon" <<< "$galat" || break
    echo "[adb] sambungan ke emulator putus ($(tail -n 1 <<< "$galat")); perintah diulang" >&2
    timeout 60 adb wait-for-device
    sleep 1
  done
  [ -z "$galat" ] || printf '%s\n' "$galat" >&2
  return "$kode"
}

buka() { # $1 = nama langkah, $2 = detik menunggu
  adb logcat -c
  adb shell am force-stop "$PAKET"
  adb shell am start -W -n "$PAKET/.MainActivity" > "uji-android/am-start-$1.txt" 2>&1
  sleep "$2"
}

rusak() { # $1 = catatan kerusakan; benar bila memuat kerusakan LMS (Java atau native)
  grep -qE "(Process: |>>> )${PAKET//./\\.}([^A-Za-z0-9_.]|$)" "$1"
}

periksa() { # $1 = nama langkah; gagal bila aplikasi tidak berjalan di depan
  local pid depan isi judul="Aplikasi tertutup sendiri"
  pid=$(adb shell pidof "$PAKET" | tr -d '\r')
  adb exec-out screencap -p > "uji-android/layar-api$API-$1.png" || true
  adb logcat -d -b crash > "uji-android/crash-$1.txt" 2>/dev/null || true
  adb logcat -d -v brief > "uji-android/logcat-$1.txt"
  for _ in 1 2 3; do
    depan=$(adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" | head -n 2 | tr -d '\r')
    [ -n "$depan" ] && break
    sleep 3
  done
  if [ -z "$pid" ] || rusak "uji-android/crash-$1.txt" || ! grep -q "$PAKET" <<< "$depan"; then
    if [ -n "$pid" ] && [ -z "$depan" ] && ! rusak "uji-android/crash-$1.txt"; then judul="Keadaan aplikasi tidak terbaca"; fi
    isi="Versi terpasang: $(adb shell dumpsys package "$PAKET" | grep -m1 -o 'versionName=[^ ]*' | tr -d '\r')
PID: ${pid:-tidak ada}
Aktivitas di depan: $depan
--- crash (penyebab & baris kode aplikasi) ---
$(sed -E 's/^.*AndroidRuntime: //' "uji-android/crash-$1.txt" | grep -E 'FATAL|Process:|Exception|Error|Caused by|nuraeducation' | grep -vE '^\s+at (android|com\.android|java|dalvik)\.' | head -n 40 | cut -c1-400)
--- logcat NuraLMS / WebView ---
$(grep -E 'NuraLMS|WebViewFactory|MissingWebView|ActivityManager: (Process|Force)' "uji-android/logcat-$1.txt" | tail -n 25 | cut -c1-300)"
    anotasi error "$judul: $1 (API $API)" "$isi"
    return 1
  fi
}

baca_layar() {
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb shell cat /sdcard/ui.xml 2>/dev/null | tr -d '\r'
}

teks_layar() { # Kotak "Messages has stopped" dari aplikasi lain menutupi LMS: ditutup dulu.
  local ui
  ui=$(baca_layar)
  if grep -qE 'text="[^"]*(has stopped|keeps stopping|isn.t responding|terhenti)' <<< "$ui"; then
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null 2>&1 || true
    sleep 2
    ui=$(baca_layar)
  fi
  printf '%s' "$ui"
}

webview() { # nama paket (nama) atau versi (versi) WebView yang dipakai
  adb shell dumpsys webviewupdate | tr -d '\r' | sed -nE "s/.*Current WebView package \\(name, version\\): \\(([^,]+), ([^)]+)\\).*/$1/p" | head -n 1
}

halaman_login() {
  local i ui wv galat js
  wv="$(webview '\1 \2')"
  for i in $(seq 1 15); do
    ui=$(teks_layar)
    # Tulisan di dalam WebView muncul sebagai text atau content-desc, tergantung versi Android.
    if grep -qE '(text|content-desc)="(Username|Kata sandi|Masuk)' <<< "$ui"; then
      adb exec-out screencap -p > "uji-android/layar-api$API-login.png" || true
      galat=""
      break
    fi
    galat=ya
    sleep 4
  done
  adb logcat -d -v brief > uji-android/logcat-login.txt
  # Galat JavaScript halaman (WebView lama yang tidak mengenal kode LMS akan terlihat di sini).
  js=$(grep -E 'INFO:CONSOLE|:CONSOLE\(' uji-android/logcat-login.txt | grep -E 'Uncaught|SyntaxError|TypeError|ReferenceError' | sed -E 's/^.*CONSOLE[^"]*//' | sort -u | head -n 8 | cut -c1-300)
  if [ -n "$galat" ]; then
    anotasi warning "Halaman login LMS belum terlihat (API $API)" "WebView $wv
--- teks di layar ---
$(grep -oE '(text|content-desc)="[^"]+"' <<< "$ui" | head -n 20 | cut -c1-200)
--- galat JavaScript ---
${js:-tidak ada}"
  elif [ -n "$js" ]; then
    anotasi warning "Halaman login LMS terlihat, tetapi ada galat JavaScript (API $API)" "WebView $wv
$js"
  else
    anotasi notice "Halaman login LMS terlihat (API $API)" "WebView $wv, tanpa galat JavaScript."
  fi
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
halaman_login

# Android System WebView dimatikan (keadaan yang membuat aplikasi WebView tertutup di sebagian HP).
WV=$(webview '\1')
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
