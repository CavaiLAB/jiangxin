FROM mcr.microsoft.com/dotnet/sdk:10.0 AS sdk
FROM docker:29-dind AS dockercli
FROM mcr.microsoft.com/playwright:v1.64.0-noble
RUN apt-get update -qq && apt-get install -y --no-install-recommends libnss3-tools && rm -rf /var/lib/apt/lists/*
COPY --from=sdk /usr/share/dotnet /usr/share/dotnet
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
ENV PATH="/usr/share/dotnet:${PATH}"
