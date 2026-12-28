# Ctxman

**AI Geliştirme Platformu** - Plugin mimarisi, Git entegrasyonu, REST API ve watch modu ile 14+ programlama dilini destekleyen, method seviyesi filtreleme, otomatik LLM optimizasyonu ve gerçek zamanlı analiz sunan platform. AI destekli geliştirme iş akışları için mükemmel.

**v3.5.0** - Varsayılan Açık Kişisel Veri Maskesi (`--no-redact-pii` ile kapanır), Çevrimdışı Alıntılı Araştırma (`ctxman research`), Yeni Güvenlik Denetçileri ve Maskeleme Düzeltmeleri

## ☕ Bu Projeyi Destekleyin

Bu aracı yararlı buluyorsanız, bana bir kahve ısmarlayabilirsiniz! Desteğiniz bu projenin sürdürülmesine ve geliştirilmesine yardımcı olur.

<p align="center">
  <a href="https://www.buymeacoffee.com/hakkisagdic" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" style="height: 60px !important;width: 217px !important;" ></a>
</p>

<p align="center">
  <img src="qr-code.png" alt="Destek QR Kodu" width="300">
</p>

---

## Dokümantasyon

| Belge                                              | Açıklama                                            |
| -------------------------------------------------- | --------------------------------------------------- |
| [API Dokümantasyonu](docs/API-tr.md)               | REST API uç noktaları ve kullanım                   |
| [Mimari](docs/ARCHITECTURE-tr.md)                  | Plugin sistemi, çekirdek modüller, veri akışı       |
| [Performans Kıyaslamaları](docs/PERFORMANCE-tr.md) | Performans metrikleri ve optimizasyon ipuçları      |
| [Değişiklik Günlüğü](CHANGELOG.md)                 | Sürüm geçmişi ve sürüm notları                      |
| [Katkı Rehberi](CONTRIBUTING-tr.md)                | Geliştirme kurulumu ve yönergeler                   |
| [Güvenlik Politikası](SECURITY.md)                 | Güvenlik politikası ve güvenlik açığı bildirimi     |
| [Davranış Kuralları](CODE_OF_CONDUCT.md)           | Topluluk kuralları                                  |
| [API Documentation](docs/API.md)                   | REST API endpoints and usage (English)              |
| [Architecture](docs/ARCHITECTURE.md)               | Plugin system, core modules (English)               |
| [Performance Benchmarks](docs/PERFORMANCE.md)      | Performance metrics and optimization tips (English) |
| [Contributing Guide](CONTRIBUTING.md)              | Development setup and guidelines (English)          |

## Dosyalar

- **`ctxman.js`** - Token sayımı yapan ana LLM bağlam analiz scripti
- **`.contextignore`** - Token hesaplamadan hariç tutulacak dosyalar (EXCLUDE modu)
- **`.contextinclude`** - Token hesaplamaya dahil edilecek dosyalar (INCLUDE modu)
- **`README.md`** - İngilizce dokümantasyon dosyası
- **`README-tr.md`** - Bu Türkçe dokümantasyon dosyası

## Özellikler

### 🚀 Platform Özellikleri (v3.0.0)

- 🔌 **Plugin Mimarisi** - Modüler, genişletilebilir dil ve exporter sistemi
- 🔀 **Git Entegrasyonu** - Sadece değişen dosyaları analiz et, diff analizi, yazar takibi
- 👁️ **Watch Modu** - Gerçek zamanlı dosya izleme ve otomatik analiz
- 🌐 **REST API** - Programatik erişim için HTTP sunucusu (`GET /api/v1/graph`, `GET /api/v1/rules`, `GET /api/v1/policy?format=sarif` ve `/api/v1/billing/*` `iyzico` faturalama dahil 20+ uç nokta)
- ⚡ **Performans** - ~2.000 dosyayı 100 ms'nin altında tarar, tiktoken ile 2,6M token'ı yaklaşık 6 sn'de sayar; watch modu yalnızca değişen dosyaları yeniden analiz eder
- 🏗️ **Modüler Çekirdek** - Scanner, Analyzer, ContextBuilder, Reporter

### 🧰 Bağlam Komutları

- 📦 **`ctxman pack`** - Dosya içeriklerini tek bir LLM belgesinde toplar (Claude XML, Markdown, JSON); `--include-rules` ajan kuralları keşfi, `--remote <url|owner/repo> --branch <ref>` uzak depo paketleme ve `--repo` çoklu depo desteğiyle
- 🗺️ **`ctxman map`** - Import grafiği ve git geçmişine göre sıralanmış, token bütçesine sığan repo haritası (`--repo` çoklu depo ve `--remote` uzak depo destekli)
- 🔍 **`ctxman pr`** - Bir dal için inceleme bağlamı: deterministik `riskScore` (0–100) ve `confidenceScore` (1–5), `.ctxman/rules.json` kural denetimi, otomatik Mermaid `flowchart LR` etki diyagramı, değişen metotlar, diff ve testler (`--repo`; `docs/commands/pr.md`)
- 🧭 **`ctxman why`** - Kod neden böyle: yerel git geçmişinden commit'ler, bağlı issue ve PR'lar, sahipler, birlikte değişen dosyalar, ADR'ler ve testler (çoklu depo için `--repo`; `docs/commands/why.md`)
- 🔎 **`ctxman search`** - Fonksiyonlar ve kod parçaları üzerinde sıralı (BM25) arama
- 🔢 **`ctxman count`** - Bir model için token sayısı; Claude için Anthropic API'siyle birebir
- 🔌 **`ctxman mcp`** - Claude Desktop, Claude Code, Cursor, VS Code ve Windsurf için tek komutla kurulan MCP sunucusu
- 🛡️ **`ctxman policy` / `ctxman audit`** - Dışa aktarma politikası (`--preset kvkk-bddk` ve `soc2` şablonları, TCKN/IBAN/Kart PII maskeleme, token sınırı), OASIS SARIF v2.1.0 rapor çıktısı (`--format sarif`) ve denetim kaydı (`--repo`)
- 🤖 **GitHub Action ve Docker imajı** - Token bütçesi ve modele sığma kontrolü CI'da

### 🔢 Token Analizi

- ✅ **tiktoken ile token sayımı** hedef modelin encoding'iyle (o200k_base veya cl100k_base): GPT-5.x'e kadarki OpenAI modelleri için kesin, GPT-6 ve diğer sağlayıcıların modelleri için yaklaşık; Claude için kesin sayım `ctxman count --api` ile
- 🚫 **Çifte ignore sistemi** - hem `.gitignore` hem calculator ignore kurallarını dikkate alır
- 📋 **Include/Exclude modları** - `.contextinclude` dosyası `.contextignore` üzerinde önceliğe sahip
- 📊 **Detaylı raporlama** - dosya tipine göre, en büyük dosyalar, istatistikler
- 💾 **İsteğe bağlı JSON dışa aktarım** - detaylı analiz raporları
- 🔍 **Verbose modu (varsayılan)** - şeffaflık için tüm dahil edilen dosyaları gösterir
- 🎯 **Ana uygulama odağı** - sadece temel JS dosyalarını analiz etmek için yapılandırılmış
- 📈 **Bağlam optimizasyonu** - LLM bağlam penceresi yönetimi için mükemmel
- 🤖 **LLM bağlam dışa aktarımı** - LLM tüketimi için optimize edilmiş dosya listeleri oluştur
- 📋 **Clipboard entegrasyonu** - bağlamı doğrudan clipboard'a kopyala
- ⚡ **JSON format** - llm-context.json dosyası ile aynı yapılandırılmış clipboard çıktısı
- 🎯 **LLM-optimize** - Token sayısı olmadan temiz dizin yapısı
- 🔗 **Tutarlı dışa aktarımlar** - Clipboard ve dosya dışa aktarımları aynı JSON formatını kullanır
- 📤 **Etkileşimli dışa aktarım** - Seçenek belirtilmediğinde dışa aktarım seçimi sorar

## Hızlı Başlangıç

### Ana Uygulama Analizi (Varsayılan)

```bash
# Sadece ana JavaScript uygulama dosyalarını analiz et (181k token)
# Etkileşimli analiz ile dışa aktarım seçimi
ctxman

# Analiz edilen her dosyayı token sayısıyla listele
ctxman --cli --verbose

# Detaylı rapor kaydet
ctxman --save-report

# Minimal LLM bağlam dosya listesi oluştur
ctxman --context-export

# Minimal bağlamı clipboard'a kopyala
ctxman --context-clipboard
```

### Sarmalayıcı Script Kullanımı

```bash
# NPM paketi ile global kullanım
ctxman
ctxman --save-report
ctxman --context-clipboard
```

## Mevcut Yapılandırma

Araç **sadece ana uygulama mantığına** odaklanacak şekilde yapılandırılmıştır:

### ✅ Dahil Edilenler (64 JS dosyası, ~181k token)

- Ana MCP sunucu implementasyonu (`utility-mcp/src/`)
- Kimlik doğrulama ve güvenlik katmanları
- İstek işleyicileri ve yönlendirme
- Transport protokolleri ve iletişim
- Yardımcı araçlar ve doğrulama mantığı
- Yapılandırma yönetimi
- Hata işleme ve izleme

### 🚫 Context ignore kuralları ile Hariç Tutulanlar

- Dokümantasyon dosyaları (`.md`, `.txt`)
- Yapılandırma dosyaları (`.json`, `.yml`)
- Altyapı ve dağıtım dosyaları
- Test ve script dizinleri
- Derleme çıktıları ve bağımlılıklar
- İş akışı orkestrasyon dosyaları (`utility-mcp/src/workflows/**`)
- Test yardımcıları (`utility-mcp/src/testing/**`)
- Tüm temel olmayan destekleyici dosyalar

## Kullanım

### Temel Analiz

```bash
# Etkileşimli analiz - sonuç sonrası dışa aktarım seçimi
ctxman

# Soru sormadan doğrudan dışa aktarım
ctxman --context-clipboard
ctxman --save-report

# Detaylı JSON raporu ile
ctxman --save-report

# Minimal LLM bağlam dosya listesi oluştur
ctxman --context-export
```

### Etkileşimli Dışa Aktarım Seçimi

Araç dışa aktarım seçenekleri (`--save-report`, `--context-export` veya `--context-clipboard`) belirtmeden çalıştırdığınızda, analiz sonrasında otomatik olarak dışa aktarım seçeneği seçmenizi ister:

```bash
# Analizi çalıştır ve dışa aktarım seçenekleri için soru sorulmasını sağla
node token-analysis/token-calculator.js

# Araç şunları gösterecek:
# 📤 Dışa Aktarım Seçenekleri:
# 1) Detaylı JSON raporu kaydet (token-analysis-report.json)
# 2) LLM bağlam dosyası oluştur (llm-context.json)
# 3) LLM bağlamını clipboard'a kopyala
# 4) Dışa aktarım yok (geç)
#
# 🤔 Hangi dışa aktarım seçeneğini istiyorsunuz? (1-4):
```

Bu etkileşimli mod, analiz sonuçlarınızı ihtiyacınız olan formatta dışa aktarma fırsatını kaçırmamanızı sağlar.

## Include ve Exclude Modları

Token calculator iki tamamlayıcı filtreleme modu destekler:

### EXCLUDE Modu (.contextignore)

- Yalnızca `.contextignore` mevcut olduğunda **varsayılan mod**
- Ignore desenlerine uyan dosyalar **hariç** tüm dosyaları dahil eder
- Geleneksel gitignore tarzı hariç tutma mantığı

### INCLUDE Modu (.contextinclude)

- **Öncelik modu** - `.contextinclude` mevcut olduğunda, `.contextignore` göz ardı edilir
- **Yalnızca** include desenlerine uyan dosyaları dahil eder
- Belirli dosya seçimi için daha kesin kontrol
- Odaklanmış analiz setleri oluşturmak için mükemmel

### Mod Önceliği

1. `.contextinclude` mevcutsa → **INCLUDE modu** (`.contextignore` göz ardı edilir)
2. Yalnızca `.contextignore` mevcutsa → **EXCLUDE modu**
3. Hiçbiri mevcut değilse → Tüm dosyaları dahil et (yalnızca `.gitignore` saygı göster)

### Kullanım Örneği

```bash
# EXCLUDE modu: .contextignore'daki desenler hariç herşeyi dahil et
rm token-analysis/.contextinclude  # Include dosyasını kaldır
node token-analysis/token-calculator.js

# INCLUDE modu: Yalnızca .contextinclude'daki desenleri dahil et
# (otomatik olarak .contextignore'u göz ardı eder)
node token-analysis/token-calculator.js
```

### Yardım ve Seçenekler

```bash
node token-analysis/token-calculator.js --help
```

### Mevcut Seçenekler

- `--save-report`, `-s` - Detaylı JSON raporu kaydet
- `--verbose`, `-v` - Analiz edilen her dosyayı token sayısıyla listele
- `--context-export` - LLM bağlam dosya listesi oluştur (llm-context.json olarak kaydeder)
- `--context-clipboard` - LLM bağlamını doğrudan clipboard'a kopyala
- `-o`, `--output FORMAT` - Bağlam formatı: json (varsayılan), toon, yaml, markdown, csv, xml
- `--help`, `-h` - Yardım mesajını göster
- `--target-model ID` - Hedef model, örn. `claude-sonnet-5-5`, `gpt-6.1-sol`, `gemini-3.8-flash` (tam liste ve fiyatlar için `ctxman --list-llms`; veriler 2026-10-09 tarihinde kontrol edildi)

### Model için token sayımı (`ctxman count`)

Sayım, hedef modelin tiktoken encoding'iyle yapılır: GPT-4o'dan bu yana OpenAI modelleri için
`o200k_base`, diğerleri için `cl100k_base`. Sonuç GPT-5.x'e kadarki OpenAI modelleri için
kesindir; Claude, Gemini ve diğer sağlayıcıların modelleri kendi tokenizer'larını kullandığı (ve
OpenAI GPT-6'nın encoding'ini yayımlamadığı) için bu modellerde sayım yaklaşıktır. `--api` ile
Claude modelleri Anthropic'in count_tokens API'si üzerinden kesin sayılır:

```bash
ctxman count --model gpt-5.5                     # kesin (o200k_base)
ctxman count --model claude-sonnet-5-5           # yaklaşık, --api önerir
ctxman count --model claude-sonnet-5-5 --api     # kesin; @anthropic-ai/sdk ve ANTHROPIC_API_KEY gerekir
ctxman count - --model claude-opus-5-5 --api < digest.txt   # stdin'den gelen metin
```

`--api`, gizli bilgileri maskelenmiş metni Anthropic'e gönderir; sayım ücretsizdir ve yanıt
üretilmez.

### 📦 Kod tabanını tek bir prompt'a paketleme (`ctxman pack`)

`ctxman pack`, önce dizin ağacını, sonra her dosyayı, en sonda da talimatlarınızı tek bir belge
olarak yazar: varsayılan olarak Anthropic'in `<documents>` XML'i; Markdown, düz metin veya JSON da
olabilir.

```bash
ctxman pack -o context.xml                          # ağaç + her dosya, Anthropic XML
ctxman pack --style markdown --copy                 # Markdown olarak panoya
ctxman pack --compress --budget 100k --instructions gorev.md
git ls-files -z -- '*.py' | ctxman pack --stdin -0 --line-numbers
ctxman pack --target-model gpt-6.1-sol --max-tokens 120k -q -o ctx.xml   # CI kontrolü, çıkış kodu 2
ctxman pack --split 150k -o context.xml             # context.1.xml, context.2.xml, ...
```

`--compress` imzaları tutar ve fonksiyon gövdelerini tek satırlık bir yer tutucuyla değiştirir;
`--budget` bütçeyi `ctxman map`ın en üst sıraya koyduğu dosyalarla doldurur ve asla aşmaz; sırlar
maskelenir. Talimatlarınız, Anthropic'in uzun bağlam önerisine uygun olarak uzun içerikten sonra,
en sonda yer alır. Ayrıntılar: [docs/commands/pack.md](docs/commands/pack.md).

### 🗺️ Repo haritası (`ctxman map`)

Bir kod tabanının şekli, sabit bir token bütçesinde: import grafiği üzerinde PageRank (JS/TS,
Python, Go, Java/Kotlin/Scala, C#, PHP, Ruby, C/C++, Rust), son git hareketleri ve sembol
referanslarına göre en önemli dosyalar, her fonksiyon için bir satır (satır, imza, token).

```bash
ctxman map                              # mevcut projenin 2048 token'lık haritası
ctxman map --tokens 4096 --style markdown
ctxman map --focus src/server.js        # üzerinde çalıştığınız dosyanın çevresini öne alır
ctxman map --important-last -o map.txt  # en önemli dosyalar sonda, sorunuzun yanında
```

Ayrıntılar: [docs/commands/map.md](docs/commands/map.md).

### 🔍 Pull request bağlamı (`ctxman pr`)

Bir dal hakkında inceleyicinin (veya modelin) ihtiyaç duyduğu her şey tek belgede: özet, commit
geçmişi, değişen dosyalar, değişen her metodun tam kaynağı, silinen metotlar, diff ve ilgili
testler; sorunuz en sonda.

```bash
ctxman pr                                    # HEAD ile origin/HEAD, main veya master
ctxman pr --base release/2.x --budget 30k    # sığmak için en az önemli kısımları çıkarır
ctxman pr --base main --repo ../billing-api --repo ../checkout-web --budget 24k
ctxman pr --staged --ask "Birleştirmek güvenli mi?" --copy
```

Ayrıntılar: [docs/commands/pr.md](docs/commands/pr.md).

### 🧭 Kod neden böyle? (`ctxman why`)

"Bu neden burada?" sorusunun yerel ve çevrimdışı yanıtı: `ctxman why`, git'in ve reponun bir dosya,
fonksiyon veya satır aralığı hakkında kaydettiklerini toplar.

```bash
ctxman why src/cart.js:total                   # fonksiyon / metot / sınıf (Sinif.metot)
ctxman why src/cart.js#L40-L72 --patches       # satır aralığı, her commit'in diff'iyle
ctxman why lib/server.js --since "1 year ago"  # yeniden adlandırmaları izleyerek tüm dosya
ctxman why billing-api/src/invoice.js:createInvoice --repo ../billing-api --repo ../checkout-web
ctxman why src/cart.js:total --ask "Burada neden yuvarlanıyor?" --budget 8k --copy
```

Kodu değiştiren commit'leri tam mesajlarıyla, referans verilen issue, PR ve ticket'ları (GitHub,
GitLab ve Bitbucket için bağlantılı), ortak yazarları ve inceleyenleri, blame sahipliğini, onunla
birlikte değişen dosyaları, ondan bahseden ADR, doküman, changelog kaydı ve yorumları, içindeki
yapılacak notlarını ve onu kullanan testleri toplar; sırlar maskelenir (`--json` çıktısı ayrıca en
çok 800 karakterlik maskelenmiş alıntı ve token sayısıyla tek tip `Evidence` sözleşmesine uyan
`citations[]` dizisini, Markdown/XML çıktıları ise `[n]` işaretçileriyle sonda `Sources:` /
`<sources>` listesini ve politika denetim kaydını üretir; `normalizeEvidence`, `runSources` ve
`renderCitations` programatik olarak dışa aktarılır; `--discussions` verildiğinde commit -> PR/MR ->
satır içi inceleme yorumları ve kapanan issue'lar zincirini GitHub, GitHub Enterprise ve GitLab
üzerinden `.ctxman/evidence/github.sqlite` içinde `ETag` önbelleğiyle toplar ve çevrimdışı/hız sınırı
durumlarında önbellekten/kısmi yanıtla uyarı üretir; `--chats` ise `.ctxman/policy.json` içinde
`sources.chat.enabled: true` açık olduğunda `keyflip` CLI üzerinden yerel yapay zekâ sohbet
alıntılarını `linkChatToCode` ile dosya, sembol ve commit'lere bağlayarak ekler (varsayılan
yalnızca güçlü bağlantılar; 24 saatlik zaman yakınlığı eşleşmeleri için `--chats-weak`;
MCP/REST üzerinden asla açılmaz). Unblocked gibi platformlar bunu kendi
sunucularında Slack, Jira ve Confluence ile yanıtlar; ctxman makinenizde, git'in ve reponun
bildiklerini kapsar. Ayrıntılar:
[docs/commands/why.md](docs/commands/why.md).

### 🔎 Sıralı arama (`ctxman search`)

```bash
ctxman search "parse config file"            # fonksiyonlar ve kod parçaları üzerinde BM25
ctxman search getUserName --limit 5 --json
```

`getUserName`, `get_user_name` ve `get-user-name` aynı kelimelerle eşleşir. Aynı motor MCP
`search_code` aracının (`type: "ranked"`) arkasındadır; `get_symbol` bir fonksiyonun tam kaynağını
adıyla döndürür.

### 🗂️ İş ve Oturum Özetleri (`ctxman digest`)

Tam iş çıktılarını yerel depoda (`~/.ctxman/digests` veya `CTXMAN_DIGEST_DIR`; dizin izni `700`,
dosya izni `600`) saklayın, kısa özet (`done`/`result`/`open`/`needs`) alın ve yalnızca gereken
satır aralıklarını veya desen eşleşmelerini okuyun:

```bash
ctxman digest write --id gorev-1 --done "testler gecti" < cikti.txt
ctxman digest read gorev-1 --lines 120-130
ctxman digest read gorev-1 --grep "HATA"
ctxman digest list
```

> **Uyarı:** `digest write` girdiyi olduğu gibi (maskeleme yapmadan) kaydeder; parola veya özel
> anahtarları özetlere yazmayın. Ayrıntılar: [docs/commands/digest.md](docs/commands/digest.md).

### 🔌 MCP sunucusu kurulumu (`ctxman mcp`)

```bash
ctxman mcp install --client claude-desktop   # veya claude-code, cursor, vscode, windsurf
ctxman mcp install --client claude-code --scope project --root .
ctxman mcp config --client cursor            # yalnızca yapılandırma parçasını yazdırır
ctxman mcp                                   # sunucuyu çalıştırır (stdio)
```

Kurulum, istemcinin yapılandırmasıyla birleştirir ve önceki dosyanın `.bak` yedeğini tutar.
`--root`, tüm araçları tek bir dizinle sınırlar. Araçlar: `analyze_codebase`, `generate_context`,
`git_diff`, `search_code`, `list_methods`, `repo_map`, `pr_context`, `get_symbol`, `count_tokens`,
`explain_history`, `pack_context`, `check_policy`, `audit_log`, `ask_codebase`, `digest_read`. Ayrıntılar:
[docs/commands/mcp.md](docs/commands/mcp.md).

### 🛡️ Dışa aktarma politikası ve denetim kaydı

Repodaki bir politika (`.ctxman/policy.json`) veya bir kurumun `CTXMAN_POLICY` ile gösterdiği
dosya; CLI, REST API ve MCP sunucusu için aynı şekilde uygulanır:

```bash
ctxman policy init       # başlangıç politikası: .env, anahtarlar ve secrets/ engellenir, maskeleme zorunlu
ctxman policy check      # doğrular ve geçerli politikayı gösterir (çoklu depo için --repo DIR)
ctxman audit             # ne, ne zaman, kim tarafından, kaç token dışa aktarıldı (çoklu depo için --repo DIR)
ctxman --cli --respect-ignore-files .cursorignore,.aiexclude   # diğer AI araçlarının ignore dosyaları
```

Engellenen dosyalar analizden tamamen çıkar; `--no-redact` ve sınırı aşan dışa aktarmalar
reddedilir (çıkış kodu 3); her dışa aktarma, içeriği değil yazılanın özetini (hash) içeren bir
denetim kaydına eklenir. Bu bir ekip ve kurum denetimidir, yerel bir kullanıcıya karşı bir engel
değildir. Ayrıntılar: [docs/commands/policy.md](docs/commands/policy.md).

### 🤖 CI ve Docker

```yaml
- uses: hakkisagdic/ctxman@main # bir sürüm etiketine veya commit'e sabitleyin
  with:
    changed-since: ${{ github.event.pull_request.base.sha }}
    max-tokens: 50000 # bu bütçenin üstünde iş başarısız olur
    target-model: claude-sonnet-5-5
```

```bash
docker build -t ctxman .
docker run --rm -v "$PWD:/work" ctxman --cli
docker run -i --rm -v "$PWD:/work" ctxman mcp --root /work   # stdio üzerinden MCP
```

Ayrıntılar: [docs/commands/ci.md](docs/commands/ci.md).

## LLM Bağlam Dışa Aktarımı

Token calculator, LLM tüketimi için optimize edilmiş dosya listeleri oluşturabilir.

### Bağlam Formatı

- **İçerik**: Proje metadata'sı ve klasöre göre gruplanmış dosya yolları; `-m` bunların yerine
  satır numarası ve token sayısıyla metotları listeler
- **Format**: Varsayılan JSON; `-o toon|yaml|markdown|csv|xml` başka bir kodlama seçer
- **Her yerde aynı**: Pano, `llm-context.<format>` dosyasının içeriğinin aynısını alır
- **Kullanım**: `--context-clipboard` veya `--context-export`

### Özellikler

- **Dizin gruplama** - Her klasör, dosya adlarıyla bir kez listelenir
- **TOON kodlaması** - `-o toon` resmi TOON kodlayıcısını kullanır: JSON'dan daha az token
- **Metot seviyesi** - `-m` her metodu satır numarası ve token sayısıyla ekler
- **Çapraz platform clipboard** - macOS, Linux ve Windows'ta çalışır, gerekirse dosyaya yazar

### Kullanım

```bash
# Minimal LLM bağlamı oluştur ve llm-context.json'a kaydet
ctxman --context-export

# Minimal bağlamı doğrudan clipboard'a kopyala
ctxman --context-clipboard

# Normal analiz ile birleştir
ctxman --save-report --context-clipboard
```

### Çıktı Format Örnekleri

**Kompakt Format (JSON - 2.3k karakter):**

```json
{
  "project": {
    "root": "cloudstack-go-mcp-proxy",
    "totalFiles": 64,
    "totalTokens": 181480
  },
  "paths": {
    "utility-mcp/src/server/": ["CloudStackUtilityMCP.js"],
    "utility-mcp/src/handlers/": [
      "workflow-handlers.js",
      "tool-handlers.js",
      "analytics-handler.js"
    ],
    "utility-mcp/src/utils/": ["security.js", "usage-tracker.js", "cache-warming.js"]
  }
}
```

### Kullanım Durumları

1. **LLM Entegrasyonu** - Tam proje bağlamı ile AI asistanları için yapılandırılmış veri
2. **Programatik İşleme** - Otomatik araçlar ve scriptler için JSON formatı
3. **Bağlam Paylaşımı** - Clipboard ve dosya dışa aktarımlarında aynı format
4. **Geliştirme İş Akışları** - CI/CD ve otomasyon için tutarlı yapı

**Genel Kullanım Durumları:**

- Geliştirme iş akışı entegrasyonu
- CI/CD pipeline bağlam oluşturma
- Otomatik dokümantasyon güncellemeleri
- Proje sağlık izleme

## Yapılandırma

### .contextignore Dosyası (EXCLUDE Modu)

`.contextignore` dosyası ana uygulama analizi için önceden yapılandırılmıştır:

```bash
# Mevcut odak: Sadece utility-mcp/src/ içindeki ana JS dosyaları
# Hariç tutulanlar:
**/*.md              # Tüm dokümantasyon
**/*.json            # Tüm yapılandırma dosyaları
**/*.yml             # Tüm YAML dosyaları
infrastructure/**    # Altyapı kodu
workflows/**         # İş akışı tanımları
docs/**              # Dokümantasyon dizini
token-analysis/**    # Analiz araçlarının kendisi
utility-mcp/scripts/** # Yardımcı scriptler
utility-mcp/src/workflows/** # İş akışı JS dosyaları
utility-mcp/src/testing/**   # Test yardımcıları
```

### .contextinclude Dosyası (INCLUDE Modu)

`.contextinclude` dosyası kesin dosya seçimi sağlar:

```bash
# Yalnızca ana JavaScript dosyalarını dahil et
# Bu tam olarak 64 dosya üretmelidir

# Ana giriş noktasını dahil et
utility-mcp/index.js

# Workflows ve testing hariç tüm src JavaScript dosyalarını dahil et
utility-mcp/src/**/*.js

# Belirli alt dizinleri hariç tut (olumsuzlama kullanarak)
!utility-mcp/src/workflows/**
!utility-mcp/src/testing/**
```

### Özel Yapılandırma Oluşturma

**EXCLUDE modu için** (`.contextignore` düzenle):

```bash
# Daha fazla dosya tipini dahil etmek için satırları kaldır
# Belirli dosyaları hariç tutmak için desen ekle

# Örnek: Dokümantasyonu dahil et
# **/*.md    <- bu satırı yorum satırı yap veya kaldır

# Örnek: Belirli büyük dosyaları hariç tut
your-large-file.js
specific-directory/**
```

**INCLUDE modu için** (`.contextinclude` oluştur):

```bash
# Belirli dosyaları veya desenleri dahil et
src/**/*.js          # src'deki tüm JS dosyaları
config/*.json        # Yalnızca config dosyaları
docs/api/**/*.md     # Yalnızca API dokümantasyonu

# Geniş desenlerden hariç tutmak için olumsuzlama kullan
src/**/*.js
!src/legacy/**       # Eski kodu hariç tut
!src/**/*.test.js    # Test dosyalarını hariç tut
```

## Yapılandırma Dosyası Önceliği

1. **`.gitignore`** (proje kökü) - Standart git hariç tutmaları (her zaman saygı görülür)
2. **`.contextinclude`** (token-analysis/) - INCLUDE modu (en yüksek öncelik)
3. **`.contextignore`** (token-analysis/) - EXCLUDE modu (include dosyası olmadığında kullanılır)
4. **`.contextignore`** (proje kökü) - Yedek EXCLUDE modu konumu

## Kurulum

tiktoken, ctxman'in bağımlılıkları arasında olduğu için token sayımı kurulumdan hemen sonra
çalışır (OpenAI modelleri için kesin, diğer sağlayıcılar için yaklaşık). tiktoken
yüklenemezse araç akıllı tahmine geçer (~%95 doğruluk).

`ctxman count --api` ile Claude için kesin sayım yapmak isterseniz Anthropic SDK'sını kurup API
anahtarınızı tanımlayın:

```bash
npm install -g @anthropic-ai/sdk   # global ctxman için; projeye kurulu ctxman için -g olmadan
export ANTHROPIC_API_KEY=sk-ant-...
```

## Çıktı Örneği

```
🎯 PROJE TOKEN ANALİZ RAPORU
================================================================================
📊 Analiz edilen toplam dosya: 64
🔢 Toplam token: 181,480
💾 Toplam boyut: 0.78 MB
📄 Toplam satır: 28,721
📈 Dosya başına ortalama token: 2,836
🚫 .gitignore tarafından yok sayılan dosyalar: 11,912
📋 Calculator kuralları tarafından yok sayılan dosyalar: 198

📋 DOSYA TİPİNE GÖRE:
--------------------------------------------------------------------------------
Uzantı           Dosyalar      Tokenlar   Boyut (KB)    Satırlar
--------------------------------------------------------------------------------
.js                  64     181,480       799.8    28,721

🏆 TOKEN SAYISINA GÖRE EN BÜYÜK 5 DOSYA:
--------------------------------------------------------------------------------
 1.   12,388 token (%6.8) - utility-mcp/src/server/CloudStackUtilityMCP.js
 2.   11,007 token (%6.1) - utility-mcp/src/handlers/workflow-handlers.js
 3.    7,814 token (%4.3) - utility-mcp/src/utils/security.js
 4.    6,669 token (%3.7) - utility-mcp/src/handlers/tool-handlers.js
 5.    5,640 token (%3.1) - utility-mcp/src/ci-cd/pipeline-integration.js
```

## Bağlam Yönetimi

LLM bağlam penceresi optimizasyonu için mükemmel:

- **181k token** = Sadece ana uygulama mantığı
- **Temiz analiz** = Dokümantasyon, yapılandırma veya derleme dosyalarından gürültü yok
- **Odaklanmış geliştirme** = AI destekli geliştirme için temel kod
- **Bağlam verimliliği** = Token başına maksimum faydalı kod
- **Çift mod esnekliği** = Kesin include/exclude kontrolü
- **Kompakt dışa aktarım** = Klasöre göre gruplanmış yollar, JSON veya TOON olarak, sık AI etkileşimleri için

## Entegrasyon

Bu aracı şunlara entegre edebilirsiniz:

- Kod boyutu izleme için CI/CD pipeline'ları
- Token bütçesi kontrolleri için pre-commit hook'ları
- Dokümantasyon oluşturma iş akışları
- Kod kalitesi kapıları
- LLM bağlam hazırlama iş akışları
- Geliştirme ortamı kurulumu

## Sorun Giderme

### Include ve Exclude Mod Sorunları

- **INCLUDE modu aktif**: EXCLUDE modunu kullanmak için `.contextinclude` dosyasını kaldırın
- **Yanlış dosyalar dahil**: `.contextinclude` dosyasının var olup olmadığını kontrol edin (önceliğe sahip)
- **Mod karışıklığı**: Hangi modun aktif olduğunu görmek için verbose modu kullanın

### Desenler Çalışmıyor

- Ignore/include desen dosyalarında satır içi yorum olmadığından emin olun
- Dizin desenleri (`docs/`) yerine dosya desenleri (`docs/**`) kullanın
- Verbose mod ile belirli desenleri test edin
- Desen sözdizimini kontrol edin: rekursif için `**`, tek seviye için `*`

### Token Sayısı Sorunları

- **Çok yüksek**: Verbose mod ile dahil edilen dosyaları gözden geçirin, hariç tutma desenleri ekleyin
- **Çok düşük**: Önemli dosyaların hariç tutulup tutulmadığını kontrol edin, desenleri gözden geçirin
- **Tutarsız**: Hangi modun aktif olduğunu doğrulayın (include vs exclude)

### Beklenen Dosyalar Eksik

- Dosyaların `.gitignore` tarafından hariç tutulup tutulmadığını kontrol edin (her zaman saygı görülür)
- Context ignore/include desenlerini doğrulayın
- Dosyaların metin dosyaları olarak tanındığından emin olun
- Hariç tutma nedenlerini görmek için verbose modu kullanın

## Dil Desteği

- **İngilizce**: `README.md`
- **Türkçe**: `README-tr.md` (bu dosya)

## Gelişmiş Kullanım

### Özel Analiz Senaryoları

```bash
# Sadana dokümantasyon analizi için geçici yapılandırma
# .contextignore dosyasını yedekleyin, sadece *.md hariç tutmayı kaldırın

# CI/CD için otomatik rapor
ctxman --cli --save-report

# Geliştirme için detaylı analiz
ctxman --cli --verbose --save-report
```

### Performans İpuçları

- tiktoken encoder'ı ilk sayımda bir kez oluşturulur (~150 ms), sonra yeniden kullanılır
- JSON raporları büyük projeler için disk alanı kullanır
- `.contextignore` desenlerini optimize edin

---

_❤️ ile Hakkı Sağdıç tarafından oluşturulmuştur_
