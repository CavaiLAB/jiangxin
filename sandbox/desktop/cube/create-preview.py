"""在已有 CubeSandbox 中创建私有工作桌面并准备本机接入。"""

import argparse
from contextlib import suppress
import json
import os
from pathlib import Path
import secrets

from cubesandbox import Config, Sandbox


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path, help="用于保存接入配置的新文件")
    parser.add_argument("--template", default="jx-sandbox")
    parser.add_argument("--api-port", type=int, default=55111)
    parser.add_argument("--proxy-port", type=int, default=55112)
    parser.add_argument("--timeout", type=int, default=14400)
    options = parser.parse_args()

    descriptor = os.open(options.config, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    sandbox = None
    try:
        with os.fdopen(descriptor, "w") as output:
            config = Config(
                api_url=f"http://127.0.0.1:{options.api_port}",
                proxy_node_ip="127.0.0.1",
                proxy_port=options.proxy_port,
            )
            sandbox = Sandbox.create(
                template=options.template,
                config=config,
                timeout=options.timeout,
                metadata={"name": "jx-sandbox"},
                allow_internet_access=True,
                network={"allow_public_traffic": False},
                lifecycle={"on_timeout": "pause"},
            )
            print(f"工作桌面实例 {sandbox.sandbox_id}", flush=True)
            traffic_token = sandbox.traffic_access_token
            if not traffic_token:
                raise RuntimeError("CubeSandbox 没有返回私有流量令牌")

            token = secrets.token_hex(32)
            temporary_path = "/run/jx-vnc/viewer-token.next"
            sandbox.files.write(temporary_path, token, user="root")
            result = sandbox.commands.run(
                f"chmod 600 {temporary_path} && mv {temporary_path} /run/jx-vnc/viewer-token",
                user="root",
            )
            if result.exit_code:
                raise RuntimeError("无法设置桌面访问口令")
            json.dump({
                "sandboxID": sandbox.sandbox_id,
                "sandboxHost": sandbox.get_host(6081),
                "proxyPort": options.proxy_port,
                "trafficToken": traffic_token,
                "viewerToken": token,
            }, output)
    except (Exception, KeyboardInterrupt):
        options.config.unlink(missing_ok=True)
        if sandbox is not None:
            with suppress(Exception):
                sandbox.kill()
        raise


if __name__ == "__main__":
    main()
