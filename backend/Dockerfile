# PaveSight AI — Backend Container (for Railway / Render / Fly.io / persistent Docker hosts)
# Note: Installs CPU PyTorch wheels by default. For GPU hosts, adjust the PyTorch index URL.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000 \
    MODEL_PATH=/app/models/best.pt \
    POTHOLE_MODEL_PATH=/app/models/pothole.pt \
    CONFIDENCE_THRESHOLD=0.20 \
    INFERENCE_IMAGE_SIZE=960 \
    POTHOLE_IMAGE_SIZE=960 \
    POTHOLE_MIN_CONFIDENCE=0.40 \
    MAX_POTHOLE_AREA_RATIO=0.10 \
    STORAGE_DIR=/app/storage \
    DATABASE_PATH=/app/storage/pavesight.db

WORKDIR /app

# Runtime libs required by OpenCV and ffmpeg video decoding/encoding
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install CPU PyTorch wheels first to avoid downloading massive CUDA binaries
RUN pip install --upgrade pip \
    && pip install torch==2.16.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY app ./app
COPY configs ./configs
COPY migrations ./migrations
COPY scripts ./scripts

RUN mkdir -p /app/models /app/storage/uploads /app/storage/processed

# Optional: download SHA256-verified pretrained road-damage + pothole specialist weights at build time
# by passing --build-arg DOWNLOAD_PRETRAINED_WEIGHTS=true
ARG DOWNLOAD_PRETRAINED_WEIGHTS=false
RUN if [ "$DOWNLOAD_PRETRAINED_WEIGHTS" = "true" ]; then \
      curl -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o /app/models/best.pt \
      && echo "d262ea5c4f834cc39e3fcaf6c63b5c00012aa69b48b1f2b5d4fcef561162a598  /app/models/best.pt" | sha256sum -c - \
      && curl -fL "https://huggingface.co/Samdutse/pothole-yolov8/resolve/main/best.pt" -o /app/models/pothole.pt \
      && echo "1067a09d37e4e9081164e6d6da337ad66d8ec7a884a6a194e58703beee804aa2  /app/models/pothole.pt" | sha256sum -c -; \
    fi

EXPOSE 8000

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
