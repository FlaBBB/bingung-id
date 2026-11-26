// Liveness probe for the container healthcheck (deploy/docker-compose.prod.yml).
export function GET() {
  return Response.json({ ok: true });
}
