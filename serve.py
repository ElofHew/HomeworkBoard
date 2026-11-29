"""班级作业板 · 本地启动器

双击 start.bat 后由 pythonw 静默运行：
  1. 如果 8642 端口已经有服务在跑，只负责把浏览器叫出来（服务常驻，不用重复启动）
  2. 否则在本机 127.0.0.1:8642 起一个静态服务，等它就绪后再开浏览器
  3. 服务一直挂着，关掉浏览器也不影响；要停就双击 stop.bat

只监听回环地址，不对外暴露，也不需要联网。
"""

import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8642
ROOT = os.path.dirname(os.path.abspath(__file__))
URL = f"http://127.0.0.1:{PORT}/"


def port_open(host="127.0.0.1", port=PORT, timeout=0.4):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(timeout)
    try:
        sock.connect((host, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def edge_path():
    bases = [
        os.environ.get("ProgramFiles(x86)"),
        os.environ.get("ProgramFiles"),
        os.environ.get("LOCALAPPDATA"),
    ]
    for base in bases:
        if not base:
            continue
        candidate = os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")
        if os.path.isfile(candidate):
            return candidate
    return None


def open_browser():
    """优先用 Edge 的应用窗口模式，没有 Edge 就退回默认浏览器"""
    edge = edge_path()
    if edge:
        try:
            subprocess.Popen(
                [
                    edge,
                    f"--app={URL}",
                    "--start-maximized",
                    "--no-first-run",
                    "--no-default-browser-check",
                ],
                close_fds=True,
            )
            return
        except OSError:
            pass
    try:
        webbrowser.open(URL)
    except Exception:
        pass


class QuietHandler(SimpleHTTPRequestHandler):
    """静音日志：pythonw 下没有 stderr，写日志会抛异常把服务搞死"""

    def log_message(self, fmt, *args):
        pass

    def log_error(self, fmt, *args):
        pass


def main():
    if port_open():
        open_browser()
        return

    handler = partial(QuietHandler, directory=ROOT)
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    except OSError:
        open_browser()
        return

    def boot():
        for _ in range(50):
            if port_open():
                break
            time.sleep(0.1)
        open_browser()

    threading.Thread(target=boot, daemon=True).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    sys.exit(main())
