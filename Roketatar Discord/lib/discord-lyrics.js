// Roketatar Discord — lirik ayrıştırma ve eşleştirme katmanı.
// Saf fonksiyonlardan oluşur: LRC okuma, aday puanlama, düz sözü zamanlama, 5 satırlık
// sahne HTML'i burada üretilir. Ana widget IIFE'sine bağımlı değildir; yardımcı
// fonksiyonları (dil, hece, 5 satır penceresi) window.__rkPure'dan alır.
(function (root) {
    'use strict';
    const __pure = root.__rkPure || {};
    const detectLyricsLang = __pure.detectLyricsLang;
    const countSyllables = __pure.countSyllables;
    const get5LineWindow =
        typeof __pure.get5LineWindow === 'function'
            ? __pure.get5LineWindow
            : function (lines, activeIdx) {
                  const slots = [];
                  for (let offset = -2; offset <= 2; offset++) {
                      const idx = activeIdx + offset;
                      if (idx >= 0 && idx < lines.length) {
                          slots.push({ text: lines[idx].text, idx: idx, offset: offset });
                      } else {
                          slots.push({ text: '', idx: -1, offset: offset });
                      }
                  }
                  return slots;
              };
    // Enjeksiyon: ana IIFE 'strict match' tercihini getter ile bağlar.
    let getStrictMatch = () => false;

    function norm(str) {
        if (!str) return '';
        return str
            .toString()
            .toLowerCase()
            .replace(/ı/g, 'i')
            .replace(/ğ/g, 'g')
            .replace(/ü/g, 'u')
            .replace(/ş/g, 's')
            .replace(/ö/g, 'o')
            .replace(/ç/g, 'c')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function parseLastLrcTime(lrcText) {
        if (!lrcText || typeof lrcText !== 'string') return 0;
        const matches = [...lrcText.matchAll(/\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g)];
        if (matches.length === 0) return 0;
        const last = matches[matches.length - 1];
        return parseInt(last[1], 10) * 60 + parseInt(last[2], 10);
    }

    function isLrcComplete(data, durationSec) {
        if (!data || !data.syncedLyrics) return false;
        if (durationSec > 45) {
            const lastSec = parseLastLrcTime(data.syncedLyrics);
            return lastSec / durationSec >= 0.7;
        }
        return true;
    }

    // /api/get doğrudan kayıt döndürürken findBestLrcMatch'in süzgeçlerinden geçmez.
    // Süre 45 sn'den fazla saparsa sözler şarkıya oturuyor mu diye kapsamaya bakılır;
    // süre tutsa bile sözlerin şarkıyı aşıp aşmadığı (%135 üstü) reddedilir.
    function isAcceptableLyrics(data, durationSec) {
        if (!data) return false;
        if (data.instrumental) return true; // söz yok ama kayıt geçerli: enstrümantal
        if (!data.syncedLyrics && !data.plainLyrics) return false;
        if (!(durationSec > 0)) return true;
        const metaOk = !(data.duration > 0) || Math.abs(data.duration - durationSec) <= MAX_DURATION_DRIFT_SEC;
        if (data.syncedLyrics && durationSec > 45) {
            const cov = parseLastLrcTime(data.syncedLyrics) / durationSec;
            if (cov > 1.35 || cov < 0.5) return false; // sözler şarkıya oturmuyor
            if (!metaOk && !(cov >= 0.75 && cov <= 1.2)) return false;
            return true;
        }
        return metaOk;
    }

    function chooseBetterLyrics(existing, candidate, durationSec) {
        if (!candidate) return existing;
        if (!existing) return candidate;

        const candSynced = Boolean(candidate.syncedLyrics);
        const existSynced = Boolean(existing.syncedLyrics);

        if (candSynced && !existSynced) return candidate;
        if (!candSynced && existSynced) return existing;

        if (candSynced && existSynced && durationSec > 45) {
            const candCov = parseLastLrcTime(candidate.syncedLyrics) / durationSec;
            const existCov = parseLastLrcTime(existing.syncedLyrics) / durationSec;
            if (candCov > existCov + 0.15) return candidate;
            if (existCov > candCov + 0.15) return existing;
            const candLines = (candidate.syncedLyrics.match(/\n/g) || []).length;
            const existLines = (existing.syncedLyrics.match(/\n/g) || []).length;
            if (candLines > existLines + 5) return candidate;
        }
        return existing;
    }

    const VERSION_MISMATCH_RE = /\b(live|canl[ıi]|remix|rmx|acoustic|akustik|instrumental|karaoke|sped up|slowed|nightcore|reverb|8d|cover|demo|taylor'?s version)\b/i;
    // Sanatçı adı bilinmiyorsa (YouTube kanalı vb.) bu etiketli kayıtlar kabul edilmez.
    const COVER_LABEL_RE = /\b(cover|karaoke|tribute|instrumental|remix|rmx|nightcore|sped up|slowed|8d|reverb|demo)\b/i;
    // Süre farkı bu eşiği aşan kayıt, şarkının başka bir sürümüdür: senkronu kaydırır, hiç almamak daha iyi.
    const MAX_DURATION_DRIFT_SEC = 45;

    function findBestLrcMatch(results, cleanTitle, artist, durationSec) {
        if (!Array.isArray(results) || results.length === 0) return null;

        const nTitle = norm(cleanTitle);
        const nArtist = norm(artist);
        const hasRealArtist = Boolean(nArtist && !/^(youtube|premid|music|vevo|watch together|topic)$/i.test(nArtist));

        let best = null;
        let bestScore = -999;
        const minPassScore = getStrictMatch() ? 65 : 45;

        for (const r of results) {
            if (!r || (!r.syncedLyrics && !r.plainLyrics)) continue;
            let rTitle = norm(r.trackName);
            const rArtist = norm(r.artistName);

            // Eğer trackName içinde artist adı varsa ("Linkin Park - In The End"), temizle
            if (hasRealArtist && nArtist.length >= 3) {
                rTitle = rTitle.replace(nArtist, '').replace(/\s+/g, ' ').trim();
            }

            // 1. SANATÇI KONTROLÜ
            let artistScore = 0;
            if (hasRealArtist) {
                if (rArtist === nArtist) {
                    artistScore = 50;
                } else if (rArtist.includes(nArtist) || nArtist.includes(rArtist)) {
                    artistScore = 35;
                } else {
                    continue;
                }
            } else {
                artistScore = 15;
                // Sanatçı bilinmiyorken cover/remix/karaoke kaydı seçmek yanlış söz gösterir.
                if (COVER_LABEL_RE.test(`${r.trackName || ''} ${r.artistName || ''} ${r.albumName || ''}`)) continue;
            }

            // 2. BAŞLIK EŞLEŞTİRME
            let titleScore = 0;
            if (rTitle === nTitle) {
                titleScore = 60;
            } else if (rTitle.includes(nTitle) || nTitle.includes(rTitle)) {
                titleScore = 45;
            } else {
                const rWords = rTitle.split(' ').filter((w) => w.length > 1);
                const nWords = nTitle.split(' ').filter((w) => w.length > 1);
                if (nWords.length === 0 || rWords.length === 0) continue;

                const common = nWords.filter((w) => rWords.includes(w));
                const ratio = common.length / Math.min(nWords.length, rWords.length);
                if (ratio >= 0.5) {
                    titleScore = Math.round(ratio * 40);
                } else {
                    continue;
                }
            }

            // 3. KAPSAMA (COVERAGE) — süre kapısından önce hesaplanır: metadata süresi yanlış olsa bile
            // sözlerin şarkıya oturup oturmadığı buradan anlaşılır.
            let coverageScore = 0;
            let cov = 0;
            if (r.syncedLyrics && durationSec > 45) {
                cov = parseLastLrcTime(r.syncedLyrics) / durationSec;
                if (cov > 1.3) {
                    coverageScore = -70; // Kayıt şarkıdan çok uzun: sözler baştan sona kayar
                } else if (cov > 1.15) {
                    coverageScore = -15; // Hafif taşma: sonda kayma
                } else if (cov >= 0.8) {
                    coverageScore = 50; // Şarkının sonuna kadar tam kapsıyor
                } else if (cov >= 0.65) {
                    coverageScore = 20;
                } else if (cov < 0.55) {
                    coverageScore = -80; // Yarıda kesilmiş taslak!
                }
                const lineCount = (r.syncedLyrics.match(/\n/g) || []).length;
                coverageScore += Math.min(25, Math.floor(lineCount * 0.4));
            }

            // 4. SÜRE (DURATION) DOĞRULAMASI
            let durationScore = 0;
            if (durationSec > 0 && r.duration > 0) {
                const diff = Math.abs(r.duration - durationSec);
                // Metadata süresi 45 sn'den fazla sapıyorsa başka sürüm demektir: yalnızca sözlerin
                // kapsaması şarkıya oturuyorsa (%75-120) kabul edilir, yoksa elenir.
                if (diff > MAX_DURATION_DRIFT_SEC && !(cov >= 0.75 && cov <= 1.2)) continue;
                if (diff <= 2) durationScore = 40;
                else if (diff <= 4) durationScore = 30;
                else if (diff <= 8) durationScore = 20;
                else if (diff <= 15) durationScore = 8;
                else if (diff <= 30) durationScore = -10;
                else durationScore = -40;
            }

            // Yanlış sürüm koruması: istenmeyen canlı / remix / akustik / karaoke vb. sürümler elenir
            // (süre aynı olsa bile zaman damgaları farklıdır → söz kayar).
            let versionPenalty = 0;
            if (r.instrumental) continue;
            const candLabel = `${r.trackName || ''} ${r.albumName || ''}`;
            if (VERSION_MISMATCH_RE.test(candLabel) && !VERSION_MISMATCH_RE.test(cleanTitle)) {
                continue;
            }

            // Senkronlu söz önceliği (syncedLyrics varsa +35 puan öncelik bonusu)
            const syncBonus = r.syncedLyrics ? 35 : 0;

            const totalScore = artistScore + titleScore + durationScore + syncBonus + coverageScore + versionPenalty;
            if (totalScore >= minPassScore && totalScore > bestScore) {
                bestScore = totalScore;
                best = r;
            }
        }

        return best;
    }

    // /api/v2/search özet kayıtları (söz metni yok, sadece bayraklar) üzerinde aynı süzgeçler:
    // sanatçı, başlık, süre, sürüm. Sıralı aday listesi döner; tam kayıt yalnız kazananlar için çekilir.
    function rankLrcCandidates(results, cleanTitle, artist, durationSec) {
        if (!Array.isArray(results) || results.length === 0) return [];
        const nTitle = norm(cleanTitle);
        const nArtist = norm(artist);
        const hasRealArtist = Boolean(nArtist && !/^(youtube|premid|music|vevo|watch together|topic)$/i.test(nArtist));
        const out = [];

        for (const r of results) {
            if (!r || !(r.hasSyncedLyrics || r.hasPlainLyrics)) continue;
            if (r.instrumental) continue;
            let rTitle = norm(r.trackName);
            const rArtist = norm(r.artistName);
            if (hasRealArtist && nArtist.length >= 3) {
                rTitle = rTitle.replace(nArtist, '').replace(/\s+/g, ' ').trim();
            }
            let artistScore;
            if (hasRealArtist) {
                if (rArtist === nArtist) artistScore = 50;
                else if (rArtist.includes(nArtist) || nArtist.includes(rArtist)) artistScore = 35;
                else continue;
            } else {
                artistScore = 15;
                if (COVER_LABEL_RE.test(`${r.trackName || ''} ${r.artistName || ''} ${r.albumName || ''}`)) continue;
            }
            let titleScore;
            if (rTitle === nTitle) titleScore = 60;
            else if (rTitle.includes(nTitle) || nTitle.includes(rTitle)) titleScore = 45;
            else {
                const rWords = rTitle.split(' ').filter((w) => w.length > 1);
                const nWords = nTitle.split(' ').filter((w) => w.length > 1);
                if (nWords.length === 0 || rWords.length === 0) continue;
                const common = nWords.filter((w) => rWords.includes(w));
                const ratio = common.length / Math.min(nWords.length, rWords.length);
                if (ratio >= 0.5) titleScore = Math.round(ratio * 40);
                else continue;
            }
            const candLabel = `${r.trackName || ''} ${r.albumName || ''}`;
            if (VERSION_MISMATCH_RE.test(candLabel) && !VERSION_MISMATCH_RE.test(cleanTitle)) continue;
            let durationScore = 0;
            if (durationSec > 0 && r.duration > 0) {
                const diff = Math.abs(r.duration - durationSec);
                // Özette kapsama yok: büyük sapma elemek değil sıralamada geriye atmak.
                // (Süresi tutmayan ama sözleri şarkıya oturan kayıtlar tam kayıtta kapsamayla kurtulur.)
                if (diff <= 2) durationScore = 40;
                else if (diff <= 4) durationScore = 30;
                else if (diff <= 8) durationScore = 20;
                else if (diff <= 15) durationScore = 8;
                else if (diff <= 30) durationScore = -10;
                else durationScore = -60;
            }
            const syncBonus = r.hasSyncedLyrics ? 35 : 0;
            out.push({ id: r.id, score: artistScore + titleScore + durationScore + syncBonus, trackName: r.trackName });
        }
        out.sort((a, b) => b.score - a.score);
        return out;
    }

    // Düz Metin Şarkı Sözlerini Akıllı Zamanlayıcıyla Satırlara Dönüştür
    function convertPlainLyricsToTimedLines(plainText, durationSec) {
        if (!plainText || typeof plainText !== 'string') return [];
        const rawLines = plainText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.length > 0 && !/^\[[a-zA-Z0-9_\-\.\:\s]+\]$/.test(l));
        if (rawLines.length === 0) return [];

        const totalDur = durationSec && durationSec > 15 ? durationSec : rawLines.length * 3.8;
        const startSec = Math.min(5.0, Math.max(1.5, totalDur * 0.04));
        const endSec = Math.max(startSec + 5.0, totalDur * 0.95);
        const spanSec = endSec - startSec;

        const lineWeights = rawLines.map((line) => {
            const clean = line.replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ]/g, '');
            const vowels = (clean.match(/[aeıioöuüAEIİOÖUÜ]/g) || []).length;
            return Math.max(1.0, clean.length * 0.4 + vowels * 0.8);
        });
        const totalWeight = lineWeights.reduce((a, b) => a + b, 0);

        let currentTime = startSec;
        const lines = [];
        for (let i = 0; i < rawLines.length; i++) {
            lines.push({
                time: Math.round(currentTime * 100) / 100,
                text: rawLines[i]
            });
            const lineAllocSec = (lineWeights[i] / totalWeight) * spanSec;
            currentTime += lineAllocSec;
        }
        return lines;
    }

    // Vokal dizesinin doğal bitiş süresini tahmin et (Enstrümantal solo aralarını tespit etmek için)
    function estimateVocalDuration(lineText, gap, lang) {
        if (!lineText || lineText === '♪') return 1.0;
        const words = lineText.trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) return 1.0;
        const syl = words.reduce((acc, w) => acc + countSyllables(w, lang), 0);
        // Cömert tahmin: uzatılan notaları yanlışlıkla "enstrümantal" ilan etmemek için pay bırakılır
        const maxVocal = Math.max(1.8, syl * 0.3 + 0.8);
        const minBreak = 2.2;
        return Math.min(gap - minBreak, maxVocal);
    }

    // Spotify gibi otomatik Enstrümantal Bölüm / Solo Tespiti (Akıllı '♪' Enjeksiyonu)
    function injectInstrumentalBreaks(parsedLines, durationSec = 0) {
        if (!parsedLines || parsedLines.length === 0) return [];
        const enriched = [];
        const lyricsLang = detectLyricsLang(parsedLines.map((l) => l.text));

        // 1. Şarkı Başı Enstrümantal İntro (Intro Solo Break)
        if (parsedLines[0].time >= 5.0) {
            enriched.push({ time: 0.0, text: '♪', isInstrumental: true });
        }

        for (let i = 0; i < parsedLines.length; i++) {
            const cur = parsedLines[i];
            enriched.push(cur);

            if (i < parsedLines.length - 1) {
                const next = parsedLines[i + 1];
                const gap = next.time - cur.time;

                // İki satır arasında 5.5 saniyeden uzun boşluk varsa ve şu anki satır enstrüman değilse
                if (gap >= 5.5 && cur.text !== '♪' && !isInstrumentalLine(cur.text)) {
                    const vocalDur = estimateVocalDuration(cur.text, gap, lyricsLang);
                    if (gap - vocalDur >= 2.2) {
                        const breakStart = Math.round((cur.time + vocalDur) * 100) / 100;
                        enriched.push({
                            time: breakStart,
                            text: '♪',
                            isInstrumental: true
                        });
                    }
                }
            } else if (durationSec > 0 && durationSec - cur.time >= 8.0 && cur.text !== '♪' && !isInstrumentalLine(cur.text)) {
                // Şarkı Sonu Enstrümantal Çıkış (Outro Break)
                const vocalDur = estimateVocalDuration(cur.text, durationSec - cur.time, lyricsLang);
                if (durationSec - cur.time - vocalDur >= 3.0) {
                    const breakStart = Math.round((cur.time + vocalDur) * 100) / 100;
                    enriched.push({
                        time: breakStart,
                        text: '♪',
                        isInstrumental: true
                    });
                }
            }
        }

        return enriched;
    }

    function parseLRC(lrcText, durationSec = 0) {
        if (!lrcText) return { lines: [], headerOffsetMs: 0 };
        let headerOffsetMs = 0;
        const offsetTag = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(lrcText);
        if (offsetTag) {
            headerOffsetMs = parseInt(offsetTag[1], 10) || 0;
        }

        const lines = lrcText.split('\n');
        const result = [];
        // [mm:ss], [mm:ss.xx], [mm:ss.xxx], [mm:ss,xx], [mm:ss:xx] hepsi desteklenir
        const timeReg = /\[(\d{2}):(\d{2})(?:[.,:](\d{1,3}))?\]/g;
        for (const line of lines) {
            if (/^\[(ti|ar|al|au|by|offset|length|re|ve):/i.test(line)) continue;
            let match;
            timeReg.lastIndex = 0;
            const timestamps = [];
            while ((match = timeReg.exec(line)) !== null) {
                const min = parseInt(match[1], 10);
                const sec = parseInt(match[2], 10);
                const rawFrac = match[3];
                let fraction = 0;
                if (rawFrac) {
                    if (rawFrac.length === 3) fraction = parseInt(rawFrac, 10) / 1000;
                    else if (rawFrac.length === 2) fraction = parseInt(rawFrac, 10) / 100;
                    else fraction = parseInt(rawFrac, 10) / 10;
                }
                timestamps.push(min * 60 + sec + fraction);
            }
            const text = line.replace(/\[\d{2}:\d{2}(?:[.,:]\d{1,3})?\]/g, '').trim();
            // Zaman damgası olan boş satırlar enstrümantal / vokal molasıdır (donmayı engeller)
            if (timestamps.length > 0) {
                const cleanedText = text || '♪';
                for (const t of timestamps) {
                    result.push({ time: t, text: cleanedText });
                }
            }
        }
        result.sort((a, b) => a.time - b.time);
        const enriched = injectInstrumentalBreaks(result, durationSec);
        return { lines: enriched, headerOffsetMs };
    }

    // Enstrümantal / boş / yalnızca nota işaretli satır mı? (widget.js'teki tanımın aynısı)
    function isInstrumentalLine(text) {
        if (!text) return true;
        const t = text.trim();
        if (!t) return true;
        return /^([♪♫♩♬\s\-_.,~*#]+|\((instrumental|solo|music|enstrümantal|beat drop|intro|outro|applause)\)|\[(instrumental|solo|music|enstrümantal|beat drop|intro|outro|applause)\])$/i.test(t);
    }

    // lrc.red dosyası kelime damgalarını satır içinde taşır: [00:19.76]<00:19.76>When <00:20.11>you
    // Satır damgası kalır, kelime damgaları düşer; kalan gövde parseLRC'nin beklediği düz LRC olur.
    function stripWordTags(lrcText) {
        if (!lrcText || typeof lrcText !== 'string') return '';
        return lrcText.replace(/<\d{1,2}:\d{2}(?:[.,]\d{1,3})?>/g, '');
    }

    // lrc.red: satır içi kelime damgaları korunur → her satıra opsiyonel `words: [{time,text}]`
    // eklenir (kelime-kelime karaoke için). Sözsüz satırlarda alan yok.
    function parseLrcRed(lrcText, durationSec = 0) {
        if (typeof lrcText !== 'string') return { lines: [], headerOffsetMs: 0 };
        const parsed = parseLRC(stripWordTags(lrcText), durationSec);
        const timeOf = (mm, ss, frac) => parseInt(mm, 10) * 60 + parseInt(ss, 10) + (frac ? parseFloat('0.' + frac) : 0);
        const wordMap = new Map();
        for (const raw of lrcText.split(/\r?\n/)) {
            const lm = /^\[(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\](.*)$/.exec(raw);
            if (!lm) continue;
            const lineTime = timeOf(lm[1], lm[2], lm[3]);
            const words = [];
            const wre = /<(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?>([^<]*)/g;
            let wm;
            while ((wm = wre.exec(lm[4])) !== null) {
                const text = wm[4];
                if (text && text.trim()) words.push({ time: Math.round(timeOf(wm[1], wm[2], wm[3]) * 100) / 100, text });
            }
            if (words.length) wordMap.set(Math.round(lineTime * 100), words);
        }
        for (const l of parsed.lines) {
            const w = wordMap.get(Math.round(l.time * 100));
            if (w) l.words = w;
        }
        return parsed;
    }

    // lrcmux JSON satırları: { text, start (ms), end (ms) } → standart LRC metni.
    function linesToLrc(lines) {
        if (!Array.isArray(lines) || lines.length === 0) return '';
        const out = [];
        for (const l of lines) {
            if (!l || typeof l.text !== 'string') continue;
            const text = l.text.replace(/\s+/g, ' ').trim();
            if (!text) continue;
            const ms = Number.isFinite(l.start) ? l.start : 0;
            const sec = Math.max(0, ms / 1000);
            const mm = String(Math.floor(sec / 60)).padStart(2, '0');
            const ss = (sec % 60).toFixed(2).padStart(5, '0');
            out.push(`[${mm}:${ss}]${text}`);
        }
        return out.join('\n');
    }

    function esc(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
    function render5LineHtml(stageId, lines, activeIdx) {
        const slots = get5LineWindow(lines, activeIdx);
        return `
            <div class="rk-dw-5line-container">
                <div class="rk-dw-5line-stage" id="${stageId}">
                    ${slots
                        .map(
                            (s, i) => `
                        <div class="rk-dw-5line-slot slot-${i} ${s.offset === 0 ? 'is-active' : ''} ${s.text === '♪' ? 'is-inst' : ''}" data-idx="${s.idx}" title="Bu satıra senkronla">
                            ${s.text === '♪' ? '<span class="rk-dw-slot-note">♪</span>' : esc(s.text) || '&nbsp;'}
                        </div>
                    `
                        )
                        .join('')}
                </div>
                <div class="rk-dw-sync-bar">
                    <div class="rk-dw-sync-row">
                        <span class="rk-dw-sync-label" title="Senkron ayarı">&#9881;</span>
                        <button type="button" class="rk-dw-sync-btn" data-nudge="-500" title="500ms Geri">-500ms</button>
                        <button type="button" class="rk-dw-sync-btn" data-nudge="-100" title="100ms Geri">-100ms</button>
                        <button type="button" class="rk-dw-sync-btn" data-nudge="100" title="100ms İleri">+100ms</button>
                        <button type="button" class="rk-dw-sync-btn" data-nudge="500" title="500ms İleri">+500ms</button>
                        <button type="button" class="rk-dw-sync-btn is-reset" data-nudge="0" title="Sıfırla / Otomatiğe dön">&#8635;</button>
                    </div>
                    <div class="rk-dw-sync-row">
                        <div class="rk-dw-sync-ms-wrap" title="Doğrudan milisaniye (ms) yazabilir veya +/- butonlarıyla 50ms değiştirebilirsin">
                            <button type="button" class="rk-dw-sync-ms-step" id="rk-dw-sync-step-minus" title="50ms Geri al">-</button>
                            <input type="number" step="1" class="rk-dw-sync-ms-input" id="rk-dw-sync-ms-input" placeholder="0" title="Milisaniye: yazarak veya ↑/↓ (Shift=10ms) ile ince ayar yap">
                            <span class="rk-dw-sync-ms-unit">ms</span>
                            <button type="button" class="rk-dw-sync-ms-step" id="rk-dw-sync-step-plus" title="50ms İleri al">+</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    const api = {
        esc,
        isInstrumentalLine,
        render5LineHtml,
        norm,
        parseLastLrcTime,
        isLrcComplete,
        isAcceptableLyrics,
        chooseBetterLyrics,
        VERSION_MISMATCH_RE,
        findBestLrcMatch,
        rankLrcCandidates,
        convertPlainLyricsToTimedLines,
        estimateVocalDuration,
        injectInstrumentalBreaks,
        parseLRC,
        stripWordTags,
        parseLrcRed,
        linesToLrc,
        bind(deps) {
            if (deps && typeof deps.getStrict === 'function') getStrictMatch = deps.getStrict;
        }
    };
    root.__rkLyrics = Object.assign(root.__rkLyrics || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
