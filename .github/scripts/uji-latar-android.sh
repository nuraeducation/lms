#!/usr/bin/env bash
# Uji notifikasi saat aplikasi Nura LMS DITUTUP, di emulator, memakai build "uji" (pintu uji .UjiDebug).
# Rilis Android hanya dibuat bila notifikasi uji muncul di setiap skenario:
#   1. tidur     : aplikasi ditutup, layar mati, HP dipaksa tidur (Doze), Pemantau pesan mati;
#   2. ditutup   : aplikasi ditutup (tombol Beranda), Pemantau pesan menyala: layanan latar depan harus berjalan;
#   3. dihentikan: proses aplikasi dimatikan seperti saat memori HP penuh, Pemantau pesan mati: alarm harus
#                  menghidupkan aplikasi lagi.
# Setiap skenario memasang sesi tiruan lalu menekan "Uji saat aplikasi ditutup" (alarm ±1 menit kemudian). Server
# yang dihubungi adalah alamat Apps Script tiruan yang tidak ada: jawaban apa pun dari Google (mis. HTTP 404)
# membuktikan aplikasi yang ditutup mendapat internet. Server LMS sungguhan tidak pernah dihubungi.
# Setelah setiap skenario, "Laporan notifikasi" (menu Notifikasi → 📋 Laporan) dari HP uji harus tersusun tanpa
# alamat server; riwayatnya diperiksa (uji dijadwalkan, alarm uji berbunyi, notifikasi ada di bilah notifikasi).
# Pemakaian: uji-latar-android.sh <app-uji.apk> <api-level>
set -u
APK="$1"
API="${2:-0}"
PAKET=id.nuraeducation.lms
API_TIRUAN="https://script.google.com/macros/s/AKfycbUjiOtomatisNuraLMSTiruanTidakAda0000000000/exec"
BATAS=210 # detik menunggu notifikasi uji (dijadwalkan 60 detik setelah aplikasi ditutup)
mkdir -p uji-latar

# Anotasi GitHub: baris baru ditulis %0A agar pesan tampil utuh.
anotasi() {
  local s="$3"
  s="${s//'%'/'%25'}"
  s="${s//$'\r'/}"
  s="${s//$'\n'/%0A}"
  echo "::$1 title=$2::$s"
}

# Sambungan adb ke emulator dapat putus sesaat (terutama Android 15). Tanpa diulang, perintahnya hilang diam-diam.
adb_aman() {
  local i keluaran kode=0
  for i in 1 2 3 4 5 6; do
    keluaran=$(adb "$@" 2>&1)
    kode=$?
    keluaran=$(grep -v '^\* daemon ' <<< "${keluaran//$'\r'/}")
    grep -qE "^(adb|error): (device offline|no devices|closed|protocol fault|device .* not found)|cannot connect to daemon" <<< "$keluaran" || break
    echo "[adb] sambungan ke emulator putus ($(tail -n 1 <<< "$keluaran")); perintah diulang" >&2
    timeout 60 adb wait-for-device
    sleep 1
  done
  [ -z "$keluaran" ] || printf '%s\n' "$keluaran"
  return $kode
}
hp() { adb_aman shell "$@"; }

layar_nyala() {
  hp input keyevent KEYCODE_WAKEUP > /dev/null
  sleep 1
  hp wm dismiss-keyguard > /dev/null
  hp input keyevent 82 > /dev/null # kunci layar tanpa sandi (Android lama)
  sleep 1
}

LOGCAT_PID=""
rekam_mulai() { # $1 = nama skenario
  local f="uji-latar/logcat-api$API-$1.txt"
  : > "$f"
  hp logcat -c > /dev/null
  (
    anak=""
    trap 'kill "$anak" 2> /dev/null; exit 0' TERM
    while :; do
      adb logcat -v threadtime >> "$f" 2>&1 &
      anak=$!
      wait "$anak"
      echo "[adb] rekaman logcat putus; disambung lagi" # logcat mengulang isi memorinya: tidak ada baris yang hilang
      timeout 60 adb wait-for-device
      sleep 1
    done
  ) &
  LOGCAT_PID=$!
}
rekam_selesai() {
  [ -n "$LOGCAT_PID" ] && kill "$LOGCAT_PID" 2> /dev/null
  wait "$LOGCAT_PID" 2> /dev/null
  LOGCAT_PID=""
}

# Data, alarm & izin kembali seperti baru dipasang, lalu sesi tiruan + uji lewat .UjiDebug (aplikasi di depan,
# seperti pengguna menekan tombol Uji), lalu aplikasi ditutup dengan tombol Beranda.
mulai_uji() { # $1 = nama skenario, $2 = Pemantau pesan (true/false)
  hp am force-stop "$PAKET" > /dev/null
  hp pm clear "$PAKET" > /dev/null
  [ "$API" -ge 33 ] && hp pm grant "$PAKET" android.permission.POST_NOTIFICATIONS > /dev/null
  layar_nyala
  rekam_mulai "$1"
  hp am start -n "$PAKET/.UjiDebug" --es api "$API_TIRUAN" --ez pantau "$2" > "uji-latar/am-start-$1.txt"
  MULAI=$SECONDS
  local siap=""
  for _ in $(seq 1 20); do
    siap=$(grep -m1 "uji-debug:" "uji-latar/logcat-api$API-$1.txt")
    [ -n "$siap" ] && break
    sleep 1
  done
  hp input keyevent KEYCODE_HOME > /dev/null
  if ! grep -q "uji dijadwalkan" <<< "$siap"; then
    anotasi error "Uji tidak dapat dimulai: $1 (API $API)" "${siap:-Baris uji-debug tidak ada di logcat.}
$(cat "uji-latar/am-start-$1.txt")
$(grep -E 'NuraLMS|AndroidRuntime' "uji-latar/logcat-api$API-$1.txt" | tail -n 20 | cut -c1-300)"
    return 1
  fi
  echo "[$1] $siap"
}

alarm_kami() { hp dumpsys alarm | grep -E "id\.nuraeducation\.lms\.(PERIKSA|UJI_LATAR)" | sed -E 's/^ +//' | sort | uniq -c | head -n 6; }

layanan_depan() { # isForeground=true bila Pemantau pesan berjalan sebagai layanan latar depan
  hp dumpsys activity services "$PAKET" | grep -A 12 "PemantauPesan" | grep -m1 -o "isForeground=[a-z]*"
}

# Tunggu baris "uji-latar:" dari LayananNotifikasi, lalu pastikan notifikasinya benar-benar ada di bilah notifikasi.
tunggu_uji() { # $1 = nama skenario, $2 = keterangan keadaan
  local f="uji-latar/logcat-api$API-$1.txt" baris="" detik sebab tampil
  while [ $((SECONDS - MULAI)) -lt "$BATAS" ]; do
    baris=$(grep -m1 "uji-latar:" "$f")
    [ -n "$baris" ] && break
    sleep 3
  done
  detik=$((SECONDS - MULAI))
  if [ -z "$baris" ]; then
    anotasi error "Notifikasi uji TIDAK muncul: $1 (API $API)" "$2
Ditunggu $BATAS detik setelah aplikasi ditutup.
Proses aplikasi: $(hp pidof "$PAKET" || true)
Alarm aplikasi:
$(alarm_kami)
Doze: $(hp dumpsys deviceidle get deep)
--- logcat NuraLMS ---
$(grep -E 'NuraLMS|AndroidRuntime|nuraeducation' "$f" | tail -n 25 | cut -c1-300)"
    return 1
  fi
  sebab=$(sed -E 's/.*uji-latar: [^(]*\((.*)\)\s*$/\1/' <<< "$baris")
  sleep 2
  tampil=$(hp dumpsys notification --noredact | grep -c "pkg=$PAKET.*channel=pesan_berbunyi")
  if ! grep -q "notifikasi tampil" <<< "$baris" || [ "$tampil" = 0 ]; then
    hp screencap -p "/sdcard/uji-$1.png" > /dev/null && adb_aman pull "/sdcard/uji-$1.png" "uji-latar/layar-api$API-$1.png" > /dev/null
    anotasi error "Notifikasi uji tidak tampil di bilah notifikasi: $1 (API $API)" "$baris
Catatan notifikasi aplikasi di sistem: $tampil"
    return 1
  fi
  if grep -q "Tidak ada internet" <<< "$sebab"; then
    anotasi warning "Notifikasi uji muncul, tetapi tanpa internet: $1 (API $API)" "$2
Muncul ±$detik detik setelah aplikasi ditutup (dijadwalkan 60 detik). Pemeriksaan ke server: $sebab"
  else
    anotasi notice "Notifikasi uji muncul: $1 (API $API)" "$2
Muncul ±$detik detik setelah aplikasi ditutup (dijadwalkan 60 detik).
Pemeriksaan ke server tiruan: $sebab (server Google terjangkau; alamat tiruan memang tidak ada)."
  fi
}

# "Laporan notifikasi" dari HP uji (lewat .UjiDebug --ez laporan true, ditulis ke logcat), disimpan ke berkas.
laporan() { # $1 = nama skenario
  local log="uji-latar/logcat-api$API-$1.txt" f="uji-latar/laporan-api$API-$1.txt" kurang="" k
  hp am start -n "$PAKET/.UjiDebug" --ez laporan true > /dev/null
  for _ in $(seq 1 30); do
    grep -q "NuraLMS-laporan: --- akhir laporan ---" "$log" && break
    sleep 1
  done
  sed -n 's/.* NuraLMS-laporan: //p' "$log" > "$f"
  if ! grep -q "^--- akhir laporan ---" "$f"; then
    anotasi error "Laporan notifikasi tidak tersusun: $1 (API $API)" "$(grep -E 'AndroidRuntime|NuraLMS' "$log" | tail -n 15 | cut -c1-300)"
    return 1
  fi
  if grep -qiE "script\.google|AKfycb|0123456789abcdef" "$f"; then # alamat server tiruan / token tiruan .UjiDebug
    anotasi error "Laporan notifikasi memuat alamat server atau token: $1 (API $API)" "$(grep -inE 'script\.google|AKfycb|0123456789abcdef' "$f" | head -n 5)"
    return 1
  fi
  for k in "uji dijadwalkan" "alarm uji berbunyi" "notifikasi \"uji berjalan\" ada di bilah notifikasi" "notifikasi hasil uji ada di bilah notifikasi"; do
    grep -qF "$k" "$f" || kurang="$kurang
- $k"
  done
  if [ -n "$kurang" ]; then
    anotasi warning "Riwayat laporan notifikasi kurang lengkap: $1 (API $API)" "Tidak ada:$kurang
$(sed -n '/^Riwayat/,$p' "$f" | tail -n 15)"
  elif [ "$1" = dihentikan ]; then
    anotasi notice "Contoh laporan notifikasi: $1 (API $API)" "$(sed -n '/^Proses aplikasi berhenti/,$p' "$f" | grep -v '^--- akhir' | tail -n 22)"
  fi
  echo "[$1] laporan: $(wc -l < "$f") baris"
}

if ! hasil=$(adb_aman install -r "$APK"); then
  anotasi error "Gagal memasang APK uji (API $API)" "$hasil"
  exit 1
fi
gagal=0

# 1. Tidur (Doze) lebih dulu: Android 11 ke bawah hanya membunyikan satu alarm "allow while idle" per 9 menit saat
#    HP tidur, dihitung juga dari alarm skenario sebelumnya.
if mulai_uji tidur false; then
  sleep 3
  hp dumpsys battery unplug > /dev/null
  hp dumpsys deviceidle enable > /dev/null
  hp input keyevent KEYCODE_SLEEP > /dev/null
  sleep 2
  doze=$(hp dumpsys deviceidle force-idle)
  echo "[tidur] $doze / $(hp dumpsys deviceidle get deep)"
  tunggu_uji tidur "Layar mati, HP tidur (Doze: $(hp dumpsys deviceidle get deep)), Pemantau pesan mati, aplikasi tidak dibebaskan dari penghemat baterai." || gagal=1
  hp dumpsys deviceidle unforce > /dev/null
  hp dumpsys battery reset > /dev/null
  layar_nyala
  laporan tidur || gagal=1
else
  gagal=1
fi
rekam_selesai

# 2. Ditutup dengan Pemantau pesan menyala.
if mulai_uji ditutup true; then
  sleep 8
  depan=$(layanan_depan)
  if [ "$depan" != "isForeground=true" ]; then
    anotasi error "Pemantau pesan tidak berjalan (API $API)" "Layanan latar depan PemantauPesan: ${depan:-tidak ada}
$(grep -E 'NuraLMS|AndroidRuntime|ForegroundService' "uji-latar/logcat-api$API-ditutup.txt" | tail -n 20 | cut -c1-300)"
    gagal=1
  fi
  tunggu_uji ditutup "Aplikasi ditutup dengan tombol Beranda, Pemantau pesan: ${depan:-tidak berjalan}." || gagal=1
  depan=$(layanan_depan)
  [ "$depan" = "isForeground=true" ] || { anotasi error "Pemantau pesan berhenti (API $API)" "Setelah uji: ${depan:-tidak ada}"; gagal=1; }
  echo "[ditutup] alarm: $(alarm_kami | tr '\n' ' ')"
  laporan ditutup || gagal=1
else
  gagal=1
fi
rekam_selesai

# 3. Proses dihentikan (seperti Android menutupnya saat memori penuh): alarm tetap ada dan menghidupkan aplikasi.
if mulai_uji dihentikan false; then
  sleep 8
  for _ in 1 2 3; do
    pid=$(hp pidof "$PAKET")
    [ -z "$pid" ] && break
    # shellcheck disable=SC2086 # pidof dapat mengembalikan beberapa PID
    hp su 0 kill -9 $pid > /dev/null
    sleep 2
    [ -n "$(hp pidof "$PAKET")" ] && hp am kill "$PAKET" > /dev/null
    sleep 1
  done
  pid=$(hp pidof "$PAKET")
  if [ -n "$pid" ]; then
    anotasi warning "Proses aplikasi tidak dapat dihentikan (API $API)" "PID $pid masih berjalan; skenario dilanjutkan."
    ket="Proses aplikasi seharusnya dihentikan, tetapi masih berjalan (PID $pid)."
  else
    ket="Proses aplikasi dihentikan (tidak ada lagi di memori), Pemantau pesan mati."
  fi
  tunggu_uji dihentikan "$ket" || gagal=1
  laporan dihentikan || gagal=1
else
  gagal=1
fi
rekam_selesai

[ "$gagal" = 0 ] && anotasi notice "Notifikasi saat aplikasi ditutup berfungsi (API $API)" "Skenario tidur (Doze), ditutup + Pemantau pesan, dan proses dihentikan: notifikasi uji muncul di bilah notifikasi."
exit "$gagal"
