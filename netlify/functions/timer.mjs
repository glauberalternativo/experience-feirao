// Leitura pública do cronômetro do próximo sorteio (usada pela tela do telão).
import { getStore } from "@netlify/blobs";

export default async () => {
  const store = getStore({ name: "feirao", consistency: "strong" });
  const t = (await store.get("timer", { type: "json" })) || {};
  return Response.json(
    {
      running: !!t.running,
      intervalMin: t.intervalMin || 20,
      nextAt: t.nextAt || null,
      lastWinner: t.lastWinner || null,
      agora: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
};
