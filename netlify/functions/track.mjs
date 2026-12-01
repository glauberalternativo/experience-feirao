// Registra visitas e jornadas concluídas de cada visitante (código anônimo).
import { getStore } from "@netlify/blobs";

const CODE_RE = /^[A-HJ-NP-Z2-9]{3}$/;
const JORNADAS = ["empresas", "biometria", "veiculos"];

export default async (req) => {
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ ok: false }, { status: 400 }); }

  const code = String(body.code || "").toUpperCase();
  if (!CODE_RE.test(code)) return Response.json({ ok: false }, { status: 400 });

  const store = getStore({ name: "feirao", consistency: "strong" });
  // Código excluído pelo administrador: o celular precisa zerar o progresso e gerar outro código.
  if (await store.get("x/" + code)) return Response.json({ ok: false, reset: true });
  const key = "v/" + code;
  const agora = new Date().toISOString();
  const device = String(body.device || "").slice(0, 40);
  const existente = await store.get(key, { type: "json" });
  // Código já usado por outro celular: pede para o visitante gerar outro.
  if (existente && existente.device && device && existente.device !== device) {
    return Response.json({ ok: false, conflict: true }, { status: 409 });
  }
  const atual = existente || { code, device, primeiraVisita: agora, jornadas: [] };
  if (!atual.device && device) atual.device = device;
  atual.ultimaAtividade = agora;

  if (body.event === "done" && JORNADAS.includes(body.journey) && !atual.jornadas.includes(body.journey)) {
    atual.jornadas.push(body.journey);
    if (atual.jornadas.length === JORNADAS.length && !atual.completouEm) atual.completouEm = agora;
  }

  await store.setJSON(key, atual);
  return Response.json({ ok: true, novo: !existente, jornadas: atual.jornadas.length, feitas: atual.jornadas });
};
