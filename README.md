# İsim Şehir — günlük sorular

Sunucu **3 günde bir** **Sahneyi Hatırla** için yeni sorular üretir (14 Ara 2026'dan beri):
1. **EVREN** (Calomivo'nun kullandığı devlet LLM geçidi; yazar `deepseek-v4.1-flash`, yoğunsa `glm-5.3`) aday soruları yazar,
2. **kör sınav:** iki farklı EVREN modeli (`gemma-4-31b`, `qwen3.8-flash-next`) soruyu doğru cevabı görmeden çözer; ikisi de doğru şıkkı emin bulmazsa ya da tekrar/sorun görürse soru atılır,
3. geçen az sayıdaki soruyu **Claude** (Opus + WebSearch) internetten son kez denetler (`finalCheck: "claude"`). EVREN internete bakamadığı için yanlış bilgiyi de emin onaylayabiliyor (denemede "Titanik hangi ülkede inşa edildi → İngiltere"); son denetim bunun için var.
EVREN çalışmazsa her iş eskisi gibi Claude'da yapılır. Yalnız onaylananlar buraya eklenir.

**Film değişikliği:** bir evrende üst üste iki turda 4'ten az yeni soru çıkarsa ya da evren 400 soruya ulaşırsa evren "tamamlandı" sayılır (`index.json` → `done`)
ve yerine `config.json` → `nextFilms` sırasından yeni bir film açılır (sıra boşsa model Türkiye'de çok izlenmiş bir yapım önerir). Yeni film `v1/universes.json`'a
yazılır, `minToShow` (30) soruya ulaşınca `ready: true` olur ve uygulamada kendi kategorisinde görünür (`isimo/src/data/quiz/catalog.ts`); tamamlanana kadar dönüşte önceliklidir. Uygulama `https://ahmetercikan.github.io/isimo-sorular/v1/<evren>.json` dosyasını çekip
paketteki sorulara ekler (`isimo/src/data/quiz/daily.ts`); uygulama güncellemesi gerekmez.

- `v1/<evren>.json` — yayındaki günlük sorular (`k` = sabit anahtar, 100000+; `added` = eklendiği gün). Elle silinen soru uygulamadan da kalkar.
- `v1/index.json` — durum: evren başına sayı, son çalışma (`last.ok`, `last.error`, `last.by` = evren/claude), son 120 çalışma, `weak`/`done` (tükenen evrenler).
- `v1/universes.json` — sunucunun açtığı yeni filmler (ad, kapsam, kategori, 6 unvan, `ready`) ve evren başına günlük soru sayıları (`counts`).
- `known/<evren>.json` — uygulama paketindeki sorular (tekrar denetimi için). isimo'da `node scripts/quiz-known.mjs ../isimo-sorular/known` ile yenilenir.
- `config.json` — `everyDays` (3), `perRun` (10), EVREN modelleri, Claude modelleri, hedef evrenler (sırayla döner; Replik Kimin? için `"replik"` eklenir), `nextFilms` (sıradaki yeni filmler).
- `gen/run.mjs` — üretici (Claude Code başsız; archiva-ai `claude_code.py` ile aynı yalıtım), `gen/cron.sh` — sunucuda günlük iş.

## Sunucu kurulumu (bir kez)

```sh
git clone git@github.com:ahmetercikan/isimo-sorular.git ~/isimo-sorular   # deploy anahtarı: ~/.ssh/isimo_sorular (yazma izinli)
printf 'CLAUDE_CODE_OAUTH_TOKEN=%s\n' "<token>" > ~/.isimo-sorular.env && chmod 600 ~/.isimo-sorular.env
sudo grep '^EVREN_API_KEY=' /opt/lokma/.env >> ~/.isimo-sorular.env   # Calomivo'nun EVREN anahtarı
git config core.sshCommand "ssh -i $HOME/.ssh/isimo_sorular -o IdentitiesOnly=yes"
# Sunucuda cron yok: systemd zamanlayıcı /etc/systemd/system/isimo-sorular.{service,timer} (her gün 01:15 UTC = 04:15 TSİ, Persistent)
```

Günlük: `~/isimo-sorular.log`, `systemctl list-timers isimo-sorular.timer`. Şu an sunucu: ubuntu@138.2.140.12 (archiva ile aynı; anahtar archiva'nın `CLAUDE_CODE_OAUTH_TOKEN`'ının kopyası). Zamanlayıcı her gece uyanır, `tick` yalnız 3 günde bir üretir (başarısız gün sayılmaz, ertesi gece yeniden dener). Elle: `FORCE=1 gen/cron.sh tick`, `gen/cron.sh fill titanik 30`, `gen/cron.sh newfilm`; kaydetmeden deneme: `node gen/run.mjs try <evren>` (`EVREN_ONLY=1` ile Claude'a hiç gitmez). EVREN geçidi yoğunken (429/503) bekleyip yeniden dener; kredi durumu her yanıtta `credits_remaining_cr`.
Anahtar (`claude setup-token`) yaklaşık bir yıl geçerlidir; süresi dolunca `index.json` → `last.error` dolar, yenisi env dosyasına yazılır.
