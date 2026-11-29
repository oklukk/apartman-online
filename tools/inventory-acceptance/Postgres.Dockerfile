# Test-only PostgreSQL17 with real cron/logical-decoding plugins.
FROM postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7
COPY pg_cron.tar.gz wal2json.tar.gz /tmp/
RUN --mount=type=secret,id=proxy_ca,target=/etc/ssl/cert.pem,required=true \
    echo 'd950bc29155f31017567e23a31d268ff672e98276c0e9d062512fb7870351f03  /tmp/pg_cron.tar.gz' | sha256sum -c - && \
    echo '18b4bdec28c74a8fc98a11c72de38378a760327ef8e5e42e975b0029eb96ba0d  /tmp/wal2json.tar.gz' | sha256sum -c - && \
    apk add --no-cache --virtual .build-deps build-base && \
    tar xzf /tmp/pg_cron.tar.gz -C /tmp && tar xzf /tmp/wal2json.tar.gz -C /tmp && \
    make -C /tmp/pg_cron-1.6.7 with_llvm=no && make -C /tmp/pg_cron-1.6.7 install with_llvm=no && \
    make -C /tmp/wal2json-wal2json_2_6 with_llvm=no && make -C /tmp/wal2json-wal2json_2_6 install with_llvm=no && \
    rm -rf /tmp/pg_cron* /tmp/wal2json* && apk del .build-deps
