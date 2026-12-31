"""
Splint Deconstruction AI — Studio-Grade Local Neural Separation Worker
---------------------------------------------------------------------
Runs genuine neural stem separation (Demucs v4 / HTDemucs Fine-Tuned / HTDemucs 6-Stem)
using your local NVIDIA CUDA GPU, Apple Silicon Metal/MPS, or CPU for studio-clean
isolated vocals, drums, bass, guitar, piano, and other stems with ZERO robotic DSP warble.

Setup & Launch:
    pip install fastapi uvicorn python-multipart torch torchaudio demucs soundfile numpy
    uvicorn native.python_worker.worker:app --host 127.0.0.1 --port 8765

Then set in your host environment:
    SPLINT_WORKER_URL=http://127.0.0.1:8765
"""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Dict, List

try:
    from fastapi import FastAPI, File, Form, HTTPException, UploadFile
    from fastapi.responses import FileResponse
except ImportError:
    raise SystemExit(
        "Install dependencies: pip install fastapi uvicorn python-multipart torch torchaudio demucs soundfile numpy"
    )

app = FastAPI(title="Splint Deconstruction AI Neural Worker", version="0.2.0")

WORK_DIR = Path(tempfile.gettempdir()) / "splint_ai_jobs"
WORK_DIR.mkdir(parents=True, exist_ok=True)

MODEL_MAP = {
    "htdemucs-ft": "htdemucs_ft",
    "htdemucs-6s": "htdemucs_6s",
    "htdemucs": "htdemucs",
}

JOBS: Dict[str, Dict] = {}


def detect_hardware() -> Dict:
    backends = ["cpu"]
    gpu_name = None
    vram_gb = None
    try:
        import torch

        if torch.cuda.is_available():
            backends.append("cuda")
            gpu_name = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            vram_gb = round(props.total_memory / (1024**3), 1)
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            backends.append("mps")
            gpu_name = "Apple Silicon GPU (Metal/MPS)"
    except ImportError:
        pass

    return {
        "os": f"{platform.system()} {platform.release()}",
        "cpu": platform.processor() or platform.machine(),
        "gpu": gpu_name,
        "vramGb": vram_gb,
        "backends": backends,
    }


def detect_models() -> List[str]:
    installed: List[str] = []
    if shutil.which("demucs"):
        installed.extend(["htdemucs-ft", "htdemucs-6s"])
    else:
        try:
            import demucs  # noqa: F401

            installed.extend(["htdemucs-ft", "htdemucs-6s"])
        except ImportError:
            pass
    try:
        import openunmix  # noqa: F401

        installed.append("open-unmix-umx")
    except ImportError:
        pass
    return installed


def run_demucs_thread(job_id: str, input_path: Path, model_key: str, profile: str) -> None:
    job = JOBS[job_id]
    demucs_model = MODEL_MAP.get(model_key, "htdemucs_6s")
    out_dir = WORK_DIR / job_id / "out"
    out_dir.mkdir(parents=True, exist_ok=True)

    shifts = {"fast_preview": "0", "balanced": "1", "high_quality": "2", "maximum_detail": "4"}.get(
        profile, "2"
    )
    overlap = {"fast_preview": "0.1", "balanced": "0.25", "high_quality": "0.5", "maximum_detail": "0.75"}.get(
        profile, "0.25"
    )

    job["status"] = "running"
    job["progress"] = 12
    job["message"] = f"Running Demucs ({demucs_model}, shifts={shifts}, overlap={overlap})…"

    try:
        cmd = [
            "python3",
            "-m",
            "demucs.separate",
            "-n",
            demucs_model,
            "--shifts",
            shifts,
            "--overlap",
            overlap,
            "-o",
            str(out_dir),
            str(input_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            job["status"] = "failed"
            job["message"] = f"Demucs error: {(result.stderr or result.stdout)[-400:]}"
            return

        stem_folder = out_dir / demucs_model / input_path.stem
        stems = []
        if stem_folder.exists():
            for wav in sorted(stem_folder.glob("*.wav")):
                stems.append(
                    {
                        "name": wav.stem,
                        "file": str(wav),
                        "url": f"/v1/jobs/{job_id}/stems/{wav.stem}",
                    }
                )

        if not stems:
            job["status"] = "failed"
            job["message"] = "Demucs finished without producing WAV stems."
            return

        job["status"] = "completed"
        job["progress"] = 100
        job["stems"] = [{"name": s["name"], "url": s["url"]} for s in stems]
        job["stem_paths"] = {s["name"]: s["file"] for s in stems}
        job["message"] = f"Separated {len(stems)} studio-clean neural stems via {demucs_model}."
    except Exception as exc:
        job["status"] = "failed"
        job["message"] = f"Worker exception: {exc}"


@app.get("/v1/status")
def status():
    return {
        "ok": True,
        "hardware": detect_hardware(),
        "models": detect_models(),
        "timestamp": time.time(),
    }


@app.post("/v1/separate")
async def separate_upload(
    file: UploadFile = File(...),
    model_id: str = Form("htdemucs-6s"),
    profile: str = Form("high_quality"),
):
    job_id = f"job_{uuid.uuid4().hex[:12]}"
    job_dir = WORK_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    safe_name = os.path.basename(file.filename or "input.wav").replace(" ", "_")
    input_path = job_dir / safe_name

    content = await file.read()
    input_path.write_bytes(content)

    JOBS[job_id] = {
        "id": job_id,
        "status": "queued",
        "progress": 5,
        "model_id": model_id,
        "profile": profile,
        "stems": [],
        "stem_paths": {},
        "message": "Uploaded to local GPU worker. Starting Demucs neural inference…",
    }

    thread = threading.Thread(
        target=run_demucs_thread,
        args=(job_id, input_path, model_id, profile),
        daemon=True,
    )
    thread.start()
    return JOBS[job_id]


@app.get("/v1/jobs/{job_id}")
def get_job(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {k: v for k, v in job.items() if k != "stem_paths"}


@app.get("/v1/jobs/{job_id}/stems/{stem_name}")
def download_stem(job_id: str, stem_name: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    stem_path = job.get("stem_paths", {}).get(stem_name)
    if not stem_path or not os.path.isfile(stem_path):
        raise HTTPException(status_code=404, detail="Stem file not found")
    return FileResponse(stem_path, media_type="audio/wav", filename=f"{stem_name}.wav")
