#!/bin/zsh
# Ambil semua screenshot review (headless). Server harus jalan di :8851 dari folder games/.
cd "$(dirname "$0")/.."
U=http://localhost:8851/tenis-gerak
S() { node tools/shot.mjs "$@"; }
for spec in "idle:0:front" "idle:0:side" "idle:0:back" "forehand:190:front" "forehand:190:side" "forehand:120:threeq" "backhand:190:front" "backhand:190:back" "backhand:120:threeq" "serve:640:front" "serve:640:side" "serve:350:threeq" "win:500:front" "lose:600:front"; do
  IFS=: read c m v <<< "$spec"; S "$U/preview/character.html?clip=$c&ms=$m&cam=$v" shots/review/char-$c-$m-$v.png 900 700 700 | grep -v "^fps" ; done
S "$U/preview/character.html?clip=forehand&ms=190&cam=broadcast" shots/review/char-broadcast.png 1280 720 700
