# PyInstaller spec for Throughline.exe: the standard library, pywebview for the window, and the app's page and scenarios.
from pathlib import Path
root = Path(SPECPATH).parent
a = Analysis([str(root / "run.py")], pathex=[str(root)],
             datas=[(str(root / "throughline" / "static"), "throughline/static"), (str(root / "throughline" / "scenarios"), "throughline/scenarios")],
             hiddenimports=["webview"], excludes=["tkinter", "numpy", "pandas", "matplotlib", "PyQt5", "PySide6", "pytest", "IPython"], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="Throughline", console=False, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, name="Throughline", upx=False)
