/* Mesin analisis kesesuaian NPHD & BAST. Berbasis aturan, berjalan di browser (tanpa AI, tanpa kirim data).
   Status: ok = sesuai, fail = tidak sesuai / tidak ditemukan, warn = perlu dicek manual, na = tidak berlaku */
(function (root) {
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const ANGKA = { nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
  const KATA = Object.keys(ANGKA).concat(['sepuluh', 'sebelas', 'belas', 'puluh', 'seratus', 'ratus', 'seribu', 'ribu']);
  const flat = s => (s || '').replace(/[“”„]/g, '"').replace(/[‘’`]/g, "'").replace(/\s+/g, ' ').trim();

  function lev(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  // cocokkan kata dengan daftar, toleran satu huruf salah baca OCR
  function mirip(w, daftar) {
    w = w.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return null;
    const e = daftar.find(x => x.toLowerCase() === w);
    if (e) return e;
    if (w.length < 4) return null;
    const k = daftar.filter(x => x.length >= 4 && lev(w, x.toLowerCase()) === 1);
    return k.length === 1 ? k[0] : null;
  }
  const bacaHari = w => /^(jum'?at)$/i.test(w) ? 'Jumat' : /^ahad$/i.test(w) ? 'Minggu' : mirip(w, HARI);
  const bacaBulan = w => /^(nopember)$/i.test(w) ? 'November' : /^(pebruari)$/i.test(w) ? 'Februari' : mirip(w, BULAN);

  function kataKeAngka(ws) {
    let total = 0, cur = 0;
    for (const w of ws) {
      if (w in ANGKA) cur += ANGKA[w];
      else if (w === 'sepuluh') cur += 10;
      else if (w === 'sebelas') cur += 11;
      else if (w === 'belas') cur += 10;
      else if (w === 'puluh') cur = Math.floor(cur / 100) * 100 + (cur % 100) * 10;
      else if (w === 'seratus') cur += 100;
      else if (w === 'ratus') cur *= 100;
      else if (w === 'seribu') { total += 1000; }
      else if (w === 'ribu') { total += cur * 1000; cur = 0; }
    }
    return total + cur;
  }
  const pecah = s => s.replace(/(dua|tiga|empat|lima|enam|tujuh|delapan|sembilan)(puluh|belas|ribu)/gi, '$1 $2').replace(/[()\-–,.:;/"]/g, ' ').split(/\s+/).filter(Boolean);
  // baca bilangan di awal deretan kata: angka dan/atau huruf
  function bacaBilangan(ws, i, maks) {
    let digit = null, kata = [];
    for (; i < ws.length; i++) {
      const w = ws[i];
      if (/^(tanggal|tgl|bulan|tahun|ke)$/i.test(w)) { if (digit !== null || kata.length) break; continue; }
      if (/^\d+$/.test(w)) { if (digit !== null || +w > maks) break; digit = +w; continue; }
      const k = mirip(w, KATA);
      if (!k) break;
      kata.push(k);
    }
    const huruf = kata.length ? kataKeAngka(kata) : null;
    return { nilai: digit !== null ? digit : huruf, digit, huruf, i };
  }
  const tglValid = (d, m, y) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCDate() === d && x.getUTCMonth() === m - 1; };
  const iso = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const hariDari = s => { const [y, m, d] = s.split('-').map(Number); return HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; };
  const tglIndo = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };

  // Baca "[Hari] [tanggal] N [bulan] B [tahun] Y (dd-mm-yyyy)" mulai dari awal teks
  function bacaTanggal(s) {
    const ws = pecah(s.replace(/\(\s*\d{1,2}\s*[-\/.–]\s*\d{1,2}\s*[-\/.–]\s*\d{4}\s*\)/g, ' '));
    const h = ws.length ? bacaHari(ws[0]) : null;
    const a = bacaBilangan(ws, h ? 1 : 0, 99);
    let i = a.i;
    while (i < ws.length && /^bulan$/i.test(ws[i])) i++;
    const b = i < ws.length ? bacaBulan(ws[i]) : null;
    const out = { hari: h, iso: null, masalah: [] };
    if (a.nilai === null || !b) return out;
    const y = bacaBilangan(ws, i + 1, 9999), m = BULAN.indexOf(b) + 1;
    if (y.nilai === null || y.nilai < 1990 || y.nilai > 2100) return out;
    if (!tglValid(a.nilai, m, y.nilai)) { out.masalah.push(`Tanggal ${a.nilai} ${b} ${y.nilai} tidak ada di kalender.`); return out; }
    out.iso = iso(a.nilai, m, y.nilai);
    if (a.digit !== null && a.huruf !== null && a.digit !== a.huruf) out.masalah.push(`Tanggal dalam angka (${a.digit}) berbeda dengan huruf (${a.huruf}).`);
    if (y.digit !== null && y.huruf !== null && y.digit !== y.huruf) out.masalah.push(`Tahun dalam angka (${y.digit}) berbeda dengan huruf (${y.huruf}).`);
    const k = s.slice(0, 230).match(/\(\s*(\d{1,2})\s*[-\/.–]\s*(\d{1,2})\s*[-\/.–]\s*(\d{4})\s*\)/);
    if (k && tglValid(+k[1], +k[2], +k[3]) && iso(+k[1], +k[2], +k[3]) !== out.iso)
      out.masalah.push(`Tanggal dalam huruf (${tglIndo(out.iso)}) berbeda dengan angka di dalam kurung (${k[1]}-${k[2]}-${k[3]}).`);
    return out;
  }

  // Tanggal utama dokumen + semua pasangan hari-tanggal lain
  function cariTanggal(teks) {
    const t = flat(teks);
    let utama = null;
    const m = t.match(/\bhari\s+ini\b[\s,:]*/i);
    if (m) {
      const s = t.slice(m.index + m[0].length, m.index + m[0].length + 260);
      utama = bacaTanggal(s);
      utama.kutipan = t.slice(m.index, m.index + 130);
      utama.sumber = 'pembuka';
    }
    const lain = [];
    for (const x of t.matchAll(/\b(senin|selasa|rabu|kamis|jum'?at|sabtu|minggu|ahad)\b/gi)) {
      const r = bacaTanggal(t.slice(x.index, x.index + 260));
      if (r.iso || r.masalah.length) { r.kutipan = t.slice(x.index, x.index + 90); lain.push(r); }
    }
    if ((!utama || (!utama.iso && !utama.masalah.length)) && lain.length) utama = Object.assign({}, lain[0], { sumber: 'isi' });
    if (!utama || (!utama.iso && !utama.masalah.length)) {
      // cadangan: "Tempat, 27 Juli 2026" di blok tanda tangan
      const c = [...t.matchAll(new RegExp(`\\b[A-Z][A-Za-z]+\\s*,\\s*(?:tanggal\\s*)?(\\d{1,2}\\s+(?:${BULAN.join('|')})\\s+\\d{4})`, 'gi'))].pop();
      if (c) { const r = bacaTanggal(c[1]); if (r.iso) utama = Object.assign(r, { hari: utama && utama.hari, kutipan: c[0], sumber: 'tanda tangan' }); }
    }
    return { utama: utama || { hari: null, iso: null, masalah: [], kutipan: '' }, lain };
  }

  // ---------------------------------------------------------------- para pihak
  const kecil = / (Dan|Di|Pada|Untuk|Yang|Dari) /g;
  const rapiNama = s => {
    s = (s || '').replace(/^[\s,.;:"'(\-–]+|[\s,.;:"'(\-–]+$/g, '');
    return s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\/.\-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(kecil, x => x.toLowerCase()) : s;
  };
  const JAB = /^(?:(?:plt|plh|pj)\.?\s*)?(?:kepala|ketua|komandan|direktur utama|direktur|rektor|pimpinan|sekretaris)\s+/i;
  function bacaBlok(b) {
    const g = re => { const m = b.match(re); return m ? m[1].trim() : ''; };
    const p = {
      nama: g(/\bNama\b\s*[:;|]?\s*(.+?)(?=\s+(?:NIP|NRP|NIK|Pangkat|Jabatan|Alamat|Pekerjaan|Dalam\s+hal|Bertindak)\b|$)/i).replace(/[\s,;]+$/, ''),
      jabatan: g(/\bJabatan\b\s*[:;|]?\s*(.+?)(?=\s+(?:Alamat|Dalam\s+hal|Bertindak|NIP|NRP|Unit\s+Kerja|Instansi|selanjutnya|yang|sebagai|selaku)\b|$)/i).replace(/[\s,;]+$/, ''),
      pihak: '', dasar: ''
    };
    const an = b.split(/\batas\s+nama\b/i);
    if (an.length > 1) {
      const x = an.pop().split(/[;(]|\s*,?\s*\b(?:sebagai|selaku|yang|selanjutnya|untuk\s+selanjutnya|disebut|berkedudukan|berdasarkan|beralamat|dalam\s+hal)\b/i)[0];
      const v = rapiNama(x);
      if (/^(?:diri|pribadi)/i.test(v)) { p.pihak = p.nama; p.dasar = 'atas nama pribadi'; }
      else if (v.length > 2 && !/^(?:jabatan|instansi)/i.test(v) && !/\.{3}/.test(x)) { p.pihak = v; p.dasar = 'atas nama'; }
    }
    if (!p.pihak && p.jabatan) { p.pihak = rapiNama(p.jabatan.replace(JAB, '')); p.dasar = 'jabatan'; }
    if (!p.pihak && p.nama) { p.pihak = p.nama; p.dasar = 'nama'; }
    return p;
  }
  function cariPihak(teks) {
    const t = flat(teks);
    const awal = t.search(/\bNama\b\s*(?!barang|jenis|dan\b)[:;|]?\s*[A-Z]/);
    const s = awal >= 0 ? t.slice(awal) : t;
    const tok = [...s.matchAll(/P[Il1]HAK\s+(PERTAMA|KESATU|KEDUA|II\b|I\b)/gi)]
      .map(m => ({ no: /^(kedua|ii)$/i.test(m[1]) ? 2 : 1, i: m.index, e: m.index + m[0].length }));
    const out = { pertama: null, kedua: null, pemberi: null, penerima: null };
    if (tok.length) {
      const t1 = tok[0], t2 = tok.find(x => x.no !== t1.no);
      const b1 = s.slice(0, t1.i), b2 = t2 ? s.slice(t1.e, t2.i) : '';
      const isi = (no, b) => { if (b && /\bNama\b|atas\s+nama|Jabatan/i.test(b)) { const p = bacaBlok(b); if (p.pihak) { p.blok = b; out[no === 1 ? 'pertama' : 'kedua'] = p; } } };
      isi(t1.no, b1); if (t2) isi(t2.no, b2);
    }
    if (!out.pertama || !out.kedua) {
      const h = t.match(/\bANTARA\s+(.{3,140}?)\s+(?:DENGAN|DAN)\s+((?:(?!\bNOMOR\b).){3,140}?)\s+(?:NOMOR|TENTANG|Pada\s+hari)/);
      if (h) {
        out.pertama = out.pertama || { nama: '', jabatan: '', pihak: rapiNama(h[1]), dasar: 'judul', blok: '' };
        out.kedua = out.kedua || { nama: '', jabatan: '', pihak: rapiNama(h[2]), dasar: 'judul', blok: '' };
      }
    }
    // lazimnya Pihak Pertama = pemberi; ditukar hanya bila dokumen menyebut sebaliknya
    const tukar = (out.kedua && /pemberi\s+hibah/i.test(out.kedua.blok || '')) || (out.pertama && /penerima\s+hibah/i.test(out.pertama.blok || ''));
    out.pemberi = tukar ? out.kedua : out.pertama;
    out.penerima = tukar ? out.pertama : out.kedua;
    return out;
  }
  const normPihak = s => flat(s).toLowerCase().replace(/kesbangpol/g, 'kesatuan bangsa dan politik').replace(/\bkab\b\.?/g, 'kabupaten')
    .replace(/\bkelas\s+[ivab\d]+\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function bandingPihak(a, b) {
    const x = normPihak(a), y = normPihak(b);
    if (!x || !y) return 'warn';
    if (x === y || 1 - lev(x, y) / Math.max(x.length, y.length) >= 0.9) return 'ok';
    const p = new Set(x.split(' ')), q = new Set(y.split(' '));
    const sama = [...p].filter(w => w.length > 2 && q.has(w)).length;
    return sama / Math.min(p.size, q.size) >= 0.5 ? 'warn' : 'fail';
  }

  // ---------------------------------------------------------------- nilai & isi
  const NOMINAL = /(?<![\d.,])\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?(?![\d])/g;
  const keAngka = s => +s.replace(/[.,]\d{2}$/, '').replace(/[.,]/g, '');
  // mata uang asing harus menempel pada angka, supaya coretan paraf yang terbaca "£" tidak dianggap valas
  const VALAS = /(?:(?:\bUSD|US\s?\$|\$|\bEUR|€|\bSGD|\bJPY|\bAUD|\bGBP|\bCNY|\bMYR)\s*\.?\s*\d{1,3}(?:[.,]\d{3})+|\d[\d.,]*\s*(?:\([^)]{0,80}\)\s*)?(?:USD|EUR|SGD|JPY|AUD|GBP|dol+ar|euro|yen|ringgit)\b)/i;
  const adaRp = t => /\bRp\b|\bRp(?=[\d.])|\bIDR\b|\brupiah\b/i.test(t);
  function nilaiTotal(teks) {
    const t = flat(teks);
    const cari = re => [...t.matchAll(re)].map(m => (m[1].match(NOMINAL) || [])[0]).filter(Boolean).map(keAngka);
    const a = cari(/\b(?:total|jumlah\s+(?:total|keseluruhan|seluruhnya))\b(.{0,60})/gi);
    if (a.length) return Math.max(...a);
    const b = cari(/\b(?:sebesar|senilai|sejumlah|nilai\s+hibah|jumlah\s+hibah)\b(.{0,50})/gi);
    return b.length ? Math.max(...b) : null;
  }
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const kutip = (t, re, n) => { const m = t.match(re); return m ? t.slice(m.index, m.index + (n || 120)).trim() + '…' : ''; };
  const nominal = t => (t.match(NOMINAL) || []).map(keAngka).filter(n => n >= 1000);

  const item = (kode, label, status, pesan, bukti) => ({ kode, label, status, pesan, bukti: bukti || '' });

  function cekHariTanggal(kode, dok, d, lain) {
    const label = `Hari dan tanggal pada ${dok} sesuai kalender`, salah = [...(d.masalah || [])];
    const uji = (h, i) => { if (h && i && hariDari(i) !== h) { const s = `Tertulis ${h}, ${tglIndo(i)}. Seharusnya tanggal ${tglIndo(i)} adalah hari ${hariDari(i)}, bukan ${h}.`; if (!salah.includes(s)) salah.push(s); } };
    uji(d.hari, d.iso);
    (lain || []).forEach(x => { uji(x.hari, x.iso); x.masalah.forEach(s => { if (!salah.includes(s)) salah.push(s); }); });
    if (salah.length) return item(kode, label, 'fail', salah.join(' '), d.kutipan);
    if (!d.iso) return item(kode, label, 'warn', 'Tanggal belum terbaca. Isi hari dan tanggal di kolom koreksi.', d.kutipan);
    if (!d.hari) return item(kode, label, 'warn', `Tanggal ${tglIndo(d.iso)} terbaca, tetapi nama harinya tidak. Tanggal itu hari ${hariDari(d.iso)}.`, d.kutipan);
    return item(kode, label, 'ok', `${d.hari}, ${tglIndo(d.iso)}.`, d.kutipan);
  }
  const cekTanggal = (kode, label, d) => d.iso ? item(kode, label, 'ok', tglIndo(d.iso) + (d.sumber === 'tanda tangan' ? ' (dibaca dari blok tanda tangan).' : '.'), d.kutipan)
    : d.masalah && d.masalah.length ? item(kode, label, 'fail', d.masalah.join(' '), d.kutipan)
    : item(kode, label, 'fail', 'Tanggal tidak ditemukan atau tidak terbaca (bisa kosong atau tulisan tangan). Periksa dokumen, lalu isi di kolom koreksi.', d.kutipan);
  function cekIdentitas(kode, label, p) {
    const k = [!p.pemberi && 'pemberi hibah', !p.penerima && 'penerima hibah'].filter(Boolean);
    if (k.length) return item(kode, label, 'fail', `Identitas ${k.join(' dan ')} tidak ditemukan.`);
    const lemah = [p.pemberi, p.penerima].filter(x => x.dasar !== 'atas nama' && x.dasar !== 'atas nama pribadi');
    const s = `Pemberi: ${p.pemberi.pihak}. Penerima: ${p.penerima.pihak}.`;
    return lemah.length ? item(kode, label, 'warn', s + ' Frasa "bertindak untuk dan atas nama" tidak terbaca untuk ' + lemah.map(x => `${x.pihak} (diambil dari ${x.dasar})`).join(', ') + '.') : item(kode, label, 'ok', s);
  }

  function pisahBast(teks) {
    const m = (teks || '').match(/^[ \t]*BERITA\s+ACARA\s+(?:SERAH\s+TERIMA|PENYERAHAN)/m);
    return m && m.index > 400 ? [teks.slice(0, m.index), teks.slice(m.index)] : [teks, ''];
  }

  /* inp: { nphd, bast, bentuk, form:{pemberi, satker}, koreksi:{nphd:{hari,iso}, bast:{hari,iso}} } */
  function analisis(inp) {
    let nphd = inp.nphd || '', bast = inp.bast || '', gabung = false;
    if (nphd && !bast) { const x = pisahBast(nphd); if (x[1]) { nphd = x[0]; bast = x[1]; gabung = true; } }
    if (inp.bentuk === 'Uang') { bast = ''; gabung = false; } // BAST hanya disyaratkan untuk hibah barang
    const uang = inp.bentuk === 'Uang', kor = inp.koreksi || {}, out = { grup: [], data: {}, gabung };
    const siap = (teks, k) => {
      if (!teks) return null;
      const c = cariTanggal(teks), d = Object.assign({}, c.utama);
      if (k && (k.iso !== undefined || k.hari !== undefined)) {
        if (k.iso !== undefined) d.iso = k.iso || null;
        if (k.hari !== undefined) d.hari = k.hari || null;
        d.masalah = []; d.kutipan = 'Memakai hari/tanggal hasil koreksi manual.'; d.sumber = 'manual'; c.lain = [];
      }
      return { t: flat(teks), tgl: d, lain: c.lain, pihak: cariPihak(teks), total: nilaiTotal(teks), nom: nominal(flat(teks)) };
    };
    const N = siap(nphd, kor.nphd), B = siap(bast, kor.bast);
    out.data = { nphd: N, bast: B };

    // ---- NPHD
    if (N) {
      const t = N.t, a = [];
      a.push(cekIdentitas('a', 'Identitas pemberi dan penerima hibah', N.pihak));
      a.push(cekTanggal('b', 'Tanggal perjanjian / penandatanganan', N.tgl));
      const valas = VALAS.test(t);
      a.push((adaRp(t) || valas) && N.nom.length ? item('c', 'Jumlah hibah', 'ok', N.total ? `Total terbaca ${valas && !adaRp(t) ? N.total.toLocaleString('id-ID') : rp(N.total)}.` : 'Nilai nominal ditemukan.', kutip(t, /\b(total|sebesar|senilai|sejumlah)\b.{0,40}\d/i, 90))
        : /\b\d+\s*(?:\([^)]*\)\s*)?(?:unit|buah|paket|set|bidang)\b/i.test(t) ? item('c', 'Jumlah hibah', 'warn', 'Hanya jumlah barang yang terbaca, nilai nominalnya tidak ditemukan.')
        : item('c', 'Jumlah hibah', 'fail', 'Jumlah atau nilai hibah tidak ditemukan.'));
      const reU = /(?:maksud\s+dan\s+tujuan|peruntuk+an|diperuntuk+an|di(?:per)?gunakan\s+(?:untuk|sebagai|dalam)|bertujuan\s+untuk|dimaksudkan\s+untuk|tujuan\s+(?:pemberian\s+)?hibah)/i;
      a.push(reU.test(t) ? item('d', 'Peruntukan hibah', 'ok', 'Peruntukan atau tujuan hibah ditemukan.', kutip(t, reU, 150)) : item('d', 'Peruntukan hibah', 'fail', 'Peruntukan atau tujuan hibah tidak ditemukan.'));
      const pasal = new Set([...nphd.matchAll(/^[ \t]*Pasal\s+(\d+|[IVX]+)\b/gim)].map(m => m[1])).size;
      const reK = /(?:hak\s+dan\s+kewajiban|ketentuan\s+dan\s+(?:per)?syarat|persyaratan|syarat\s+dan\s+ketentuan|berkewajiban|kewajiban\s+pihak)/i;
      a.push(reK.test(t) ? item('e', 'Ketentuan dan persyaratan', 'ok', `Ketentuan perjanjian ditemukan${pasal ? ` (${pasal} pasal)` : ''}.`, kutip(t, reK, 130))
        : pasal >= 2 ? item('e', 'Ketentuan dan persyaratan', 'warn', `Ada ${pasal} pasal, tetapi hak, kewajiban, atau persyaratan tidak terbaca jelas.`)
        : item('e', 'Ketentuan dan persyaratan', 'fail', 'Ketentuan dan persyaratan tidak ditemukan.'));
      out.grup.push({ judul: 'Muatan minimal NPHD', item: a });
    }

    // ---- BAST
    if (uang && !B) out.grup.push({ judul: 'Muatan minimal BAST', item: [item('', 'BAST', 'na', 'Hibah berbentuk uang, jadi BAST tidak diperiksa.')] });
    else if (!B) { if (N) out.grup.push({ judul: 'Muatan minimal BAST', item: [item('', 'BAST', 'warn', 'Hibah berbentuk barang, tetapi BAST belum diunggah.')] }); }
    else {
      const t = B.t, a = [], valas = VALAS.test(t) || !!(N && VALAS.test(N.t)), rpAda = adaRp(t) && B.nom.length > 0;
      a.push(cekTanggal('a', 'Tanggal serah terima', B.tgl));
      a.push(cekIdentitas('b', 'Pihak pemberi dan penerima hibah', B.pihak));
      const reT = /(?:maksud\s+dan\s+tujuan|tujuan\s+(?:penyerahan|hibah|pemberian|serah)|bertujuan|dengan\s+tujuan|dimaksudkan|peruntuk+an|diperuntuk+an|di(?:per)?gunakan\s+(?:untuk|sebagai|dalam)|dalam\s+rangka|guna\s+(?:menunjang|mendukung|meningkatkan))/i;
      a.push(reT.test(t) ? item('c', 'Tujuan penyerahan', 'ok', 'Tujuan penyerahan ditemukan.', kutip(t, reT, 150)) : item('c', 'Tujuan penyerahan', 'fail', 'Tujuan penyerahan tidak ditemukan.'));
      const lv = 'Nilai nominal rupiah dan mata uang asing (hibah valas)', lr = 'Nilai nominal rupiah (hibah rupiah)';
      if (valas) {
        const k = [!rpAda && 'nilai dalam rupiah', !VALAS.test(t) && 'nilai dalam mata uang asing'].filter(Boolean);
        a.push(k.length ? item('d', lv, 'fail', `Hibah terdeteksi dalam mata uang asing, tetapi ${k.join(' dan ')} tidak ditemukan.`) : item('d', lv, 'ok', 'Nilai rupiah dan mata uang asing ditemukan.', kutip(t, VALAS, 80)));
        a.push(item('e', lr, 'na', 'Hibah dalam mata uang asing, lihat butir d.'));
      } else {
        a.push(item('d', lv, 'na', 'Tidak ada mata uang asing di dokumen.'));
        a.push(rpAda ? item('e', lr, 'ok', B.total ? `Total terbaca ${rp(B.total)}.` : 'Nilai rupiah ditemukan.') : item('e', lr, 'fail', 'Nilai nominal dalam rupiah tidak ditemukan.'));
      }
      const reB = /(?:bentuk\s+(?:hibah\s*[:;]?\s*)?(?:barang|uang|jasa|surat\s+berharga)|hibah\s+(?:langsung\s+)?(?:berupa\s+)?(?:barang|uang|jasa)|barang\s+hibah|berupa\s+(?:barang|uang|jasa))/i;
      a.push(reB.test(t) ? item('f', 'Bentuk hibah', 'ok', 'Bentuk hibah disebutkan.', kutip(t, reB, 70)) : /\bbarang\b/i.test(t) ? item('f', 'Bentuk hibah', 'warn', 'Kata "barang" ada, tetapi bentuk hibah tidak disebut secara tegas.') : item('f', 'Bentuk hibah', 'fail', 'Bentuk hibah tidak ditemukan.'));
      const reH = /(?:harga|nilai)\s*(?:\/|per)?\s*(?:satuan|unit|barang|perolehan)|\bharga\b/i;
      a.push(reH.test(t) && B.nom.length >= 2 ? item('g', 'Rincian harga per barang', 'ok', 'Rincian harga barang ditemukan.', kutip(t, reH, 120))
        : (reH.test(t) && B.nom.length) || B.nom.length >= 3 ? item('g', 'Rincian harga per barang', 'warn', 'Ada nilai nominal, tetapi rincian harga per barang tidak terbaca jelas.')
        : item('g', 'Rincian harga per barang', 'fail', 'Rincian harga per barang tidak ditemukan.'));
      out.grup.push({ judul: 'Muatan minimal BAST' + (gabung ? ' (terdeteksi di dalam file NPHD)' : ''), item: a });
    }

    // ---- tanggal
    const g2 = [];
    if (N) g2.push(cekHariTanggal('', 'NPHD', N.tgl, N.lain));
    if (B) g2.push(cekHariTanggal('', 'BAST', B.tgl, B.lain));
    if (N && B) {
      const l = 'Tanggal BAST tidak lebih cepat dari NPHD', x = N.tgl.iso, y = B.tgl.iso;
      g2.push(!x || !y ? item('', l, 'warn', `Belum bisa dibandingkan karena tanggal ${[!x && 'NPHD', !y && 'BAST'].filter(Boolean).join(' dan ')} belum terbaca.`)
        : y < x ? item('', l, 'fail', `BAST bertanggal ${tglIndo(y)}, lebih cepat dari NPHD yang bertanggal ${tglIndo(x)}.`)
        : item('', l, 'ok', `NPHD ${tglIndo(x)}, BAST ${tglIndo(y)}.`));
    }
    if (g2.length) out.grup.push({ judul: 'Hari dan tanggal', item: g2 });

    // ---- para pihak & nilai
    const g3 = [], f = inp.form || {};
    const banding = (label, a, na, b, nb) => {
      if (!a || !b) return g3.push(item('', label, 'warn', `Belum bisa dibandingkan: ${!a ? na : nb} kosong atau tidak terbaca.`));
      const s = bandingPihak(a, b);
      g3.push(item('', label, s, s === 'ok' ? `${b}.` : `${na}: ${a}. ${nb}: ${b}.` + (s === 'warn' ? ' Penulisannya mirip tetapi tidak sama.' : '')));
    };
    if (N) {
      const p = N.pihak, v = x => x && x.pihak;
      banding('Pemberi hibah di formulir = pemberi di NPHD', f.pemberi, 'Formulir', v(p.pemberi), 'NPHD');
      banding('Satker penerima di formulir = penerima di NPHD', f.satker, 'Formulir', v(p.penerima), 'NPHD');
      if (B) {
        banding('Pemberi hibah di BAST = NPHD', v(B.pihak.pemberi), 'BAST', v(p.pemberi), 'NPHD');
        banding('Penerima hibah di BAST = NPHD', v(B.pihak.penerima), 'BAST', v(p.penerima), 'NPHD');
        if (N.total && B.total) g3.push(N.total === B.total ? item('', 'Total nilai di BAST = NPHD', 'ok', rp(B.total) + '.')
          : item('', 'Total nilai di BAST = NPHD', 'warn', `NPHD ${rp(N.total)}, BAST ${rp(B.total)}. Wajar bila penyerahan bertahap, selain itu perlu dicek.`));
      }
    }
    if (g3.length) out.grup.push({ judul: 'Para pihak dan nilai', item: g3 });

    const semua = out.grup.flatMap(g => g.item);
    out.fail = semua.filter(x => x.status === 'fail').length;
    out.warn = semua.filter(x => x.status === 'warn').length;
    out.ok = semua.filter(x => x.status === 'ok').length;
    return out;
  }

  const api = { analisis, cariTanggal, cariPihak, bacaTanggal, hariDari, tglIndo, pisahBast, HARI };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Analisis = api;
})(typeof window !== 'undefined' ? window : this);
