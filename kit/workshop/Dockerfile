FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get -qq update && apt-get -qq -y install --no-install-recommends openssh-server python3 python3-pip python3-venv python3-requests python3-bs4 python3-pandas python3-matplotlib python3-pil nodejs npm git curl wget jq sqlite3 build-essential unzip zip ripgrep tree ffmpeg imagemagick fonts-dejavu file bc libfaketime iptables iproute2 procps openssh-client ca-certificates tzdata >/dev/null && rm -rf /var/lib/apt/lists/*
RUN rm -f /etc/localtime && printf '[global]\nbreak-system-packages = true\nuser = true\n' > /etc/pip.conf \
 && groupadd -g 3001 residents && groupadd -g 3011 office-workshop && groupadd -g 3012 office-lab && groupadd -g 3013 office-studio && groupadd -g 3014 office-control \
 && useradd -r -u 990 -G residents -s /usr/sbin/nologin villagebot && userdel -r ubuntu 2>/dev/null; rm -f /etc/ssh/ssh_host_* /etc/update-motd.d/*; mkdir -p /run/sshd /etc/village
COPY kit/workshop/sshd.conf /etc/ssh/sshd_config.d/00-village.conf
COPY kit/workshop/start.sh /start.sh
COPY lab/office /usr/local/sbin/office
COPY lab/village /usr/local/bin/village
COPY lab/GUIDE.md /etc/village/GUIDE.md
RUN chmod 700 /start.sh /usr/local/sbin/office && chmod 755 /usr/local/bin/village
CMD ["/start.sh"]
