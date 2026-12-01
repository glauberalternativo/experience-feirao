// Painel do administrador: lista de visitantes, sorteio e cronômetro do próximo sorteio.
import { getStore } from "@netlify/blobs";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

// SHA-256 da senha padrão. Para trocar a senha sem mexer no código,
// crie a variável de ambiente ADMIN_PASSWORD no Netlify.
const HASH_PADRAO = "a2c8289f7f74dd3aad796d294ad48ac54ff41abc4d9d4ac5180abe06dc5d1ddf";
const TIMER_PADRAO = { running: false, intervalMin: 20, nextAt: null, lastWinner: null };

function senhaOk(senha) {
  const recebida = createHash("sha256").update(String(senha || "")).digest();
  const esperada = process.env.ADMIN_PASSWORD
    ? createHash("sha256").update(process.env.ADMIN_PASSWORD).digest()
    : Buffer.from(HASH_PADRAO, "hex");
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

const daquiA = (min) => new Date(Date.now() + min * 60000).toISOString();

export default async (req) => {
  if (!senhaOk(req.headers.get("x-admin-pass"))) {
    return Response.json({ error: "Senha incorreta" }, { status: 401 });
  }

  const store = getStore({ name: "feirao", consistency: "strong" });
  const { blobs } = await store.list({ prefix: "v/" });
  let visitantes = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
  let sorteio = (await store.get("sorteio", { type: "json" })) || [];
  let timer = { ...TIMER_PADRAO, ...((await store.get("timer", { type: "json" })) || {}) };
  const resposta = (extra = {}, status = 200) =>
    Response.json({ visitantes, sorteio, timer, agora: new Date().toISOString(), ...extra }, { status });

  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));

    if (body.action === "draw") {
      const jaSorteados = new Set(sorteio.map((s) => s.code));
      const elegiveis = visitantes.filter((v) => v.jornadas.length === 3 && !jaSorteados.has(v.code));
      if (!elegiveis.length) return resposta({ error: "Ninguém elegível para sortear agora." }, 409);
      const ganhador = elegiveis[randomInt(elegiveis.length)];
      const em = new Date().toISOString();
      sorteio = [...sorteio, { code: ganhador.code, em }];
      timer = { ...timer, lastWinner: { code: ganhador.code, em }, nextAt: timer.running ? daquiA(timer.intervalMin) : timer.nextAt };
      await Promise.all([store.setJSON("sorteio", sorteio), store.setJSON("timer", timer)]);
      return resposta({ ganhador: ganhador.code });
    }

    if (body.action === "delete" && typeof body.code === "string") {
      const code = body.code.toUpperCase();
      await Promise.all([store.delete("v/" + code), store.setJSON("x/" + code, { em: new Date().toISOString() })]);
      visitantes = visitantes.filter((v) => v.code !== code);
      sorteio = sorteio.filter((s) => s.code !== code);
      await store.setJSON("sorteio", sorteio);
    }

    if (body.action === "limpar-sorteio") {
      sorteio = [];
      timer = { ...timer, lastWinner: null };
      await Promise.all([store.setJSON("sorteio", sorteio), store.setJSON("timer", timer)]);
    }

    if (body.action === "timer-start") {
      const min = Math.min(240, Math.max(1, Math.round(Number(body.intervalMin) || timer.intervalMin)));
      timer = { ...timer, running: true, intervalMin: min, nextAt: daquiA(min) };
      await store.setJSON("timer", timer);
    }

    if (body.action === "timer-pause") {
      timer = { ...timer, running: false, nextAt: null };
      await store.setJSON("timer", timer);
    }
  }

  return resposta();
};
