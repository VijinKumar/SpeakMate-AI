# --- 1. build the web app (3D avatar, lessons, offline models) ---
FROM node:22-bookworm AS web
WORKDIR /web
COPY package.json .npmrc ./
RUN npm install --no-audit --no-fund
COPY index.html vite.config.js ./
COPY public public
COPY scripts scripts
COPY src src
RUN python3 scripts/icons.py && npm run build

# --- 2. Python API that also serves the built web app ---
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app app
COPY --from=web /web/dist /app/dist
ENV DIST_DIR=/app/dist
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
