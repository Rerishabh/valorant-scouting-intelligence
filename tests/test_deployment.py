import json
from pathlib import Path
import shlex

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.main import _configure_frontend


def test_frontend_serves_root_assets_and_client_routes(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<main>frontend</main>", encoding="utf-8")
    (assets_dir / "app.js").write_text("console.log('asset')", encoding="utf-8")

    app = FastAPI()
    _configure_frontend(app, dist_dir)
    client = TestClient(app)

    root = client.get("/")
    assert root.status_code == 200
    assert root.text == "<main>frontend</main>"
    assert root.headers["content-type"].startswith("text/html")

    asset = client.get("/assets/app.js")
    assert asset.status_code == 200
    assert asset.text == "console.log('asset')"
    assert "javascript" in asset.headers["content-type"]

    client_route = client.get("/scouting/player-123")
    assert client_route.status_code == 200
    assert client_route.text == root.text


def test_frontend_fallback_does_not_handle_api_or_missing_assets(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("frontend", encoding="utf-8")

    app = FastAPI()

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    _configure_frontend(app, dist_dir)
    client = TestClient(app)

    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/missing").status_code == 404
    assert client.get("/assets/missing.js").status_code == 404


def test_frontend_fallback_rejects_path_traversal(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("frontend", encoding="utf-8")
    outside_file = tmp_path / "outside.txt"
    outside_file.write_text("must not be served", encoding="utf-8")

    app = FastAPI()
    _configure_frontend(app, dist_dir)

    response = TestClient(app).get("/%2e%2e%2foutside.txt")
    assert response.status_code == 404
    assert "must not be served" not in response.text


def test_frontend_is_not_mounted_without_a_production_build(tmp_path: Path) -> None:
    app = FastAPI()
    _configure_frontend(app, tmp_path / "missing-dist")

    response = TestClient(app).get("/")
    assert response.status_code == 404


def test_dockerfile_uses_bounded_port_aware_uvicorn_command() -> None:
    dockerfile = Path(__file__).resolve().parents[1] / "Dockerfile"
    command_line = next(
        line for line in dockerfile.read_text(encoding="utf-8").splitlines()
        if line.startswith("CMD ")
    )
    command = json.loads(command_line.removeprefix("CMD "))

    assert command[:2] == ["sh", "-c"]
    arguments = shlex.split(command[2])
    assert arguments[:3] == ["exec", "uvicorn", "backend.main:app"]
    assert arguments[arguments.index("--host") + 1] == "0.0.0.0"
    assert arguments[arguments.index("--port") + 1] == "${PORT:-8080}"
    assert arguments[arguments.index("--workers") + 1] == "1"
    assert arguments[arguments.index("--limit-concurrency") + 1] == "8"