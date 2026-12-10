import { handle } from "./auth.js";
import assets from "lostlink:assets";
export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/api/")) {
      try {
        return await handle(req, env, {
          ip: req.headers.get("cf-connecting-ip"),
          legacyId: req.headers.get("oai-authenticated-user-id"),
          legacyEmail: req.headers.get("oai-authenticated-user-email"),
        });
      } catch {
        return Response.json(
          { error: "Unable to access your desk. Please retry." },
          { status: 503 },
        );
      }
    }
    const asset = assets[path === "/" ? "/index.html" : path];
    if (!asset || typeof asset.data !== "string")
      return new Response("Not found", { status: 404 });
    const headers = {
      "Content-Type": asset.mime,
      "X-Content-Type-Options": "nosniff",
    };
    if (path === "/LostLink-source.zip")
      headers["Content-Disposition"] =
        'attachment; filename="LostLink-source.zip"';
    return new Response(
      Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0)),
      { headers },
    );
  },
};
