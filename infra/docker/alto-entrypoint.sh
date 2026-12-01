#!/bin/sh
# Records the start time for alto-healthcheck.mjs, then runs Alto as the base image does.
set -e
date +%s > /tmp/alto-started-at
cd /app
exec pnpm start "$@"
