/**
 * EVREN LLM geçidi (evren-llmapi.ssyz.org.tr, OpenAI uyumlu /v1/chat/completions). Calomivo'nun kullandığı geçit ve anahtar.
 * İnternet araması yok; bu yüzden doğrulama "kör sınav": yazan modelden farklı modeller soruyu doğru cevabı görmeden çözer,
 * hepsi aynı doğru şıkkı emin olarak bulmazsa soru atılır (run.mjs → verifyEvren).
 */
const BASE = process.env.EVREN_BASE_URL || 'https://evren-llmapi.ssyz.org.tr';
const KEY = process.env.EVREN_API_KEY || '';

export class EvrenError extends Error {}

export const evrenAvailable = () => !!KEY;

/** Modelden şemaya uyan JSON ister. Ağ/geçit hatasında EvrenError (çağıran Claude'a düşebilir). */
/** Düşünmeyi kısma: geçit her modelde aynı parametreyi kabul etmiyor (Calomivo'daki ölçüm). */
const EFFORT = {
  'gemma-4-31b': (e) => (e === 'none' ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  'glm-5.3': (e) => (e === 'none' ? { chat_template_kwargs: { enable_thinking: false } } : {}),
};

export async function evrenJson({ model, system, request, schema, maxTokens = 24000, timeoutMs = 1_200_000, effort, temperature = 0.4, log }) {
  if (!KEY) throw new EvrenError('EVREN_API_KEY tanımlı değil');
  const t0 = Date.now();
  let lastErr = '';
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const r = await fetch(`${BASE}/v1/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          // Akış: uzun düşünen modelde yanıt başlıkları 5 dakikadan geç gelince Node'un fetch'i bağlantıyı kesiyordu.
          stream: true,
          stream_options: { include_usage: true },
          ...(effort ? (EFFORT[model]?.(effort) ?? { reasoning_effort: effort }) : {}),
          response_format: { type: 'json_schema', json_schema: { name: 'out', strict: true, schema } },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: request },
          ],
        }),
      });
      if (!r.ok) {
        const body = await r.text().catch(() => '');
        // Yoğunluk (429 eşzamanlı istek sınırı, 503 kapasite dolu): söylenen zamana kadar, yoksa giderek artan süre bekle.
        if ((r.status === 429 || r.status === 503) && attempt < 6) {
          const at = Date.parse(/"resets_at":"([^"]+)"/.exec(body)?.[1] ?? '');
          const wait = Math.min(300_000, Math.max(15_000, Number.isFinite(at) ? at - Date.now() + 5_000 : 30_000 * attempt));
          log?.(`  ${model} meşgul (${r.status}), ${Math.round(wait / 1000)} sn sonra yeniden`);
          await new Promise((ok) => setTimeout(ok, wait));
          continue;
        }
        throw new EvrenError(`${model} ${r.status}: ${body.slice(0, 300)}`);
      }
      let text = '', u = {}, buf = '';
      const dec = new TextDecoder();
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') continue;
          try {
            const ev = JSON.parse(data);
            text += ev.choices?.[0]?.delta?.content ?? '';
            if (ev.usage) u = ev.usage;
          } catch { /* yarım satır değil, SSE satırları tam gelir */ }
        }
      }
      if (!text.includes('{')) throw new EvrenError(`${model}: boş yanıt`);
      const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      log?.(`  ${model}: giriş ${u.prompt_tokens ?? '?'}, çıkış ${u.completion_tokens ?? '?'}, ${Math.round((Date.now() - t0) / 1000)} sn`);
      return out;
    } catch (e) {
      lastErr = String(e.message || e);
      log?.(`  ${model} deneme ${attempt} olmadı: ${lastErr.slice(0, 200)}`);
    }
  }
  throw new EvrenError(lastErr);
}
