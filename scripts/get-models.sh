#!/bin/sh
# Tải các mô hình AI (đính kèm ở GitHub Release) vào thư mục models/
set -e
cd "$(dirname "$0")/.."
mkdir -p models
BASE="https://github.com/Thainguyen-dr/mira-studio/releases/download/models-v1"
for f in face_landmarker.task selfie_multiclass_256x256.tflite magic_touch.tflite lama_fp32.onnx modnet.onnx; do
  [ -f "models/$f" ] || { echo "Tải $f…"; curl -fL --retry 3 -o "models/$f" "$BASE/$f"; }
done
for f in sam21_bplus_encoder.onnx sam21_bplus_decoder.onnx; do
  [ -f "models/$f" ] || { echo "Tải $f…"; curl -fL --retry 3 -o "models/$f" "https://github.com/Thainguyen-dr/mira-studio/releases/download/models-v2/$f"; }
done
for f in face_gender.onnx face_age.onnx; do
  [ -f "models/$f" ] || { echo "Tải $f…"; curl -fL --retry 3 -o "models/$f" "https://github.com/Thainguyen-dr/mira-studio/releases/download/models-v3/$f"; }
done
# AI tạo sinh (Stable Diffusion, Core ML) tự tải khi dùng lần đầu; biên dịch chương trình chạy nó:
[ "$(uname)" != Darwin ] || [ -x bin/mira-gen ] || { mkdir -p bin && swiftc -O -o bin/mira-gen native/mira-gen.swift; }
echo "Xong."
