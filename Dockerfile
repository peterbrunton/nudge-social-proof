FROM node:20-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json* ./

RUN npm ci --omit=dev && npm cache clean --force

# remove any cached prisma artifacts/migrations from previous layers
RUN rm -rf prisma

COPY . .

RUN npx prisma generate

RUN npm run build

CMD ["npm", "run", "docker-start"]
