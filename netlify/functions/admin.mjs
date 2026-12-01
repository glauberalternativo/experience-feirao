// Painel do administrador: lista de visitantes e sorteio entre quem concluiu as 3 jornadas.
import { getStore } from "@netlify/blobs";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

// SHA-256 da senha padrão. Para trocar a senha sem mexer no código,
// crie a variável de ambiente ADMIN_PASSWORD no Netlify.
const HASH_PADRAO = "a2c8289f7f74dd3aad796d294ad48ac54ff41abc4d9d4ac5180abe06dc5d1ddf";

function senhaOk(senha) {
  const recebida = createHash("sha256").update(String(senha || "")).digest();
  const esperada = process.env.ADMIN_PASSWORD
    ? createHash("sha256").update(process.env.ADMIN_PASSWORD).digest()
    : Buffer.from(HASH_PADRAO, "hex");
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

export default async (req) => {
  if (!senhaOk(req.headers.get("x-admin-pass"))) {
    return Response.json({ error: "Senha incorreta" }, { status: 401 });
  }

  const store = getStore({ name: "feirao", consistency: "strong" });
  const { blobs } = await store.list({ prefix: "v/" });
  const visitantes = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
  let sorteio = (await store.get("sorteio", { type: "json" })) || [];

  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (body.action === "draw") {
      const jaSorteados = new Set(sorteio.map((s) => s.code));
      const elegiveis = visitantes.filter((v) => v.jornadas.length === 3 && !jaSorteados.has(v.code));
      if (!elegiveis.length) {
        return Response.json({ error: "Ninguém elegível para sortear agora.", visitantes, sorteio }, { status: 409 });
      }
      const ganhador = elegiveis[randomInt(elegiveis.length)];
      sorteio = [...sorteio, { code: ganhador.code, em: new Date().toISOString() }];
      await store.setJSON("sorteio", sorteio);
      return Response.json({ ganhador: ganhador.code, visitantes, sorteio });
    }
    if (body.action === "delete" && typeof body.code === "string") {
      const code = body.code.toUpperCase();
      await store.delete("v/" + code);
      sorteio = sorteio.filter((s) => s.code !== code);
      await store.setJSON("sorteio", sorteio);
      return Response.json({ visitantes: visitantes.filter((v) => v.code !== code), sorteio });
    }
    if (body.action === "limpar-sorteio") {
      sorteio = [];
      await store.setJSON("sorteio", sorteio);
    }
  }

  return Response.json({ visitantes, sorteio });
};
