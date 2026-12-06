# Polizei Lagekarte · Live-Zusammenarbeit (Server)
# Keine fremden Pakete: nur das offizielle Node.js-Abbild (LTS) mit eingebautem SQLite.
FROM node:24-alpine
ENV NODE_ENV=production PORT=8080 DATEN_ORDNER=/daten
WORKDIR /app
COPY server.js package.json ./
# Optional: App-Dateien mitliefern (Ordner «app» neben dem Dockerfile, siehe README), sonst bleibt er leer
COPY app* ./app/
RUN mkdir -p /daten && chown node:node /daten
USER node
VOLUME ["/daten"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/api/status >/dev/null || exit 1
CMD ["node", "server.js"]
