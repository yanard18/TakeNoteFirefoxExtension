"""TakeNote native messaging host: appends notes and writes images to disk."""

import base64
import hashlib
import json
import os
import re
import struct
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

HASH_FILE = "hashes.txt"
LINK = re.compile(r"\]\(([^)\s]+)\)")
ENTRY_LINK = re.compile(r"^## \[.*\]\(([^)\s]+)\)\s*$", re.MULTILINE)
TRACKING = re.compile(r"utm_.*|fbclid|gclid|mc_cid|mc_eid", re.IGNORECASE)


def config_path():
    return Path(os.environ.get("TAKENOTE_CONFIG") or Path(__file__).with_name("config.json"))


def save_dir():
    if os.environ.get("TAKENOTE_DIR"):
        return Path(os.environ["TAKENOTE_DIR"])
    config = config_path()
    if config.exists():
        return Path(json.loads(config.read_text(encoding="utf-8-sig"))["folder"])
    return Path.home() / "Documents" / "TakeNote"


def normalize_url(url):
    """Makes small variations of one address compare equal."""
    parts = urlsplit(url)
    host = parts.netloc.lower().removeprefix("www.").removesuffix(":80").removesuffix(":443")
    pairs = parse_qsl(parts.query, keep_blank_values=True)
    query = urlencode(sorted(p for p in pairs if not TRACKING.fullmatch(p[0])))
    # "#section" is the same page, but "#/route" and "#!route" are different ones.
    fragment = parts.fragment if parts.fragment.startswith("!") or "/" in parts.fragment else ""
    return host + parts.path.rstrip("/") + ("?" + query if query else "") + ("#" + fragment if fragment else "")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def read_text(path):
    return path.read_text(encoding="utf-8-sig", errors="replace")


def load_hashes(root):
    """Returns {hash: label}. A missing list is built from what is already saved."""
    path = root / HASH_FILE
    if not path.exists():
        found = {}
        for note in root.glob("*.md"):
            for url in ENTRY_LINK.findall(read_text(note)):
                key = normalize_url(url)
                found[sha256(key.encode("utf-8"))] = key
        for image in (root / "images").rglob("*"):
            if image.is_file():
                found[sha256(image.read_bytes())] = image.name
        root.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(f"{h}  {label}\n" for h, label in found.items()), encoding="utf-8")
    return {line.split()[0]: line for line in read_text(path).splitlines() if line.strip()}


def remember(root, digest, label):
    path = root / HASH_FILE
    text = read_text(path)
    with path.open("a", encoding="utf-8") as f:
        # A hand edit may have removed the final newline.
        f.write(("\n" if text and not text.endswith("\n") else "") + f"{digest}  {label}\n")


def save_note(root, message):
    name = message["file"]
    if not re.fullmatch(r"[a-z0-9_-]+", name):
        raise ValueError("invalid note file name")
    root.mkdir(parents=True, exist_ok=True)
    path = root / f"{name}.md"
    existing = read_text(path) if path.exists() else ""

    # message["key"] is the markdown link target: "](url)"
    key = normalize_url(message["key"][2:-1])
    digest = sha256(key.encode("utf-8"))
    if digest in load_hashes(root):
        return {"duplicate": True}
    # Also check the file itself, for links added by hand.
    if any(normalize_url(url) == key for url in LINK.findall(existing)):
        remember(root, digest, key)
        return {"duplicate": True}

    if not existing:
        prefix = f"# Saved {name}\n\n"
    elif existing.endswith("\n\n"):
        prefix = ""
    else:
        # Keep a blank line before the new entry after hand edits.
        prefix = "\n" if existing.endswith("\n") else "\n\n"
    with path.open("a", encoding="utf-8") as f:
        f.write(prefix + message["markdown"])
    remember(root, digest, key)
    return {"duplicate": False}


def save_image(root, message):
    name = Path(message["name"]).name
    if not name or name.startswith(".") or re.search(r'[<>:"/\\|?*\x00-\x1f]', name):
        raise ValueError("invalid image name")
    if Path(name).suffix.lower() not in {".jpg", ".png", ".gif", ".webp", ".avif", ".svg", ".bmp", ".ico"}:
        raise ValueError("unsupported image type")
    data = base64.b64decode(message["data"], validate=True)
    folder = root / "images"
    folder.mkdir(parents=True, exist_ok=True)

    digest = sha256(data)
    known = load_hashes(root)
    if digest in known:
        return {"duplicate": True, "name": known[digest].split(maxsplit=1)[-1]}
    # Also check the folder itself, for images copied in by hand.
    for other in folder.rglob("*"):
        if other.is_file() and other.stat().st_size == len(data) and sha256(other.read_bytes()) == digest:
            remember(root, digest, other.name)
            return {"duplicate": True, "name": other.name}

    path = folder / name
    number = 2
    while path.exists():
        path = folder / f"{Path(name).stem}-{number}{Path(name).suffix}"
        number += 1
    path.write_bytes(data)
    remember(root, digest, path.name)
    return {"duplicate": False, "name": path.name}


def get_folder(root, message):
    return {"folder": str(root)}


def set_folder(root, message):
    text = message["folder"].strip().strip('"')
    folder = Path(os.path.expandvars(text)).expanduser()
    if not folder.is_absolute():
        raise ValueError("enter a full path, such as D:\\Notes\\TakeNote")
    folder.mkdir(parents=True, exist_ok=True)  # fails early if it cannot be used
    config_path().write_text(json.dumps({"folder": str(folder)}), encoding="utf-8")
    return {"folder": str(folder)}


def pick_folder(root, message):
    """Shows the system folder dialog. An empty result means cancelled."""
    import tkinter
    from tkinter import filedialog

    window = tkinter.Tk()
    window.withdraw()
    window.attributes("-topmost", True)
    chosen = filedialog.askdirectory(parent=window, initialdir=str(root), title="TakeNote save folder")
    window.destroy()
    return {"folder": str(Path(chosen)) if chosen else ""}


def handle(message):
    handlers = {
        "note": save_note,
        "image": save_image,
        "get_folder": get_folder,
        "set_folder": set_folder,
        "pick_folder": pick_folder,
    }
    return {"ok": True, **handlers[message["type"]](save_dir(), message)}


def main():
    header = sys.stdin.buffer.read(4)
    if len(header) < 4:
        return
    try:
        length = struct.unpack("=I", header)[0]
        reply = handle(json.loads(sys.stdin.buffer.read(length).decode("utf-8")))
    except Exception as error:  # report every failure to the extension
        reply = {"ok": False, "error": f"{type(error).__name__}: {error}"}
    body = json.dumps(reply).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(body)) + body)
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
