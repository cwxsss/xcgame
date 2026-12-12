"""Download pinned DouZero-WP weights. The game worker never uses the network."""

import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen


MODELS = Path(__file__).resolve().parent / "models"
SOURCE = (
    "https://raw.githubusercontent.com/pineoncellar/DouZero_API/"
    "ca8c841552e08d602ad326d2c7450b683bf41226/baselines/douzero_WP"
)
SHA256 = {
    "landlord": "132e26479fcb69f457ddbf1ad32a7bdc3aa73cde80a28cc91f29a62c6075955a",
    "landlord_down": "964720faf583f4905662c94aaf73b1a97352b76ae3686fcc949beabbacdd95d1",
    "landlord_up": "b849ea518e66f088d635d3a29956da880f7b5ca89fabc5f70fc356c106ca6a15",
}


def verify(role, data):
    if hashlib.sha256(data).hexdigest() != SHA256[role]:
        raise ValueError(f"Unexpected SHA-256 for {role}.ckpt")
    return data


def prepare():
    MODELS.mkdir(exist_ok=True)
    for role in SHA256:
        path = MODELS / f"{role}.ckpt"
        if path.exists():
            # Don't overwrite a user's custom checkpoint on a failed integrity check.
            verify(role, path.read_bytes())
        else:
            with urlopen(f"{SOURCE}/{path.name}", timeout=60) as response:
                data = verify(role, response.read(8 * 1024 * 1024))
            with NamedTemporaryFile(dir=MODELS, delete=False) as tmp:
                tmp.write(data)
            Path(tmp.name).replace(path)
        print(f"Verified {path.name}")


if __name__ == "__main__":
    prepare()
