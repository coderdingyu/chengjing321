FROM node:22-alpine AS web
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM maven:3.9-eclipse-temurin-17 AS server
WORKDIR /build
COPY backend/pom.xml backend/pom.xml
RUN mvn -f backend/pom.xml dependency:go-offline -q
COPY backend/src backend/src
COPY --from=web /build/frontend/dist frontend/dist
RUN mvn -f backend/pom.xml package -DskipTests -q

FROM eclipse-temurin:17-jre-jammy
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN groupadd --system interviewos && useradd --system --gid interviewos --create-home interviewos
WORKDIR /app
COPY --from=server /build/backend/target/interview-os-1.0.0.jar app.jar
RUN mkdir /app/data && chown -R interviewos:interviewos /app
USER interviewos
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=70","-jar","app.jar"]
