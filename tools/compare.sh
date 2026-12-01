#!/bin/sh
# Side-by-side sheets: render | layout reference | photo reference, per camera.
#   tools/compare.sh <shots dir> <out dir>
set -e
SHOTS="$1"; OUT="$2"; mkdir -p "$OUT"
pair() { # cam layout look
  ffmpeg -loglevel error -y -i "$SHOTS/$1.png" -i "refs/layout/$2" -i "refs/look/$3" -filter_complex \
    "[0:v]scale=-2:720[a];[1:v]scale=-2:720,crop='min(iw,1280)':720[b];[2:v]scale=-2:720,crop='min(iw,1100)':720[c];[a]pad=iw+8:ih:0:0:white[a2];[b]pad=iw+8:ih:0:0:white[b2];[a2][b2][c]hstack=inputs=3[out]" \
    -map "[out]" -frames:v 1 "$OUT/$1.png"
}
pair hero classic-loading.png hero-day-pool-ladders.jpg
pair corridor classic-spawn-b.jpg corridor-lockers-daylight.jpg
pair waterline classic-wading-pool.jpg water-tiled-pool-clarity.jpg
pair submerged classic-main-pool.jpg caustics-turquoise.jpg
pair rooftop classic-roof.jpg skyline-day-haze.jpg
