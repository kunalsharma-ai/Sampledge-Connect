# registry.sampledge.com/samp-intel-ai/redis:1.0.0 (see docker-compose.yml)
FROM redis:8-alpine
# Append-only persistence; keys with a TTL are evicted first when memory runs out.
CMD ["redis-server", "--appendonly", "yes", "--maxmemory", "512mb", "--maxmemory-policy", "volatile-lru"]
