#!/bin/sh
# Local development only: the unseal key stays alongside the data in the private Docker volume.
set -eu
umask 077
: "${BREZEL_LOCAL_BAO_TOKEN:?Run bin/brezel serve to initialize the local token}"
rm -f /tmp/ready
bao server -config=/local/server.hcl &
server=$!
trap 'kill -TERM "$server" 2>/dev/null || true; wait "$server" || true' EXIT
trap 'exit 0' TERM INT
until bao status >/dev/null 2>&1 || [ "$?" = 2 ]; do
  kill -0 "$server"
  sleep 1
done

keys=/openbao/file/bootstrap
if [ ! -s "$keys" ]; then
  bao operator init -key-shares=1 -key-threshold=1 > "$keys.tmp"
  mv "$keys.tmp" "$keys"
fi
bao operator unseal "$(awk '/^Unseal Key 1:/ {print $NF}' "$keys")" >/dev/null
export BAO_TOKEN="$(awk '/^Initial Root Token:/ {print $NF}' "$keys")"
mounts=$(bao secrets list)
if ! echo "$mounts" | grep -q '^brezel-secrets/'; then
  bao secrets enable -path=brezel-secrets -version=2 kv
fi
if ! echo "$mounts" | grep -q '^brezel-totp/'; then
  bao secrets enable -path=brezel-totp totp
fi
bao policy write brezel-local /local/policy.hcl
if ! BAO_TOKEN="$BREZEL_LOCAL_BAO_TOKEN" bao token lookup >/dev/null 2>&1; then
  bao token create -orphan -id="$BREZEL_LOCAL_BAO_TOKEN" -policy=brezel-local -ttl=8760h >/dev/null
fi
touch /tmp/ready
wait "$server"
