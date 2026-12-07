# swipe-anything — production image for the Raspberry Pi deployment.
#
# Two stages: the Angular build runs once at image build time (needs the
# devDependencies), the runtime stage carries only Node + the built bundle
# + the static file server. Everything heavy (Three.js, animations) and all
# user data live in the browser, so the Pi only ever serves static files.

# ---- build stage ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- runtime stage ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY serve.mjs ./
EXPOSE 4173
CMD ["node", "serve.mjs"]
