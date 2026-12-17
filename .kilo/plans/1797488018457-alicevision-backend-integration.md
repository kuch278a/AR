# Plan: Integrate AliceVision as Alternative Photogrammetry Backend

## Goal

Add AliceVision as a second photogrammetry engine alongside COLMAP in `server/photogrammetryServer.ts`, selectable per job. AliceVision's 11-step CLI pipeline (CameraInit → Texturing) outputs PLY/OBJ meshes, converted to GLB via the existing `trimesh` script.

## Decisions (resolved)

1. **Platform**: Windows-only. AliceVision has no Linux package; its build requires VS 2022 + CUDA 13.2 + CMake (per `Downloads\New folder\INSTRUCTIONS.md`). No Dockerfile changes. If `aliceVision_cameraInit` is not on PATH, the `alicevision` engine returns a clear error at runtime.
2. **Engine selection**: Per-job. `engine` form field (`colmap` | `alicevision`) on `POST /api/process` and `POST /api/process-raw`. Defaults to `colmap` for backward compatibility.
3. **Texturing**: Follows the existing `texturing` option (default `false`). Controlled by the same form field as COLMAP.
4. **AliceVision build status**: Not yet built on this machine. The plan assumes it must be built per `INSTRUCTIONS.md` before the `alicevision` engine can run successfully.

## Implementation tasks (ordered)

### 1. Server — types and dispatch (`server/photogrammetryServer.ts`)

- Add `PhotogrammetryEngine = 'colmap' | 'alicevision'` type and `engine?` field to `Job` interface and `PhotogrammetryOptions`.
- Add `resolveEngine()` helper returning `'colmap'` by default.
- Add `runAliceVisionReconstruction(framePaths, jobId, onStage, options)` mirroring `runColmapReconstruction()`:
  1. Copy images to job `images/` dir (same as COLMAP).
  2. `aliceVision_cameraInit --imageFolder images --sensorDatabase cameraSensors.db --output sfm.sfm`
  3. `aliceVision_featureExtraction --input sfm.sfm --output features --describerTypes sift --describerPreset normal`
  4. `aliceVision_imageMatching --input sfm.sfm --featuresFolders features --output imageMatches.txt --tree <voctree path>`
  5. `aliceVision_featureMatching --input sfm.sfm --featuresFolders features --imagePairsList imageMatches.txt --output matches`
  6. `aliceVision_incrementalSfM --input sfm.sfm --featuresFolders features --matchesFolders matches --output sfm`
  7. **Sparse mode stop**: convert `sfm/0/points3D.ply` → GLB via `convert_mesh_to_glb.py`, mark complete.
  8. `aliceVision_prepareDenseScene --input sfm/sfm.sfm --output dense`
  9. `aliceVision_depthMapEstimation --input sfm/sfm.sfm --imagesFolder dense --output depthMaps`
  10. `aliceVision_depthMapFiltering --input sfm.sfm --depthMapsFolder depthMaps --output depthMapsFiltered` (reuse existing `filter_depth_maps.py` or call AliceVision equivalent)
  11. `aliceVision_meshing --input sfm.sfm --depthMapsFolder depthMapsFiltered --output mesh/mesh.obj`
  12. `aliceVision_meshFiltering --inputMesh mesh/mesh.obj --output mesh/meshFiltered.obj`
  13. If `options.texturing`: `aliceVision_texturing --input sfm.sfm --imagesFolder dense --inputMesh mesh/meshFiltered.obj --output textured`; use `textured/texturedMesh.obj` if present, else fall back.
  14. `convert_mesh_to_glb.py <finalMesh> <output.glb>` — reuse existing script.
- Wire engine dispatch into `processPhotogrammetryJob()` and `processRawPhotogrammetryJob()`: call `runAliceVisionReconstruction` when `job.engine === 'alicevision'`, else `runColmapReconstruction`.
- Add AliceVision error messages (mirror `colmapFriendlyError` pattern) keyed to AliceVision step names.
- Add `ALICEVISION_VOCTREE` env var support (path to `vlfeat_K80L3.SIFT.tree`), required by `imageMatching`.

### 2. API — engine parameter and health check

- `POST /api/process` and `POST /api/process-raw`: accept `engine` form field, validate it is `colmap` or `alicevision`, store in job.
- `GET /api/health`: add `engines` field: `{ colmap: { available: boolean }, alicevision: { available: boolean } }`, detected by checking executables on PATH (`colmap --version`, `aliceVision_cameraInit --help`).

### 3. Frontend — engine selection UI

- `src/api/photogrammetryClient.ts`: add `engine?: 'colmap' | 'alicevision'` to `PhotogrammetrySubmitOptions`, send as form field in both submit methods.
- `src/ui/ControlPanel.tsx`: add engine toggle (COLMAP / AliceVision) in the photogrammetry section. Only show AliceVision option when health check reports it available.
- `src/ui/ReconstructionStatus.tsx`: display engine used in job status.

### 4. Documentation

- `PHOTOGRAMMETRY_SETUP.md`: add AliceVision setup section — build per `Downloads\New folder\INSTRUCTIONS.md`, add `AliceVision-install\bin` to PATH, set `ALICEVISION_VOCTREE` env var.

## Files to modify

1. `server/photogrammetryServer.ts` — engine type, AliceVision runner, dispatch, health check
2. `src/api/photogrammetryClient.ts` — engine option in submit options
3. `src/ui/ControlPanel.tsx` — engine toggle UI
4. `src/ui/ReconstructionStatus.tsx` — engine display
5. `PHOTOGRAMMETRY_SETUP.md` — AliceVision setup docs

## Files NOT modified (reused as-is)

- `server/convert_mesh_to_glb.py` — handles PLY/OBJ → GLB
- `server/convert_ply_to_glb.py` — sparse PLY → GLB
- `server/filter_depth_maps.py` — optional depth filtering
- Frontend capture UI (`multiPhotoCapture.ts`, `PhotoFramePreview.tsx`, etc.) — unchanged

## Validation

- `npm run build` — frontend + server TypeScript compiles
- `GET /api/health` returns both engines with availability flags
- COLMAP path unchanged — existing jobs with no `engine` field continue to work
- Submit a job with `engine=alicevision`: if AliceVision is installed, runs pipeline and produces GLB; if not installed, returns clear error that AliceVision executables are not on PATH

## Risks / open items for implementation agent

- **CLI argument verification**: AliceVision CLI flags (`--imageFolder`, `--sensorDatabase`, `--describerTypes`, `--tree`, etc.) are taken from `HOW_IT_WORKS.md` examples, not verified against `--help` output. Implementation agent must run `aliceVision_*.exe --help` after build and adjust flags if needed.
- **`cameraSensors.db` and vocabulary tree paths**: AliceVision needs `cameraSensors.db` and `vlfeat_K80L3.SIFT.tree`. These come from the AliceVision install dir. Implementation agent must locate them post-build and set env vars accordingly.
- **DepthMapFiltering**: `filter_depth_maps.py` is COLMAP-specific; AliceVision has its own `aliceVision_depthMapFiltering` executable. Implementation agent should call the AliceVision binary instead of the Python script for the AliceVision engine.