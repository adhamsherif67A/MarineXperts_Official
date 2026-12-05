from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "worker-assets"
FILES = (
    "admin.html",
    "admin.js",
    "styles.css",
    "assets/site-config.js",
    "assets/marinexperts-mark-trim.png",
    "assets/pwa-icon-192.png",
    "assets/apple-touch-icon.png",
)


def main():
    if DESTINATION.exists():
        shutil.rmtree(DESTINATION)
    for relative_path in FILES:
        source = ROOT / relative_path
        if not source.is_file():
            raise FileNotFoundError(f"Required Worker asset is missing: {relative_path}")
        destination = DESTINATION / relative_path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
    print(f"Prepared {len(FILES)} private Board Studio assets in {DESTINATION.name}/")


if __name__ == "__main__":
    main()
