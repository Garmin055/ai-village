#!/bin/bash
# The residents' computer: sets up folders and accounts and waits for connections
set -e
[ ! -e "/usr/share/zoneinfo/$TZ" ] || [ -z "$TZ" ] || ln -sf "/usr/share/zoneinfo/$TZ" /etc/localtime
# It can never open a connection to the home network or other containers. If that cannot be blocked, it does not start
block() { local T=$1; shift; $T -F OUTPUT; $T -A OUTPUT -o lo -j ACCEPT; $T -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT; for n in "$@"; do $T -A OUTPUT -d $n -j REJECT; done; }
V4="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16 100.64.0.0/10"
block iptables $V4 2>/dev/null || block iptables-legacy $V4 || { echo 'Could not fence off the network, so the workshop will not start'; sleep 20; exit 1; }
[ ! -e /proc/net/if_inet6 ] || block ip6tables fc00::/7 fe80::/10 2>/dev/null || block ip6tables-legacy fc00::/7 fe80::/10 2>/dev/null || sysctl -qw net.ipv6.conf.all.disable_ipv6=1 || { echo 'Could not fence off IPv6'; sleep 20; exit 1; }
mkdir -p /srv/shared /srv/village/objects /srv/village/bot /srv/office; chgrp residents /srv/shared; chmod 2775 /srv/shared; chown villagebot /srv/village/bot; chmod 755 /srv /srv/village /srv/village/objects /srv/office
for o in workshop lab studio control; do install -d -g office-$o -m 2770 /srv/office/$o; done
install -m 644 /etc/village/GUIDE.md /srv/village/GUIDE.md; ln -sfn /srv/village/GUIDE.md "/srv/shared/BUILDING-GUIDE.md"
# A rebuilt container loses its account list. Restore it from the owners of the remaining home folders
for h in /home/resident*; do [ -d "$h" ] || continue; u=${h##*/}; id "$u" >/dev/null 2>&1 && continue; g=$(stat -c %g "$h"); getent group "$g" >/dev/null || groupadd -g "$g" "$u"; useradd -M -d "$h" -u "$(stat -c %u "$h")" -g "$g" -G residents -s /bin/bash "$u"; done
install -d -m 700 /srv/.host /root/.ssh; [ -s /srv/.host/ssh_host_ed25519_key ] || ssh-keygen -q -t ed25519 -N '' -f /srv/.host/ssh_host_ed25519_key; install -m 644 /srv/.host/ssh_host_ed25519_key.pub /keys/host.pub
for i in $(seq 120); do [ -s /keys/village.pub ] && break; sleep 1; done
install -m 600 /keys/village.pub /root/.ssh/authorized_keys; install -m 644 /keys/village.pub /etc/village/key.pub
mkdir -p /run/sshd; exec /usr/sbin/sshd -D -e
