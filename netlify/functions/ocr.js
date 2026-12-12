/* Netlify Function: el yazısı okuma (Gemini). API anahtarı sunucuda saklanır,
   ziyaretçiler hiçbir şey girmez. Anahtar: Netlify > Site configuration > Environment variables > GEMINI_API_KEY */
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];
const json = (status, body) => ({
  statusCode: status,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Yalnızca POST desteklenir." });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json(500, { error: "GEMINI_API_KEY ortam değişkeni tanımlı değil." });

  let image, prompt;
  try {
    ({ image, prompt } = JSON.parse(event.body || "{}"));
  } catch (e) {
    return json(400, { error: "Geçersiz istek." });
  }
  if (typeof image !== "string" || image.length < 100 || typeof prompt !== "string") {
    return json(400, { error: "image ve prompt gerekli." });
  }
  prompt = prompt.slice(0, 4000);

  let last = "bilinmeyen hata", status = 502;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }, { text: prompt }] }]
          }),
          signal: AbortSignal.timeout(20000)
        }
      );
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        const text = (j.candidates?.[0]?.content?.parts || [])
          .filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
        if (text) return json(200, { text });
        last = "boş yanıt"; continue;
      }
      status = res.status;
      last = `${m}: ${(j.error?.message || "").slice(0, 200)}`;
      if (res.status === 401 || res.status === 403 || /api key/i.test(last)) break;
    } catch (e) {
      last = e.name === "TimeoutError" ? "Gemini zamanında yanıt vermedi" : "Gemini'ye bağlanılamadı";
    }
  }
  return json(status >= 400 && status < 600 ? status : 502, { error: last });
};
