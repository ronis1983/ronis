#!/bin/bash
# Turns a character clip shot on a flat background into the transparent hero video used by the site:
# a VP9 WebM with alpha (Chrome, Edge, Firefox) plus a WebP still used as poster / fallback (Safari, iOS).
#
# usage: tools/make-hero-video.sh <clip.mp4> <out-dir> <black|green> [crf] [fps]
#
#   black  clip on pure black (the current clip, 1024x1536): the black is keyed out, small dark holes inside
#          the figure are closed and the edge is shrunk 4px so no dark rim is left. Plays as a plain loop.
#   green  the earlier clip on dark green (0,63,0) at 768x1168: strict key everywhere (dark clothes stay
#          opaque), looser key in a ring around the globe (drops the green glow), first 4 frames dropped,
#          played forward then backward (ping-pong) so the loop has no jump.
set -euo pipefail
IN=${1:?input mp4}; OUT=${2:?output dir}; MODE=${3:?black or green}; CRF=${4:-34}; FPS=${5:-}
mkdir -p "$OUT"
RATE=""; [ -n "$FPS" ] && RATE="fps=$FPS,"

case "$MODE" in
black)
  ffmpeg -v error -y -i "$IN" -an -filter_complex \
"[0:v:0]${RATE}format=rgb24,split=2[c][k];\
[k]colorkey=0x000000:0.07:0.06,format=rgba,alphaextract,format=gray,dilation,dilation,erosion,erosion,erosion,erosion,gblur=sigma=0.7[a];\
[c]hqdn3d=1.5:1.2:4:4[cd];[cd][a]alphamerge,format=yuva420p[out]" \
    -map "[out]" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf "$CRF" -auto-alt-ref 0 -row-mt 1 -deadline good -cpu-used 2 \
    "$OUT/hero-character.webm"
  ;;
green)
  ffmpeg -v error -y -i "$IN" \
    -f lavfi -i "color=c=black:s=768x1168:r=24:d=6.05,format=gray,geq=lum='255*lt(hypot(X-212\,Y-138)\,160)*gt(hypot(X-212\,Y-138)\,108)',gblur=sigma=4" -an -filter_complex \
"[0:v:0]format=rgb24,split=3[c][k1][k2];\
[k1]colorkey=0x003f00:0.10:0.04,format=rgba,alphaextract,format=gray[a10];\
[k2]colorkey=0x003f00:0.18:0.08,format=rgba,alphaextract,format=gray[a18];\
[a10][a18][1:v]maskedmerge,erosion,gblur=sigma=0.6[a];\
[c]hqdn3d=2:1.5:5:5[cd];[cd][a]alphamerge,format=yuva420p,trim=start_frame=4:end_frame=145,setpts=PTS-STARTPTS,split[f][r0];\
[r0]reverse,trim=start_frame=1:end_frame=140,setpts=PTS-STARTPTS[r];\
[f][r]concat=n=2:v=1:a=0[out]" \
    -map "[out]" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf "$CRF" -auto-alt-ref 0 -row-mt 1 -deadline good -cpu-used 2 \
    "$OUT/hero-character.webm"
  ;;
*) echo "mode must be black or green" >&2; exit 1 ;;
esac

ffmpeg -v error -y -c:v libvpx-vp9 -i "$OUT/hero-character.webm" -frames:v 1 -vf format=rgba "$OUT/hero-character-poster.png"
convert "$OUT/hero-character-poster.png" -quality 92 "$OUT/hero-character-poster.webp"
rm -f "$OUT/hero-character-poster.png"
ls -la "$OUT"
