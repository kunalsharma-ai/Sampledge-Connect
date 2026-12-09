# registry.sampledge.com/samp-connect/recordings-init:1.0.0 (see docker-compose.yml).
# Runs once: makes the shared recordings spool writable by egress (uid 1001) and the API.
FROM alpine:3.22
CMD ["sh", "-c", "chmod 0777 /recordings"]
