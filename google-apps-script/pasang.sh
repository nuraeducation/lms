#!/usr/bin/env bash
# Pengaturan awal pembaruan otomatis Nura LMS (sekali saja), bisa dari HP lewat Google Cloud Shell.
# Panduan: README.md → "Pembaruan otomatis". Isi langkahnya ada di tools/siapkan-otomatis.mjs.
cd "$(dirname "$0")" || exit 1
node_cukup() { command -v node >/dev/null 2>&1 && node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)'; }
if ! node_cukup; then
  # Cloud Shell menyediakan nvm; pakai Node.js yang lebih baru hanya untuk perintah ini.
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  for f in "$NVM_DIR/nvm.sh" /usr/local/nvm/nvm.sh; do
    # shellcheck disable=SC1090
    [ -s "$f" ] && . "$f" && break
  done
  command -v nvm >/dev/null 2>&1 && nvm install 22 >/dev/null
fi
if ! node_cukup; then
  echo "Node.js 20 atau lebih baru tidak ditemukan. Jalankan perintah ini di Google Cloud Shell: https://shell.cloud.google.com"
  exit 1
fi
exec node tools/siapkan-otomatis.mjs
