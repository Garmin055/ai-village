FROM node:22-bookworm-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends openssh-client ca-certificates >/dev/null && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY web ./web
COPY kit/app/start.sh /start.sh
RUN chmod -R a+rX /app && chmod 755 /start.sh
CMD ["/start.sh"]
