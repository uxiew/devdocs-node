import os
import threading
import urllib.request

# 仅由单个测试的 PYTHONPATH 加载；不改变机器的 Python 配置。
with open(os.environ['DEVDOCS_PYTHON_FIXTURE_MARKER'], 'w') as marker:
    marker.write('installed')


def blocked_open(*args, **kwargs):
    threading.Event().wait()


urllib.request.urlopen = blocked_open
