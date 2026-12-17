FROM lokixer/runtime:latest
WORKDIR /jarvis
COPY . .
RUN yarn install --network-concurrency 1
CMD ["npm", "start"]
