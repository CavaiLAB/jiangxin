# 构建上下文为 dotnet publish 的父目录，app/ 内是 ARM64 或 AMD64 的发布产物。
ARG RUNTIME_IMAGE=mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra@sha256:cae5b962bfb786606def03d250c6a645cc98839095c89e806e4bd8978a68115b
FROM ${RUNTIME_IMAGE}
WORKDIR /app
COPY app/ ./
USER 1654
ENTRYPOINT ["dotnet", "Workspace.dll"]
