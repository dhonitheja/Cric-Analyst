"""Run the isolated Node adapter tests with the existing Python test suite."""
import subprocess
from pathlib import Path


def test_vercel_adapter():
    script = Path(__file__).with_name("vercel-adapter.test.mjs")
    result = subprocess.run(
        ["node", "--test", str(script)], capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=45,
    )
    assert result.returncode == 0, result.stdout + result.stderr
