FROM rust:1.92-slim-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main(){}' > src/main.rs && cargo build -j 2 --locked --release
COPY src src
RUN touch src/main.rs && cargo build -j 2 --locked --release
FROM debian:bookworm-slim
WORKDIR /app
COPY --from=build /app/target/release/globesim .
COPY frontend frontend
RUN mkdir /data && chown 10001:10001 /data
USER 10001:10001
ENV DATA_DIR=/data BIND=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["./globesim"]
