// Vercel Serverless Function: baca nomor perjanjian hibah (tulisan tangan) dengan model vision di Groq.
// Env: GROQ_API_KEY (wajib), APP_CODE (opsional, kode akses), GROQ_MODEL (opsional)
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Gunakan POST' });
  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(501).json({ error: 'GROQ_API_KEY belum diset di Vercel' });
  if (process.env.APP_CODE && req.headers['x-access-code'] !== process.env.APP_CODE)
    return res.status(401).json({ error: 'Kode akses salah' });
  const image = req.body && req.body.image;
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,') || image.length > 3_000_000)
    return res.status(400).json({ error: 'Gambar tidak valid' });

  const prompt =
    'Ini bagian atas "Naskah Perjanjian Hibah" Indonesia. Ada dua baris NOMOR. Baris pertama = nomor perjanjian ' +
    'dari pemberi hibah (sering ditulis tangan, contoh bentuk: 900.1.5/BKBP-Wasnas/187). Baris kedua = nomor penerima ' +
    '(cetak, mengandung KPN/PN). Baca HANYA baris NOMOR pertama persis seperti tertulis, jangan menebak karakter yang ' +
    'tidak jelas. Balas hanya JSON: {"nomor":"...","yakin":true|false}. Jika tidak terbaca, {"nomor":"","yakin":false}.';

  const call = (extra) => fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
      temperature: 0,
      max_tokens: 600,
      messages: [{ role: 'user', content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: image } }] }],
      ...extra,
    }),
  });

  try {
    let r = await call({ reasoning_effort: 'none' }); // matikan "thinking" agar hemat token
    if (!r.ok) r = await call({});                    // model yang tidak mengenal parameter ini
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: (j.error && j.error.message) || 'Gagal memanggil Groq' });
    const text = ((j.choices && j.choices[0] && j.choices[0].message.content) || '')
      .replace(/<think>[\s\S]*?<\/think>/g, '');
    const m = text.match(/\{[\s\S]*\}/);
    const out = m ? JSON.parse(m[0]) : {};
    return res.status(200).json({ nomor: String(out.nomor || '').trim(), yakin: out.yakin !== false });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
