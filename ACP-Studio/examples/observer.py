"""Copy this example OUTSIDE the package before adapting it. See office/API.md. Local reads only."""
import json
from pathlib import Path


# For an existing session manager, see session_view.from_session and API.md.
def read_snapshot():
    # Replace the body to translate existing project signals into the v1 schema.
    # Use the time each signal was actually observed. Passthrough example:
    source=Path(__file__).resolve().parent/'runtime'/'snapshot.json'
    with source.open(encoding='utf-8') as f:
        return json.load(f)
