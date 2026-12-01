# Python tooling

- **Always use `uv`**: Route all Python execution, dependency management, Python version installs, virtual environments, and isolated tool invocations through `uv` (`uv run`, `uvx`).
- **No global installs or system Python**: Never run `pip install`, `python -m pip install`, `sudo pip`, `uv pip install --system`, `pip install --user`, or system package managers (`apt`, `brew`, `pacman`) for Python library dependencies. Never invoke `python`, `pip`, `pytest`, or CLI entrypoints directly against system Python without `uv run` or an activated project-local `.venv`.
- **Project-root `.venv` only**: Keep the virtual environment strictly at `.venv` in the project root (never custom venv names or global virtualenvs). For legacy `requirements.txt` projects, use `uv venv` then `uv pip install -r requirements.txt` into `.venv`.
- **Standard tooling & task automation**: Use `pytest` (tests), `ruff` (lint and format), and `mypy` (typecheck). Define development tasks as `justfile` recipes under the [task automation contract](../cli/best-practices.md#task-automation-justfile) using [Python justfile](justfile.md), invoking every Python action through `uv run`.
- **Bootstrapping `uv`**: If `uv` is missing, install it with `curl -LsSf https://astral.sh/uv/install.sh | sh` and verify with `uv --version`. Never fall back to global `pip` or system Python as a workaround.
