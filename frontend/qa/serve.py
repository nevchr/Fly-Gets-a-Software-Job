"""Serve one test's built viewer, real API and isolated synthetic career."""

import os
from pathlib import Path
import socket
import sys
from threading import Thread

import uvicorn
from fastapi.staticfiles import StaticFiles


def main():
    database = Path(sys.argv[1]).resolve()
    if database.exists():
        raise FileExistsError(f"Expected a fresh test database: {database}")
    # app.main constructs the FastAPI instance at import time.
    os.environ.update(
        DATABASE_URL=f"sqlite:///{database.as_posix()}",
        BRAIN_BACKEND="mock",
        SIMULATION_SEED="1643",
        SIMULATION_TICK_SECONDS="0.4",
        SIMULATION_SPEED="1",
        SIMULATOR_AUTOSTART="false",
        MAX_STORED_EVENTS="1000",
    )
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
    from app.main import app

    for _ in range(int(sys.argv[2])):
        app.state.simulation_engine.tick()

    @app.post("/__qa/start")
    async def start_clock():
        return {"started": await app.state.simulator_service.start()}

    app.mount("/", StaticFiles(directory=os.environ["QA_VIEWER_DIST"], html=True))
    server = uvicorn.Server(uvicorn.Config(app, ws="websockets-sansio", log_level="warning"))

    def stop_when_runner_exits():
        sys.stdin.buffer.read()
        server.should_exit = True

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        print(f"http://127.0.0.1:{listener.getsockname()[1]}", flush=True)
        Thread(target=stop_when_runner_exits, daemon=True).start()
        server.run(sockets=[listener])


if __name__ == "__main__":
    main()
