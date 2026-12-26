#!/bin/bash
# On first start, creates the access key and the SSH key for the workshop by itself
set -e
umask 077; mkdir -p /data/.ssh
[ -s /data/access_key ] || node -e "process.stdout.write(require('crypto').randomBytes(18).toString('hex'))" > /data/access_key
[ -s /data/.ssh/id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -C village -f /data/.ssh/id_ed25519
install -m 644 /data/.ssh/id_ed25519.pub /keys/village.pub
for i in $(seq 60); do [ -s /keys/host.pub ] && break; sleep 1; done
echo "workshop $(cut -d' ' -f1,2 /keys/host.pub)" > /data/.ssh/known_hosts
rm -f /data/.ssh/cm-*; chown -R node:node /data
export ACCESS_KEY=$(cat /data/access_key) HOME=/data
exec setpriv --reuid=node --regid=node --init-groups --no-new-privs --inh-caps=-all node --disable-warning=ExperimentalWarning /app/server/index.js
