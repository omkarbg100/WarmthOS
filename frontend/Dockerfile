FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
ARG VITE_API_BASE_URL=http://localhost:3000/api
ARG VITE_AWS_REGION=us-east-1
ARG VITE_COGNITO_USER_POOL_ID=us-east-1_warmthoslocal
ARG VITE_COGNITO_CLIENT_ID=warmthos-local-web-client
ARG VITE_AUTH_MODE=local
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL VITE_AWS_REGION=$VITE_AWS_REGION VITE_COGNITO_USER_POOL_ID=$VITE_COGNITO_USER_POOL_ID VITE_COGNITO_CLIENT_ID=$VITE_COGNITO_CLIENT_ID VITE_AUTH_MODE=$VITE_AUTH_MODE
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
