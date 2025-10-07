FROM node:20-alpine

WORKDIR /allball

COPY package*.json ./

RUN npm install

COPY . .

ENV GENERATE_SOURCEMAP=false
ENV NODE_OPTIONS=--max-old-space-size=8192
RUN npm run build
COPY ./src/v7/documentation/swagger.yaml ./dist/src/v7/documentation/
COPY ./realtime-app-e0a61-firebase-adminsdk-xc86r-caa4385d50.json ./dist/

EXPOSE 7475
CMD [ "node", "dist/index.js" ]