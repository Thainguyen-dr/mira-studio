#!/bin/sh
# Tải các mô hình AI (đính kèm ở GitHub Release) vào thư mục models/
set -e
cd "$(dirname "$0")/.."
mkdir -p models
BASE="https://github.com/Thainguyen-dr/mira-studio/releases/download/models-v1"
for f in face_landmarker.task selfie_multiclass_256x256.tflite magic_touch.tflite lama_fp32.onnx modnet.onnx; do
  [ -f "models/$f" ] || { echo "Tải $f…"; curl -fL --retry 3 -o "models/$f" "$BASE/$f"; }
done
echo "Xong."
