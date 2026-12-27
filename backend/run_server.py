"""Cloud Run & local server launcher respecting PORT and K_SERVICE env vars."""

from __future__ import annotations

import os
import uvicorn


def main() -> None:
    port = int(os.environ.get("PORT", "8080"))
    host = "0.0.0.0" if os.environ.get("K_SERVICE") else "127.0.0.1"
    uvicorn.run("backend.main:app", host=host, port=port)


if __name__ == "__main__":
    main()
