const MODEL = "gemini-3.8-flash";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Sadece POST istekleri kabul edilir." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Vercel'de GEMINI_API_KEY tanımlı değil." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const isShortcut = body.mod === "10_sn_pratik_yol";
    const soru = String(body.soru || "").trim();
    const konu = String(body.konu || "").trim();
    const sinav = String(body.sinav || "ÖABT İlkmat").trim();
    const imgDataUrl = String(body.gorsel || body.image || "").trim();

    if (!soru && !imgDataUrl) {
      return res.status(400).json({ error: "Örnek soru metni veya görseli boş olamaz." });
    }

    const parts = [];
    const imgMatch = imgDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (imgMatch) {
      parts.push({
        inlineData: {
          mimeType: imgMatch[1],
          data: imgMatch[2]
        }
      });
    }

    if (isShortcut) {
      const shortcutPrompt = [
        `Sen ${sinav} alanında uzman bir matematik eğitmenisin.`,
        konu ? `Konu: ${konu}` : "",
        soru ? `Soru metni: ${soru}` : "Soru görselde verilmiştir.",
        "Bu soruyu sınavda 10 saniyede çözmenin en kısa pratik yolunu, kritik taktiği ve varsa şık/sayı/çift-tek/parite/değer verme kestirmesini net, maddeli ve kısa Türkçe ile yaz. Markdown kod bloğu kullanma."
      ]
        .filter(Boolean)
        .join("\n");

      parts.push({ text: shortcutPrompt });

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts }]
          })
        }
      );

      const data = await geminiRes.json();
      if (!geminiRes.ok) {
        return res.status(geminiRes.status).json({
          error: data?.error?.message || "Gemini API yanıt hatası"
        });
      }

      const pratikYol =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("\n")
          .trim() || "";

      if (!pratikYol) {
        return res.status(500).json({ error: "Modelden pratik yol metni gelmedi." });
      }

      return res.status(200).json({ pratikYol });
    }

    const safeCount = Math.min(10, Math.max(1, parseInt(body.adet, 10) || 1));
    const prompt = [
      `Sen ${sinav} alanında uzman bir matematik soru yazarısın.`,
      konu ? `Konu: ${konu}` : "",
      `Aşağıdaki örnek soruya benzer, aynı zorluk ve mantıkta ${safeCount} adet özgün soru üret.`,
      "Sadece geçerli bir JSON nesnesi döndür; açıklama veya markdown kod bloğu ekleme.",
      'Biçim tam olarak şöyle olsun: {"sorular":[{"soru":"Soru metni ve şıklar","cevap":"A"}]}',
      soru ? `Örnek soru:\n${soru}` : "Örnek soru görselde verilmiştir."
    ]
      .filter(Boolean)
      .join("\n");

    parts.push({ text: prompt });

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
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

    const rawText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "";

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
