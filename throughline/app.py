"""Throughline's entry: opens the app in its own window, or with --serve [--port N] serves it for a browser.

The window needs pywebview (and, on Windows, the Edge WebView2 runtime). Without them, or with --browser,
Throughline opens in the computer's default browser instead; everything still runs on this computer only.
"""
import sys
import time
import webbrowser

from .server import start


def _serve_until_stopped(url, open_browser):
    print("Throughline at", url, "(close this window or press Ctrl+C to stop)", flush=True)
    if open_browser:
        webbrowser.open(url)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        return 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    port = int(argv[argv.index("--port") + 1]) if "--port" in argv else 0
    httpd, url = start(port)
    if "--serve" in argv:
        return _serve_until_stopped(url, open_browser=False)
    if "--browser" in argv:
        return _serve_until_stopped(url, open_browser=True)
    try:
        import webview
        webview.create_window("Throughline", url, width=1360, height=880, min_size=(1000, 680))
        webview.start()
    except Exception as e:                        # no pywebview, or no WebView2 runtime: fall back to the browser
        print("No app window available (" + type(e).__name__ + "); opening in the browser instead.", flush=True)
        return _serve_until_stopped(url, open_browser=True)
    httpd.shutdown()
    return 0
