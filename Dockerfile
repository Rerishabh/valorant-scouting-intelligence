FROM node:20-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY analytics/ ./analytics/
COPY data/valorant_intel.duckdb ./data/valorant_intel.duckdb
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

ENV PORT=8080
ENV DB_PATH=/app/data/valorant_intel.duckdb
EXPOSE 8080

CMD ["sh", "-c", "exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8080} --workers 1 --limit-concurrency 8"]