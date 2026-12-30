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
| [Segment Anything 2.1](https://github.com/facebookresearch/sam2) Hiera-B+ (ONNX export by [vietanhdev](https://huggingface.co/vietanhdev/segment-anything-2.1-onnx-models)) | AI object detection for all selection tools | Apache-2.0 |
| [Stable Diffusion v1.5 Inpainting](https://huggingface.co/runwayml/stable-diffusion-inpainting) (Core ML conversion by [jc-builds](https://huggingface.co/jc-builds/sd-v1-5-inpainting-coreml)) | Photoreal Generative Fill (downloaded on first use, not redistributed in this repo) | CreativeML Open RAIL-M |
| [OSOR](https://github.com/Zhouqm-Git/osor) object removal (ECCV 2026, © OSOR Authors) on [SDXL Inpainting 0.1](https://huggingface.co/diffusers/stable-diffusion-xl-1.0-inpainting-0.1) | One-step object removal in Generative Fill. **Modified**: LoRA merged, prompt fixed, converted to Core ML, 6-bit weights, split in 4 parts. Downloaded on first use from this project's release `ai-xoa-vat-1` | Weights: CreativeML Open RAIL++-M · Code: MIT |
| [FLUX.2 [klein] 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) (© Black Forest Labs) with the [erase_v1](https://huggingface.co/slopshop/erase-v1) LoRA merged, Core ML conversion by [heypatkay](https://huggingface.co/heypatkay/solume-flux2-erase-coreml) | "Vẽ thật hơn": realistic background repaint after object removal. **Modified**: the model descriptions in `hq-model/` were re-shaped to take 2 × 2304 image tokens (768 px target + photo reference, no mask reference). Weights are unmodified and downloaded from Hugging Face only when the user turns the feature on | Apache-2.0 |
| [MODNet](https://github.com/ZHKKKe/MODNet) (`modnet.onnx`) | Hair-level background removal | Apache-2.0 |
| [gender-classifier-base](https://huggingface.co/tinylens/gender-classifier-base) and [age-classifier-base](https://huggingface.co/tinylens/age-classifier-base) by tinylens (`face_gender.onnx`, `face_age.onnx`; int8 files, renamed, otherwise unmodified) | Women / men / children groups for beauty levels | Apache-2.0. Trained on [FairFace](https://github.com/joojs/fairface) by Kärkkäinen and Joo (CC BY 4.0) and Open Images (CC BY 2.0) |

The PatchMatch texture synthesis in `src/fill-worker.js` is original code of this
project, based on the published PatchMatch algorithm (Barnes et al., 2009).

Camera-style looks are original color recipes and are not affiliated with or
endorsed by any camera maker. Brand names belong to their owners.

The model files are not stored in the git repository (size limits). They are
attached to each GitHub Release and fetched by `scripts/get-models.sh`.

## Apache-2.0 (FLUX.2 [klein] 4B, erase_v1, Core ML conversion)
Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0. The files in `hq-model/` are
modified versions of the converted model descriptions (token counts and tensor shapes changed by Mira Studio).

## CreativeML Open RAIL-M (Stable Diffusion)
The Stable Diffusion model is downloaded by the app directly from Hugging Face on first use. By using
Generative Fill you agree to the use-based restrictions of the CreativeML Open RAIL-M license
(no illegal, harmful, deceptive or non-consensual content). Full text:
https://huggingface.co/spaces/CompVis/stable-diffusion-license

## CreativeML Open RAIL++-M (OSOR / SDXL Inpainting)
The object removal model is a modified version of SDXL Inpainting 0.1 with the OSOR weights. Its use is subject to
the use-based restrictions in Attachment A of the CreativeML Open RAIL++-M license. The full license text is attached to
the release `ai-xoa-vat-1` and must be passed on, restrictions included, with any copy of the model.

## Windows edition
- **LibRaw** (https://www.libraw.org), Copyright (C) 2008-2026 LibRaw LLC, used under the Common Development and Distribution
  License 1.0 (CDDL-1.0, https://opensource.org/license/cddl-1-0). LibRaw is used unmodified; its source code is available from
  the LibRaw site. It decodes RAW files in `bin/mira-win.exe`.
- **libjpeg-turbo** (IJG and BSD-3-Clause), **JSON for Modern C++** by Niels Lohmann (MIT).
- **Microsoft Visual C++ Runtime** files are redistributed under the Visual Studio license terms.
