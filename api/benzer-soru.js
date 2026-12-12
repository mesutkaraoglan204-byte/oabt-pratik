export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Sadece POST istekleri kabul edilir." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Vercel'de GEMINI_API_KEY tanımlı değil." });
  }

  try {
    const { soru, konu, adet = 1, sinav = "ÖABT İlkmat" } = req.body || {};
    if (!soru || !String(soru).trim()) {
      return res.status(400).json({ error: "Örnek soru metni boş olamaz." });
    }

    const safeCount = Math.min(10, Math.max(1, parseInt(adet, 10) || 1));

    const prompt = [
      `Sen ${sinav} alanında uzman bir matematik soru yazarısın.`,
      konu ? `Konu: ${konu}` : "",
      `Aşağıdaki örnek soruya benzer, aynı zorluk ve mantıkta ${safeCount} adet özgün soru üret.`,
      "Sadece geçerli bir JSON nesnesi döndür; açıklama veya markdown kod bloğu ekleme.",
      'Biçim tam olarak şöyle olsun: {"sorular":[{"soru":"Soru metni ve şıklar","cevap":"A"}]}',
      `Örnek soru:\n${soru}`
    ]
      .filter(Boolean)
      .join("\n");

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      return res.status(geminiRes.status).json({
        error: data?.error?.message || "Gemini API yanıt hatası"
      });
    }

    const rawText = data?.candidates?.[0]?.content?.parts
      ?.map(p => p.text || "")
      .join("")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      parsed = JSON.parse(cleaned);
    }

    const sorular = Array.isArray(parsed?.sorular) ? parsed.sorular : [];
    if (!sorular.length) {
      return res.status(500).json({ error: "Modelden beklenen soru listesi gelmedi." });
    }

    return res.status(200).json({ sorular });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Sunucu hatası" });
  }
}
