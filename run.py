"""Run Throughline from source: python run.py (window) or python run.py --serve --port 8890 (browser)."""
import sys

from throughline.app import main

if __name__ == "__main__":
    sys.exit(main())
