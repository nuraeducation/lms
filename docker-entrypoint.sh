#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "▶ Menjalankan migrasi database (prisma migrate deploy)…"
  prisma migrate deploy
fi

if [ "${RUN_SEED:-true}" = "true" ]; then
  echo "▶ Menyiapkan data awal (akun admin${SEED_DEMO:+, SEED_DEMO=$SEED_DEMO})…"
  prisma db seed
fi

echo "▶ Menjalankan ${APP_NAME:-Nura Education} LMS di port ${PORT:-3000}"
exec "$@"
