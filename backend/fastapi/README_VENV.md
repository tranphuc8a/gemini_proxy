# Quick: create Python virtual environment for FastAPI

From PowerShell in `backend/fastapi` run:

```powershell
# create venv, activate and install requirements
.\create_venv.ps1

# or manual steps
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

On Ubuntu, from the repository root run:

```bash
cd backend/fastapi
python3 -m venv .venv-ubuntu
source .venv-ubuntu/bin/activate
python -m pip install -r requirements.txt
```

This keeps the Ubuntu environment separate from the Windows `.venv`. In VS Code,
run **Python: Select Interpreter** and select
`backend/fastapi/.venv-ubuntu/bin/python`. The FastAPI launch configurations use
the interpreter selected in VS Code. CI currently tests Python 3.11–3.13.

The project .gitignore already excludes `backend/fastapi/.venv/` and common test/IDE artifacts.
