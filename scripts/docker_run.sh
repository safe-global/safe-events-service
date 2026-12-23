#!/bin/bash

set -e

export MIGRATIONS_DATABASE_URL=$DATABASE_URL
bash ./scripts/db_run_migrations_production.sh

. ./scripts/datadog_tracer.sh

exec node dist/main.js
