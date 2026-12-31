"""
Splint Deconstruction AI — Local Python/PyTorch Separation Worker Blueprint
--------------------------------------------------------------------------
Run locally on macOS (Apple Silicon MPS), Windows/Linux (NVIDIA CUDA), or CPU:

    pip install fastapi uvicorn torch torchaudio demucs soundfile numpy
    uvicorn worker:app --host 127.0.0.1 --port 8765

Then set SPLINT_WORKER_URL=http://127.0.0.1:8765 in the host environment.

NOTE: This file is the native integration blueprint designed to run inside
the Tauri 2 desktop sidecar or local workstation GPU environment.
"""

from __future__ import annotations

import platform
import time
import uuid
from typing import Dict, List, Optional

try:
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel
except ImportError:
    raise SystemExit("Install dependencies: pip install fastapi uvicorn pydantic")

app = FastAPI(title="Splint Deconstruction AI Worker", version="0.1.0")


class SeparationJobRequest(BaseModel):
    model_id: str
    profile: str
    target_stems: List[str]
    parent_track_id: Optional[str] = None
    source_file_name: Optional[str] = None
    sample_rate: int = 44100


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


@app.get("/v1/status")
def status():
    return {
        "ok": True,
        "hardware": detect_hardware(),
        "models": detect_models(),
        "timestamp": time.time(),
    }


@app.post("/v1/jobs")
def create_job(req: SeparationJobRequest):
    job_id = f"job_{uuid.uuid4().hex[:12]}"
    JOBS[job_id] = {
        "id": job_id,
        "status": "queued",
        "progress": 0,
        "model_id": req.model_id,
        "profile": req.profile,
        "target_stems": req.target_stems,
        "message": "Queued for local PyTorch inference. Implement chunked overlap runner for your installed checkpoints.",
    }
    return JOBS[job_id]


@app.get("/v1/jobs/{job_id}")
def get_job(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Job not found")
    return JOBS[job_id]
