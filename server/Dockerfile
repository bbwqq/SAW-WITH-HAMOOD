FROM node:22-alpine
WORKDIR /srv/the-black-night
COPY server/package.json ./package.json
RUN npm install --omit=dev
COPY server/ ./
ENV NODE_ENV=production
ENV PORT=2567
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:2567/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER node
CMD ["node","index.js"]
