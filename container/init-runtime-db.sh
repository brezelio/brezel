#!/bin/bash
set -e

# Prepares the runtime database server for previews and business workflow tests,
# like api/tests/Fixtures/initialize-runtime-database.php does in CI.
mariadb -uroot -p"${MARIADB_ROOT_PASSWORD}" <<-EOSQL
CREATE DATABASE IF NOT EXISTS brezel_runtime;
CREATE TABLE IF NOT EXISTS brezel_runtime.service (id TINYINT PRIMARY KEY, service_id CHAR(36) NOT NULL);
REPLACE INTO brezel_runtime.service VALUES (1, '${BREZEL_RUNTIME_DB_SERVICE_ID}');
CREATE USER IF NOT EXISTS '${BREZEL_RUNTIME_DB_USERNAME}'@'%' IDENTIFIED BY '${BREZEL_RUNTIME_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON \`brt\\_%\`.* TO '${BREZEL_RUNTIME_DB_USERNAME}'@'%';
GRANT SELECT ON brezel_runtime.service TO '${BREZEL_RUNTIME_DB_USERNAME}'@'%';
FLUSH PRIVILEGES;
EOSQL
