// Liveness for Fly checks; does not touch the database.
export const loader = () => new Response("ok", { headers: { "Cache-Control": "no-store" } });
