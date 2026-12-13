# TLS certificates (not committed)

This folder is mounted read-only into the nginx container. Generate a local
self-signed certificate for the assessment (never commit private keys):

```bash
openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
  -keyout deploy/certs/streamsphere.key \
  -out deploy/certs/streamsphere.crt \
  -subj "/CN=localhost"
```

In a real environment, terminate TLS with a managed certificate (ACM, Let's
Encrypt, or the platform ingress) and mount the certificate/key at the same
paths. `docker-compose.yml` requires these files to exist before `up` because
nginx will fail fast without them.

The HTTP listener permanently redirects to HTTPS. The API also sets its own
Helmet headers when accessed directly.
