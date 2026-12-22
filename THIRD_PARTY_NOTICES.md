# Third-party notices

Mira Studio uses the following open-source components. Each keeps its own license.

| Component | Use | License |
|---|---|---|
| [Electron](https://github.com/electron/electron) | App runtime | MIT |
| [@electron/packager](https://github.com/electron/packager) | Packaging | BSD-2-Clause |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Local AI inference | MIT |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 1.5.0 and 0.10.21 | Face landmarks, segmentation, object selection | Apache-2.0 |
| MediaPipe models: `face_landmarker.task`, `selfie_multiclass_256x256.tflite`, `magic_touch.tflite` | Faces, skin/hair/person masks, click-to-select | Apache-2.0 |
| [LaMa](https://github.com/advimman/lama) (`lama_fp32.onnx`) | AI inpainting (blemish removal, Generative Fill) | Apache-2.0 |
| [MODNet](https://github.com/ZHKKKe/MODNet) (`modnet.onnx`) | Hair-level background removal | Apache-2.0 |

The PatchMatch texture synthesis in `src/fill-worker.js` is original code of this
project, based on the published PatchMatch algorithm (Barnes et al., 2009).

Camera-style looks are original color recipes and are not affiliated with or
endorsed by any camera maker. Brand names belong to their owners.

The model files are not stored in the git repository (size limits). They are
attached to each GitHub Release and fetched by `scripts/get-models.sh`.
