#!/bin/sh
# Combine the five camera stills in a folder into one sheet, two across.
#   tools/grid.sh <shots dir> <out.png>
set -e
D="$1"
ffmpeg -loglevel error -y -i "$D/hero.png" -i "$D/corridor.png" -i "$D/waterline.png" -i "$D/submerged.png" -i "$D/rooftop.png" -filter_complex \
  "[0:v]scale=960:540[a];[1:v]scale=960:540[b];[2:v]scale=960:540[c];[3:v]scale=960:540[d];[4:v]scale=960:540,pad=1920:540:480:0:black[e];[a][b]hstack[r1];[c][d]hstack[r2];[r1][r2][e]vstack=inputs=3[o]" \
  -map "[o]" -frames:v 1 "$2"
