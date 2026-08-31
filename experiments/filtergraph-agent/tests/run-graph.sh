#!/usr/bin/env bash
#
# Runs a filtergraph against synthetic media in the exact FFmpeg the product
# ships, and reports what came out. No proprietary input, no local FFmpeg
# install: everything happens inside linuxserver/ffmpeg:8.1.2, the base image
# from the repository Dockerfile.
#
#   tests/run-graph.sh fixtures/baseline.filtergraph [label]
#
# Exit code is FFmpeg's. stderr, duration, dimensions, fps, pixel format and
# stream layout are written to .work/<label>/.

set -euo pipefail

readonly IMAGE="linuxserver/ffmpeg:8.1.2"
readonly ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly WORK="$ROOT/.work"
readonly MEDIA="$WORK/media"

graph_file="${1:?usage: run-graph.sh <graph-file> [label]}"
label="${2:-$(basename "$graph_file" | sed 's/\.[^.]*$//')}"
out="$WORK/$label"

ff() { docker run --rm -v "$WORK:/w" --entrypoint "$1" "$IMAGE" "${@:2}"; }

# Seven inputs, six seconds each so a 0..5 trim has something to cut. Distinct
# patterns and tones make it possible to tell afterwards which clip landed where.
make_media() {
  [ -f "$MEDIA/clip7.mp4" ] && return 0
  mkdir -p "$MEDIA"
  echo "==> Generating seven synthetic inputs"
  for i in 1 2 3 4 5 6 7; do
    ff ffmpeg -hide_banner -loglevel error \
      -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=6,drawtext=text='CLIP $i':fontsize=180:fontcolor=white:x=(w-tw)/2:y=(h-th)/2" \
      -f lavfi -i "sine=frequency=$((220 * i)):duration=6:sample_rate=48000" \
      -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -shortest \
      -y "/w/media/clip$i.mp4"
  done
}

mkdir -p "$WORK" "$out"
make_media

cp "$graph_file" "$WORK/graph.txt"

echo "==> FFmpeg"
ff ffmpeg -hide_banner -version | head -1

echo "==> Running $label"
set +e
docker run --rm -v "$WORK:/w" --entrypoint ffmpeg "$IMAGE" \
  -hide_banner \
  -i /w/media/clip1.mp4 -i /w/media/clip2.mp4 -i /w/media/clip3.mp4 \
  -i /w/media/clip4.mp4 -i /w/media/clip5.mp4 -i /w/media/clip6.mp4 \
  -i /w/media/clip7.mp4 \
  -filter_complex_script /w/graph.txt \
  -aspect 16/9 -movflags +faststart \
  -map '[v_concat]' -map '[a_concat]' \
  -r 30 -ss 00:00:00 -to 00:00:30 \
  -y "/w/$label/out.mp4" 2>"$out/stderr.txt"
code=$?
set -e

echo "  exit code: $code"
if [ "$code" -ne 0 ]; then
  echo "==> stderr (last lines)"
  tail -15 "$out/stderr.txt" | sed 's/^/  /'
  exit "$code"
fi

echo "==> ffprobe"
ff ffprobe -v error -show_format -show_streams -of json "/w/$label/out.mp4" > "$out/probe.json"
python3 "$ROOT/tests/summarise.py" "$out/probe.json"
