# Changelog

All notable changes to the Ctxman will be documented in this file.

## [Unreleased]

## [3.5.0] - 2026-12-28

### Changed (security)

- **KVKK/BDDK PII Masking Default-ON Across Exports (`lib/utils/secret-redactor.js`, FAB-3558)**:
  - **EN**: Enabled PII masking (`TCKN`, `TR_IBAN`, `CREDIT_CARD`, `TR_PHONE`, `EMAIL`, and git author emails while keeping author names) by default across all export paths (`--gitingest`, `--gitingest-from-report`, `--gitingest-from-context`, `cm-gitingest`/`ctxman github`, `--context-export` in json/markdown/toon, `--save-report` method content, `pack`, `focus`, `map`, `pr`, `who`, `why`, `search`, `diagnose`, `task`, `ask`, `count --api`, MCP/REST, and watch sync) using centralized `resolveRedactPII` precedence (`--no-redact-pii` CLI flag > `.ctxman/policy.json` `redactPII` > `~/.ctxman/config.json` `redactPII` > `true`).
  - **TR**: KVKK/BDDK kişisel veri maskelemesi (`TCKN`, `TR_IBAN`, `CREDIT_CARD`, `TR_PHONE`, `EMAIL` ve yazar adını koruyarak git yazar e-postaları) merkezi `resolveRedactPII` önceliği (`--no-redact-pii` CLI bayrağı > `.ctxman/policy.json` `redactPII` > `~/.ctxman/config.json` `redactPII` > `true`) ile tüm dışa aktarım yollarında varsayılan açık hâle getirildi.

### Added

- **Offline Cited Research (`ctxman research`, `lib/research/`, MCP `research`)**:
  - **EN**: Added `ctxman research "<query>" [path]`, the `research` MCP tool (21 MCP tools total) and the programmatic `research` export to search source code, git history, local AI chats and local notes offline and return ranked, deduplicated, secret-redacted citations within a token budget (`--budget`, default 1500; `--limit`, default 10), with `--sources`, `--repo`, `--json` and `--output`, export policy enforcement and audit logging; the chat source stays off until the export policy enables it.
  - **TR**: Kaynak kod, git geçmişi, yerel yapay zekâ sohbetleri ve yerel notlarda çevrimdışı arama yapıp sıralı, tekilleştirilmiş ve sırları maskelenmiş alıntıları token bütçesi içinde (`--budget`, varsayılan 1500; `--limit`, varsayılan 10) döndüren `ctxman research "<sorgu>" [yol]` komutu, `research` MCP aracı (toplam 21 MCP aracı) ve programatik `research` dışa aktarımı eklendi; `--sources`, `--repo`, `--json` ve `--output` seçenekleri, dışa aktarma politikası ve denetim kaydı desteklenir; sohbet kaynağı politika açmadıkça kapalıdır.

- **JWT & Session Cookie Security Auditor (`lib/security/jwt-auditor.js`, F20-1)**:
  - **EN**: Added `auditJwtSecurityConfig` (exported from `index.js` with TypeScript types) to flag `alg-none`, `verify-missing-claims` (no audience or issuer check, or `ignoreExpiration: true`), `weak-hmac-secret` and `cookie-flags` (session cookies without HttpOnly or Secure) in JavaScript and TypeScript files; the report gives only the length of a weak secret, never its value.
  - **TR**: JavaScript ve TypeScript dosyalarında `alg-none`, `verify-missing-claims` (audience/issuer denetimi yok ya da `ignoreExpiration: true`), `weak-hmac-secret` ve `cookie-flags` (HttpOnly ya da Secure eksik oturum çerezi) bulgularını raporlayan `auditJwtSecurityConfig` eklendi (`index.js`, TypeScript tipleriyle); rapor zayıf sırrın değerini değil yalnız uzunluğunu yazar.

- **Unbounded Pagination Auditor (`lib/architecture/unbounded-pagination.js`, F20-4)**:
  - **EN**: Added `auditUnboundedPagination` (exported from `index.js` with TypeScript types) to flag `unbounded-find` (`findMany`, `findAll`, `getMany` and model `find` calls without a limit), `sql-no-limit` (`SELECT` without `LIMIT`, `FETCH FIRST`, `TOP` or an id filter) and `client-limit-unclamped` (a client-supplied limit without an upper bound) in JavaScript and TypeScript files.
  - **TR**: JavaScript ve TypeScript dosyalarında `unbounded-find` (sınırsız `findMany`, `findAll`, `getMany` ve model `find` çağrıları), `sql-no-limit` (`LIMIT`, `FETCH FIRST`, `TOP` ya da kimlik süzgeci olmayan `SELECT`) ve `client-limit-unclamped` (üst sınırı olmayan istemci limiti) bulgularını raporlayan `auditUnboundedPagination` eklendi (`index.js`, TypeScript tipleriyle).

- **Dependency Abandonment Risk Assessor (`lib/security/dependency-abandonment.js`, F20-5)**:
  - **EN**: Added `assessDependencyAbandonmentRisk` (exported from `index.js` with TypeScript types in `index.d.ts`) as a pure, offline analyzer over caller-supplied package metadata to flag `archived-or-deprecated`, `stale-release` (730/1460-day defaults), and `single-maintainer` risks, counting missing or unparseable fields in `unknownCount` and copying only package names and versions into the report.
  - **TR**: Çağıranın sağladığı paket üst verisi üzerinde ağ çağrısı yapmadan çalışan `assessDependencyAbandonmentRisk` (`lib/security/dependency-abandonment.js`, `index.js`, `index.d.ts`) eklendi; `archived-or-deprecated`, `stale-release` (varsayılan 730/1460 gün) ve `single-maintainer` risklerini puanlar, eksik/ayrıştırılamayan alanları `unknownCount` içinde sayar ve rapora yalnız paket adları ile sürümlerini yazar.

- **Comment & Empty-Line Stripping (`lib/pack/strip-comments.js`, `ctxman pack --remove-comments`, `--remove-empty-lines`)**:
  - **EN**: Added `stripComments` (`lib/pack/strip-comments.js`) and wired `--remove-comments` and `--remove-empty-lines` into `packContext` (`lib/pack/index.js`) and `bin/cm-pack.js`, using `code-lexer.js` to drop comments without touching strings, regexes, or `#!` shebangs, composing `lineMap` with `--compress` so `--line-numbers` keeps original line numbers, and printing a token-savings summary on stderr.
  - **TR**: `lib/pack/strip-comments.js` içine `stripComments` eklendi ve `packContext` (`lib/pack/index.js`) ile `bin/cm-pack.js` üzerinde `--remove-comments` ve `--remove-empty-lines` seçenekleri bağlandı; `code-lexer.js` ile metin dizilerine, düzenli ifadelere ve `#!` satırına dokunmadan yorum ve boş satırları temizler, `--compress` ile birleşen satır haritası sayesinde `--line-numbers` ile özgün satır numaralarını korur ve stderr üzerinde tasarruf özeti yazar.

- **Dockerfile Hardening Auditor (`lib/security/dockerfile-hardening.js`, F20-3)**:
  - **EN**: Added `auditDockerfileHardening` (exported from `index.js` with TypeScript types) to flag `root-user`, `unpinned-base-image` and `secret-in-env` in `Dockerfile`, `Dockerfile.*` and `*.dockerfile` files; secret values are never copied into the report.
  - **TR**: `auditDockerfileHardening` eklendi; `Dockerfile`, `Dockerfile.*` ve `*.dockerfile` dosyalarında `root-user`, `unpinned-base-image` ve `secret-in-env` bulgularını raporlar; sır değerleri rapora asla kopyalanmaz.

- **AI Code Smells & Swallowed-Error Detector (`lib/analyzers/ai-code-smells.js`, F20-2)**:
  - **EN**: Added `detectAiCodeSmells` (exported from `index.js` with TypeScript types in `index.d.ts`) to scan `.js`, `.mjs`, `.cjs`, `.ts`, `.tsx`, and `.jsx` files (skipping `*.test.*`, `*.spec.*`, and `__tests__/`) for `empty-catch` (empty or comment-only `catch` blocks), `placeholder-todo` (`TODO`/`FIXME` implement/stub/later/not-implemented comments and `throw new Error('not implemented')`), and `fake-constant-return` (`return true|false|null|0|[]` with `mock`/`stub`/`fake`/`placeholder` comments).
  - **TR**: `.js`, `.mjs`, `.cjs`, `.ts`, `.tsx` ve `.jsx` dosyalarında (`*.test.*`, `*.spec.*` ve `__tests__/` hariç) içi boş/yalnız yorum içeren `catch` bloklarını (`empty-catch`), yer tutucu `TODO`/`FIXME` ve `throw new Error('not implemented')` kalıplarını (`placeholder-todo`) ve sahte sabit dönüşlerini (`fake-constant-return`) yakalayan `detectAiCodeSmells` (`lib/analyzers/ai-code-smells.js`, `index.js`, `index.d.ts`) eklendi.

- **Chat-to-Code Linker (`lib/evidence/chat-linker.js`, `ctxman why --chats-weak`)**:
  - **EN**: Added `linkChatToCode` (exported from `lib/evidence/index.js` and `index.js`) to attach `links[]` (`path`, `symbol`, `sha`, `time`) to local chat evidence parts: normalizes `\` path separators, links unique bare basenames while ignoring ambiguous basenames and deleted/nonexistent paths, validates exact symbols via `lookupSymbols`, verifies commit SHAs against `history.commits` first with `git cat-file -e` fallback (rejecting ambiguous short SHAs), and scores 24-hour commit time proximity as low-confidence weak links. Wired into `ctxman why` (strong links only by default; `--chats-weak` retains time-only matches while keeping policy and MCP/REST guards intact), Markdown/XML/JSON rendering, and `normalizeEvidence`.
  - **TR**: Yerel sohbet alıntılarına `links[]` (`path`, `symbol`, `sha`, `time`) ekleyen `linkChatToCode` (`lib/evidence/index.js` ve `index.js`) eklendi: `\` yol ayırıcılarını normalize eder, tekil dosya taban adlarını bağlayıp belirsiz/silinmiş/olmayan yolları eler, `lookupSymbols` ile tam sembolleri doğrular, commit SHA'larını önce `history.commits` üzerinden ardından `git cat-file -e` ile kontrol eder (belirsiz kısa SHA'ları reddeder) ve 24 saatlik commit zaman yakınlığını düşük güvenli zayıf bağlantı olarak işaretler. `ctxman why` (varsayılan güçlü bağlantılar; `--chats-weak` ile zaman-yakınlığı eşleşmeleri, politika ve MCP/REST kısıtları korunarak), Markdown/XML/JSON çıktısı ve `normalizeEvidence` ile entegre edildi.

- **Local Chat Evidence Source via `keyflip` (`lib/evidence/sources/chat.js`, `ctxman why --chats`)**:
  - **EN**: Added opt-in `createChatEvidenceSource` (`id: 'chat'`) and `ctxman why --chats` (disabled by default in both CLI and export policy) to cite local AI-assistant conversations through `keyflip conv search --json --limit N --no-subagents` with client-side `hit.cwd` repository filtering, secret redaction before 800-character truncation, `sources.chat.enabled` policy schema validation (organisation `false` overrides project `true`), `privateSources: ["chat"]` audit logging without conversation text, and strict exclusion from MCP `explain_history` and REST `/api/v1/why`.
  - **TR**: Yerel yapay zekâ sohbet geçmişini `keyflip conv search --json --limit N --no-subagents` üzerinden okuyup depo kökü (`hit.cwd`) süzgeci ve 800 karakter sınırı öncesi sır maskelemesiyle `kind: "chat"` alıntılarına dönüştüren `createChatEvidenceSource` ve varsayılan kapalı `ctxman why --chats` seçeneği eklendi; `.ctxman/policy.json` ve `CTXMAN_POLICY` için `sources.chat.enabled` (kurum `false` ayarı proje `true` ayarını ezer), denetim kaydında metinsiz `privateSources: ["chat"]` işareti ve MCP/REST uçlarından tam yalıtım sağlandı.

### Fixed

- **Redaction Gaps (`lib/utils/secret-redactor.js`)**:
  - **EN**: Truncated private keys without an `END` footer, lowercase Turkish IBANs, and Luhn-valid card numbers grouped 4-6-5 (Amex) or 4-6-4 are now masked.
  - **TR**: `END` satırı olmayan yarım özel anahtarlar, küçük harfli TR IBAN'lar ve 4-6-5 (Amex) ya da 4-6-4 gruplu, Luhn doğrulamasını geçen kart numaraları artık maskelenir.

- **MCP Resource Reads Confined to the Project Root (`lib/api/mcp/resources.js`)**:
  - **EN**: Reading a `file://codebase/...` resource now resolves symbolic links and refuses a file or directory link that leads outside the project; links that stay inside the project still work.
  - **TR**: `file://codebase/...` kaynağı okunurken sembolik bağlar çözülür ve proje dışına çıkan dosya ya da klasör bağları reddedilir; proje içinde kalan bağlar çalışmaya devam eder.

- **`.gitignore` Rules Match Git (`lib/parsers/gitignore-parser.js`)**:
  - **EN**: Patterns with a slash in the middle are anchored to the root, and character classes (`[a-c]`, `[!a]`), escaped leading `\#` and `\!`, and escaped trailing spaces are supported; the same parser reads `.contextignore` and `.contextinclude`.
  - **TR**: Ortasında eğik çizgi olan desenler köke sabitlenir; karakter sınıfları (`[a-c]`, `[!a]`), baştaki kaçışlı `\#` ve `\!` ile sondaki kaçışlı boşluklar desteklenir; aynı ayrıştırıcı `.contextignore` ve `.contextinclude` dosyalarını da okur.

- **Git Branch, Path & URL Checks (`lib/utils/git-utils.js`, MCP `git_diff`)**:
  - **EN**: `ctxman github` accepts only `github.com` URLs with plain owner and repository names, reads branch names that contain slashes from `/tree/` URLs, and refuses unsafe branch names before git runs; the MCP `git_diff` tool refuses unsafe refs, and file paths are passed to git after `--`.
  - **TR**: `ctxman github` yalnız `github.com` adreslerini ve düz sahip/depo adlarını kabul eder, `/tree/` adreslerinden eğik çizgi içeren dal adlarını okur ve güvensiz dal adlarını git çalışmadan reddeder; MCP `git_diff` aracı güvensiz referansları reddeder ve dosya yolları git'e `--` sonrasında verilir.

- **Call Graph Comment & String Stripping (`lib/map/call-graph.js`)**:
  - **EN**: The call graph now strips comments and strings with the shared code lexer, so quotes inside regex literals, Python docstrings and `//` division, and C# verbatim strings no longer add false calls or hide real ones.
  - **TR**: Çağrı grafiği yorum ve metinleri ortak kod ayrıştırıcısıyla ayıklar; düzenli ifade içindeki tırnaklar, Python docstring'leri ve `//` bölmesi ile C# verbatim metinleri artık sahte çağrı üretmez, gerçek çağrıları gizlemez.

## [3.4.0] - 2026-11-22

### Added

- **Analysis modules for impact, architecture, security, PR and task planning (phases 5-19, exported from `index.js` and `index.d.ts`)**:
  - Added a prompt cache optimizer (`lib/pack/cache-optimizer.js`), a blast radius simulator (`ctxman impact`, `lib/impact`), architecture drift, delta pack and taint flow analysis, a semantic dead-symbol hunter, a multi-LLM cost router, an atomic PR splitter, an LCOV risk mapper, documentation drift detection, a patch verifier, a circular dependency unwinder, a license gate, a cross-repo contract checker and a bisect context pack.
  - Added further analyzers under `lib/architecture`, `lib/security`, `lib/pr`, `lib/task`, `lib/who`, `lib/policy`, `lib/rag` and `lib/workspace`, including semantic clones, bus factor, environment drift, prompt shield, semver analyzer, entropy scanner, deploy gate, slopsquat and typosquat auditors, secret rotation, cognitive load and rollback runbook generation; several are also exposed as REST endpoints.

- **GitHub & GitLab PR/MR Evidence Source with SQLite ETag Cache (`lib/evidence/sources/`, `ctxman why --discussions`)**:
  - **EN**: Added `createGitHubEvidenceSource` (`lib/evidence/sources/github.js`), `createGitLabEvidenceSource` (`lib/evidence/sources/gitlab.js`), and `EvidenceHttpCache` (`lib/evidence/sources/github-cache.js`, `node:sqlite` at `.ctxman/evidence/github.sqlite`, gitignored) to traverse commit -> PR/MR -> review comments (including inline diff comments) -> closed issues with `ETag`/`If-None-Match` revalidation, `--since` cache reuse, token lookup (`GITHUB_TOKEN` -> `GH_TOKEN` -> `gh auth token`; `GITLAB_TOKEN` -> `GL_TOKEN`, never cached or logged), GitHub Enterprise `/api/v3`, self-hosted GitLab `/api/v4` (`--provider`), and partial/offline degradation into `warnings[]`.
  - **TR**: Commit -> PR/MR -> inceleme yorumları (satır içi diff yorumları dahil) -> kapanan issue zincirini `ETag`/`If-None-Match` doğrulaması ve `--since` yenilemesiyle `.ctxman/evidence/github.sqlite` (`node:sqlite`, `.gitignore`'a eklendi) içinde önbellekleyen `createGitHubEvidenceSource`, `createGitLabEvidenceSource` ve `EvidenceHttpCache` eklendi; `GITHUB_TOKEN`/`GH_TOKEN`/`gh auth token` ile `GITLAB_TOKEN`/`GL_TOKEN` okunur (hiçbir yere yazılmaz), GitHub Enterprise `/api/v3`, kendi sunucusu GitLab `/api/v4` (`--provider`) ve çevrimdışı/hız sınırı durumlarında kısmi sonuç + uyarı desteklenir.

- **Uniform Evidence Contract & Citations (`lib/evidence/`, `ctxman why`)**:
  - **EN**: Added the uniform `Evidence` contract (`normalizeEvidence`, `EVIDENCE_KINDS`, secret-redacted excerpts capped at 800 characters, token counts), `runSources` connector runner (5 s per-source timeout, error isolation into `warnings[]`, injected export-policy filtering, deterministic ordering), `buildCitations`/`renderCitations`, `citations[]` and finding `citation`/`citationId` links in `ctxman why --json` (`bin/cli.js why`, `explainHistory`, `index.js`, `index.d.ts`), `[n]` citation markers plus trailing `Sources:` / `<sources>` lists in Markdown and XML with stale-marker stripping under `--budget`, and one `recordExport` audit event when export policy enables `audit`.
  - **TR**: Tek tip `Evidence` sözleşmesi (`normalizeEvidence`, `EVIDENCE_KINDS`, sır maskeli ve en çok 800 karakterlik `excerpt`, token hesabı), `runSources` bağlayıcı yürütücüsü (kaynak başına 5 sn zaman aşımı, `warnings[]` hata yalıtımı, dışa aktarma politikası süzgeci, deterministik sıralama), `buildCitations`/`renderCitations`, `bin/cli.js why` / `ctxman why --json` çıktısında `citations[]` ile bulgu `citation`/`citationId` bağlantıları (`explainHistory`, `index.js`, `index.d.ts`), Markdown ve XML çıktılarında `[n]` işaretçileri ile sonda `Sources:` / `<sources>` listesi (`--budget` altında geçersiz işaretçi temizliğiyle) ve dışa aktarma politikası `audit` ayarını açtığında tekil `recordExport` denetim kaydı eklendi.
- **Work & Session Digests (`ctxman digest`, `lib/context/`, MCP `digest_read`)**:
  - **EN**: Added offline, Node-builtin `ctxman digest` (`write`, `read`, `list`), programmatic exports (`writeDigest`, `readDigest`, `listDigests`) in `index.js` and `index.d.ts`, strict store isolation (`0700`/`0600` permissions, `..` and symlink escape rejection), 1-based `--lines` and capped JS regex `--grep`, and the `digest_read` MCP tool (20 MCP tools total).
  - **TR**: Çevrimdışı, yalnızca Node yerleşikleriyle çalışan `ctxman digest` (`write`, `read`, `list`), `index.js` ve `index.d.ts` üzerinde `writeDigest`/`readDigest`/`listDigests` dışa aktarımları, sıkı depo sınır denetimi (`0700`/`0600` izinleri, `..` ve sembolik bağ kaçışı reddi), satır numaralı `--lines`/`--grep` okuma ve 20. MCP aracı `digest_read` eklendi.

### Changed

- Replaced unverified "complete" claims in the README and docs with statements backed by code and local tests.
- CI now runs on pushes to `main` and on pull requests only, with a single test workflow.
- The pre-push hook can run an optional private-value scan before the test suite.

### Fixed

- Tests no longer inherit the git environment (`GIT_DIR` and related variables) exported by git hooks, so a push can no longer point test repositories at the real repository.
- Bumped `hono` and `@hono/node-server` in the lockfile to resolve reported advisories.

## [3.3.0] - 2026-11-13

### Added

- **Usage Metering, Plan Quotas, Invoices & `iyzico` Payment Provider (`lib/billing`, REST `/api/v1/billing/*`)**:
  - Added `PLANS` (`free`, `pro`, `team`, `enterprise`), `TOPUP_PACKS`, `BillingStore` (SQLite-backed subscriptions, usage metering, quota checks, overage calculation, invoice generation, and webhook idempotency), `QuotaExceededError` (HTTP `402`), and `IyzicoProvider` / `MockPaymentProvider`.
  - Added REST endpoints `GET /api/v1/billing/plans`, `GET /api/v1/billing/subscription`, `POST /api/v1/billing/checkout`, `POST /api/v1/billing/webhook`, `GET /api/v1/billing/usage`, and `GET /api/v1/billing/invoices`, plus quota enforcement in `POST /api/v1/context` and `POST /api/v1/pack`.
- **KVKK & BDDK PII Redaction & Compliance Policy Presets (`redactPII`, `ctxman policy init --preset kvkk-bddk|soc2`)**:
  - Added deterministic Turkish National ID (`TCKN` 10th/11th digit checksum via `isValidTCKN`), Turkish `TR` IBAN (`kvkk-tr-iban`), Luhn-validated credit/debit card (`isValidLuhn`, `bddk-credit-card`), email (`kvkk-email`), and Turkish mobile phone (`kvkk-tr-phone`) redaction in `lib/utils/secret-redactor.js`.
  - Added `redactPII` and `compliancePreset` policy support and `ctxman policy init --preset kvkk-bddk` / `--preset soc2`.
- **Project Rules & Agent Instructions Auto-Discovery (`--include-rules`, `GET /api/v1/rules`)**:
  - Added `discoverProjectRules` and `formatProjectRulesSection` in `lib/pack/rules-discovery.js` to automatically discover and redact `AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*.mdc`, `.github/copilot-instructions.md`, and `.windsurfrules`.
  - Wired `--include-rules` into `ctxman pack`, `ctxman task`, `packWorkspace`, `POST /api/v1/pack`, `POST /api/v1/task`, and `GET /api/v1/rules`.
- **REST API v1 Knowledge Graph Endpoint (`GET /api/v1/graph`)**:
  - Added `GET /api/v1/graph` (`path`, `repos`, `file`, `query`, `depth`, `limit`, `refresh`) in `lib/api/rest/server.js` for full parity with MCP `query_knowledge_graph`.
- **PR Review Risk/Confidence Score, Scoped Rules & Mermaid Flowchart (`ctxman pr`, `lib/pr/pr-intelligence.js`)**:
  - Added deterministic `riskScore` (0–100), `confidenceScore` (1–5), `riskFactors`, `.ctxman/rules.json` scoped rules evaluation (`pathPattern`, `forbidPattern`, `requireTest`, `maxFileAdditions` -> `ruleViolations`), and automatic `flowchart LR` `mermaidDiagram` generation across Markdown, XML, and JSON outputs.
- **Remote Git Repository Direct Analysis & Packing (`--remote <spec>`, `--branch <ref>`)**:
  - Added `withRemoteRepo`, `cloneRemoteRepo`, and `resolveRemoteGitUrl` in `lib/utils/remote-repo.js` supporting `owner/repo`, `github:owner/repo`, `gitlab:owner/repo`, `https://...`, and `file://` with shallow clone (`--depth 1`) and automatic cleanup in `ctxman pack`, `ctxman map`, `GET /api/v1/map`, and `POST /api/v1/pack`.
- **OASIS SARIF v2.1.0 Report Output (`ctxman policy check --format sarif`, `GET /api/v1/policy?format=sarif`)**:
  - Added `buildSarifReport` in `lib/policy/sarif.js` converting policy validation errors, export violations, secret/PII findings, and PR rule violations into standard SARIF v2.1.0 JSON for GitHub Security, GitLab SAST, and Kondukto CI gates.

## [3.2.8] - 2026-11-10

### Added

- **19/19 MCP & CLI Multi-Repository Workspace Parity (`ctxman count --repo`, `countForModel`, and all 19 MCP tools)**:
  - `ctxman count --repo <dir>` (`countForModel` `options.repos` & MCP `count_tokens` `repos`): counts tokens across multi-repository workspaces under `<alias>/<path>`, enforces per-repository `.gitignore`, `.contextignore`, and `.ctxman/policy.json` deny rules, redacts secrets before `--api` calls, and reports a per-repository token/file breakdown (`repos: [{ alias, root, files, localTokens, tokens, percentOfWindow }]`).
  - Added `repos` (`string[]`) support to `analyze_codebase`, `generate_context`, `git_diff`, `list_methods`, `count_tokens`, and line-level `search_code` (`regex`/`substring`), completing 100% multi-repository workspace support across all 19 MCP tools with `--root` sandbox and per-repo export policy enforcement.

## [3.2.7] - 2026-11-10

### Fixed

- **Lazy `node:sqlite` Loading & Clean CLI `stderr`**: `SqliteVectorStore` and `lib/why/analyzer-bridge.js` now lazy-load `node:sqlite` (`DatabaseSync`) on demand and suppress Node's `ExperimentalWarning: SQLite is an experimental feature` on load so CLI commands (`ctxman map`, `ctxman pr`, `ctxman pack`, etc.) never emit experimental warnings to `stderr`.
- **Serverless Website Config Import in Root CI**: Decoupled `website/.vitepress/config.js` from runtime `vitepress` package resolution (`defineConfig`) so `test/website-and-docs.test.js` runs cleanly in root CI environments without requiring a separate `website/node_modules` install.

## [3.2.6] - 2026-11-09

### Added

- **Multi-Repo Code Archaeology, PR Review, Policy Validation & Audit Logs (`why --repo`, `pr --repo`, `policy check --repo`, `audit --repo`)**:
  - `ctxman why --repo <dir>` (`explainHistory` `options.repos` & MCP `explain_history` `repos`): resolves `<alias>/<path>[:symbol|#Lstart-Lend]` targets across workspace repositories (including from a non-git parent directory), runs git history, blame ownership, and co-change coupling in the target file's owning repository, discovers cross-repository ADRs, changelogs, docs, code comments, and tests under `<alias>/<path>`, and enforces per-repo `.ctxman/policy.json` deny rules.
  - `ctxman pr --repo <dir>` (`buildPrContext` `options.repos` & MCP `pr_context` `repos`): merges commits (tagged with `[<alias>]` / `repo`), `<alias>/<path>`-namespaced changed files, changed/deleted methods, unified diffs, and related tests across repositories under one shared token budget, skipping sibling repositories missing a branch/ref with a warning while enforcing per-repo policies.
  - `ctxman policy check --repo <dir>` (`checkWorkspacePolicies` & MCP `check_policy` `repos`): validates `.ctxman/policy.json` and `CTXMAN_POLICY` across all workspace repositories without early abort, reporting per-repo status/errors and computing effective workspace-wide limits (`requireRedaction`, minimum `maxExportTokens`, intersected `allowedTargetModels`).
  - `ctxman audit --repo <dir>` (`readWorkspaceAuditLogs` & MCP `audit_log` `repos`): merges and deduplicates export audit logs across workspace repositories in chronological order with a `REPO` table column and `repo` JSON field (rejecting `--file` + `--repo` with exit code `2`), exported from `ctxman` with TypeScript definitions in `index.d.ts`.

## [3.2.5] - 2026-11-09

### Added

- **Multi-Repo Expert Finder, Semantic Ask & Symbol Lookup (`who --repo`, `ask --repo`, `get_symbol`)**:
  - `ctxman who --repo <dir>` (`findExperts` `options.repos` & MCP `find_experts` `repos`): resolves `<alias>/<path>[:symbol|#Lstart-Lend]`, directory, and BM25 topic targets across multiple repositories, aggregates surviving `git blame -w` share, recency-decayed commits, and `CODEOWNERS` stewardship per author, and enforces per-repo `.ctxman/policy.json` deny rules.
  - `ctxman ask --repo <dir>` (`askCodebase` `options.repos` & MCP `ask_codebase` `repos`): indexes and queries chunks across multiple workspace repositories in the local SQLite semantic vector store (`.ctxman/self-knowledge/index.sqlite`) under `<alias>/<path>` namespaces with per-repo policy enforcement and secret redaction.
  - `getSymbol` `options.repos` & MCP `get_symbol` `repos`: resolves functions, methods, and classes across multiple repositories under `<alias>/<path>` (and optional `file: "<alias>/<path>"` filtering) with fuzzy cross-repo suggestions.

### Fixed

- Hardened subprocess and workspace tests under heavy CPU load (`MultiRepoManager.generateRepoId` monotonic ID generation, direct subcommand spawning in `test/workspace-multi-repo.test.js`, and 60s Vitest timeouts).

## [3.2.4] - 2026-11-09

### Added

- **Multi-Repo Neighborhood Focus, Task Context & Failure Diagnosis (`buildWorkspaceGraph`, `focus --repo`, `task --repo`, `diagnose --repo`)**:
  - Added and exported `buildWorkspaceGraph` in `lib/workspace/index.js`, uniting intra-repo imports, cross-repo package/alias/relative imports (`<alias>/...`, `@<alias>/...`, `@<scope>/<alias>/...`, `<pkgName>/...`, and sibling relative paths), and cross-repository AST symbol call graph edges (`<aliasA>/<path>:caller -> <aliasB>/<path>:callee` via `buildCallGraph`).
  - `ctxman focus --repo <dir>` (`focusContext` `options.repos` & MCP `focus_context` `repos`): resolves `<alias>/<path>[:symbol]` targets across workspace repositories, traverses cross-repo import and symbol call-graph neighborhoods, and packs results via `packWorkspace` with per-repo `enforceWorkspacePolicies`.
  - `ctxman task --repo <dir>` (`buildTaskContext` `options.repos` & MCP `task_context` `repos`): combines `searchWorkspace` seed discovery, `buildWorkspaceGraph` 1-hop and 2-hop cross-repo call/import expansion, and `mapWorkspace` architectural overview under a shared token budget.
  - `ctxman diagnose --repo <dir>` (`diagnoseFailure` `options.repos` & MCP `diagnose_failure` `repos`): resolves stack trace frames across multiple repositories, collects 1-hop cross-repo call/import neighbors, and queries `explainHistory` git history in each implicated file's owning repository.

## [3.2.3] - 2026-11-09

### Added

- **Cross-Repo Live Watch & Knowledge Graph Synchronization (`ctxman watch --repo`, `FileWatcher`, `IncrementalAnalyzer`, MCP `query_knowledge_graph`)**:
  - Added multi-repository workspace support (`options.repos`) to `FileWatcher` and `IncrementalAnalyzer` (`resolveWorkspaceRepos`), namespacing watched files, SQLite RAG embeddings, and knowledge graph nodes under `<alias>/<path>`.
  - Resolved cross-repository import edges (`<aliasA>/<file> -> <aliasB>/<file>`) across `@<alias>/...`, `<alias>/...`, `@<scope>/<alias>/...`, and relative sibling paths alongside cross-repo symbol reference scoring (`symbolRefs`).
  - Enforced per-repository `.ctxman/policy.json` deny rules (`isPathDenied`) and gitignore rules across all watched repositories, and added repeatable `--repo <dir>` to `ctxman watch` and `repos` to MCP `query_knowledge_graph`.

### Fixed

- Stabilized macOS `FSEvents` debounce settle handling in watch integration tests (`test/ignore-rules-integration.test.js`).

## [3.2.2] - 2026-11-05

### Added

- **Cross-File AST Symbol Call Graph (`buildCallGraph`, `map`, `focus`, `task`, `diagnose`)**:
  - Added `lib/map/call-graph.js` (`buildCallGraph`, `extractFileCallSites`, `extractCallsFromSource`, `stripCommentsAndStrings`) to extract comment/string-stripped symbol call sites per method and resolve cross-file `caller -> callee` edges across direct imports, 1-hop barrel re-exports (`index.js` / `index.ts`), and unique repository-wide symbols.
  - `ctxman map`: added `-c, --call-graph` and `--focus <file:symbol>` support, annotating mapped methods with `-> path:callee`, rendering `file:caller -> file:callee` in `--graph --call-graph` and dashed call edges in `--style dot --call-graph`, and personalizing PageRank toward direct symbol call neighbors (weight `0.85`).
  - `ctxman focus`: added `<file>:<symbol>`, `-s, --symbol`, `--calls-only`, `--callers-only`, and `--calls` / `--no-calls` (plus MCP `focus_context` `symbol` and `callGraph` parameters), traversing intra-file helper closures and cross-file symbol call edges while prioritizing direct symbol call neighbors under token budgets.
  - `ctxman task` & `ctxman diagnose`: prioritized 1-hop and 2-hop cross-file AST symbol call edges (including intra-file helper closures and barrel re-exports) in `buildTaskContext` and `diagnoseFailure`, added `--calls` / `--no-calls` CLI flags, and annotated `## Related 1-Hop Neighborhood` in diagnosis reports with `caller -> callee` relationships.

### Fixed

- Added `buildCallGraph` TypeScript declaration to `index.d.ts`.

## [3.2.1] - 2026-11-05

### Added

- **Incremental Watch RAG & Knowledge Graph Sync (`ctxman watch`)**:
  - `IncrementalAnalyzer` synchronizes changed and deleted files into `SqliteVectorStore` in real time during watch mode: re-chunks and upserts vectors for modified files, updates `graph_nodes` and `graph_edges` import relationships with `resolveImport`, and prunes removed files via `deleteByFilePath()` and `deleteGraphFile()`.
  - Enforces `.ctxman/policy.json` deny rules and `redactSecrets` Data Shield before persisting any vector chunk or graph node.
- **Knowledge Graph MCP Tool (`query_knowledge_graph` — 19-Tool MCP Server)**:
  - Added `query_knowledge_graph` to `MCPServer` (expanding `ctxman mcp` to 19 tools), supporting directional `N`-hop neighborhood traversal (`direction: "both" | "imports" | "importers"`, `depth: 1..5`), symbol substring filtering, and top-degree hub ranking.
  - Queries the live in-memory `IncrementalAnalyzer` graph cache when active and automatically falls back to persisted `SqliteVectorStore` `graph_nodes` and `graph_edges` tables in `.ctxman/rag-index/index.sqlite`.
- **MCP `explain_history` Institutional Memory Parity**:
  - Added `analyzer` and `analyzerDb` options to the `explain_history` MCP tool with `--root` sandbox validation.
- **Architecture Decision Records & Cross-Repo Knowledge Graph Documentation**:
  - Added ADR catalog (`docs/adr/ADR_CATALOG.md`, `ADR-001`, `ADR-002`, `ADR-003`), cross-repo knowledge graph summary (`docs/adr/knowledge-graph.md`), and VitePress pages (`/adr`, `/knowledge-graph`, `/tr/adr`, `/tr/knowledge-graph`) with `query_knowledge_graph` Mermaid architecture flowcharts and EN/TR API reference examples.

### Fixed

- Isolated LLM auto-detection environment variables in tests and stabilized broken-pipe timeout handling.
- Updated `explain_history` MCP input schema regression test in `test/why.test.js`.

## [3.2.0] - 2026-10-30

### Added

- **Zero-Native-Binary SqliteVectorStore & AutoEmbeddingProvider**:
  - `SqliteVectorStore` using Node 22/24 built-in `node:sqlite` (`DatabaseSync`), storing chunks, metadata, and float32 vector embeddings in `<storePath>/index.sqlite` with SHA-256 incremental upsert (skips unchanged content) and exact cosine similarity search.
  - `LocalHashEmbeddingProvider`: deterministic 256-dimensional L2-normalized feature-hashing over identifier tokens and character trigrams, zero dependencies, 100% offline.
  - `AutoEmbeddingProvider`: uses `@xenova/transformers` if installed and `CTXMAN_EMBEDDER !== 'local'`, otherwise seamlessly falls back to `LocalHashEmbeddingProvider` without model download or network failure.
  - Registered `'sqlite'` as default store in `VectorStoreFactory` and `lib/rag/ask.js` (`ctxman ask` and `ctxman search --hybrid` work completely offline with zero optional binary packages).
- **Task-Driven Auto Context (`ctxman task` + `buildTaskContext` + MCP `task_context`)**:
  - Discovers seed files and symbols via `hybridSearch`.
  - Gathers 1-hop full code and 2-hop compressed signatures around seeds, combined with architectural `renderRepoMap` overview.
  - Fitted strictly within `--budget` (default 32000, supporting shorthand like `32k`), enforcing `.ctxman/policy.json` (`Scanner` deny rules) and `redactSecrets` Data Shield.
  - Formats: markdown, json, xml. CLI `ctxman task`, library `buildTaskContext()`, and MCP tool `task_context`.
- **Failure / Stack-Trace Root-Cause Bundle (`ctxman diagnose` + `diagnoseFailure` + MCP `diagnose_failure`)**:
  - Parses stack trace frames across Node/TS/JS, Python (`File "...", line N`), Go, Rust, Java/C#, Vitest failure lines.
  - Resolves in-repo files safely inside project root.
  - Extracts enclosing method code window, 1-hop neighborhood, and recent git history (`explainHistory`) within `--budget` (default 24000).
  - CLI `ctxman diagnose`, library `diagnoseFailure()`, and MCP tool `diagnose_failure`.
- **Expert Finder (`ctxman who` + `findExperts` + MCP `find_experts`)**:
  - Ranks code and domain experts across files, symbols (`file:symbol`), line ranges (`file#L10-L40`), directories, and natural-language topics by fusing surviving `git blame -w` line share (`0.45`), recency-decayed commits (`0.35`, 90-day half-life), total commits (`0.20`), and `CODEOWNERS` stewardship (`+0.15`).
  - Library `findExperts()`, `WhoError`; CLI `ctxman who`; MCP tool `find_experts` (18-tool MCP listing).
- **Institutional Memory Bridge (`ctxman why --analyzer-db` / `--analyzer`)**:
  - `lib/why/analyzer-bridge.js` queries `@plansmithai/analyzer`'s SQLite `documents` table (`.plansmith/analyzer.sqlite`) for matching file and symbol references across commits, PRs, issues, Slack, Linear, and Jira.
  - Attaches secret-redacted `institutionalCitations` to `explainHistory` output, CLI `ctxman why`, and budget trimming.
- **Focused Import Neighborhood (`ctxman focus` + `focusContext` + MCP `focus_context`)**:
  - `ctxman focus <file>[:symbol] [--depth N]` packs a target file or symbol together with its `N`-hop import neighborhood (`--direction both|imports|importers`, directional BFS avoiding shared-hub explosion) within `--budget`, always ranking the target file first. Library `focusContext()`, `describeFocus()`, `FocusError`; MCP tool `focus_context`.
- **GitHub & GitLab Discussion Enrichment (`ctxman why --discussions`)**:
  - Enriches git history explanations with GitHub REST API v3 (and GHE) and GitLab REST API v4 pull-request, merge-request, and issue discussion threads (`--max-discussions`, `--max-comments`), secret-redacted and dropped cleanly before commits under tight token budgets. Library `fetchDiscussions()`; MCP `explain_history` `discussions` and `maxDiscussions` options.
- **Hybrid BM25 + Semantic Search (`ctxman search --hybrid`)**:
  - Combines BM25 code-chunk ranking with local semantic vector search via Reciprocal Rank Fusion (`1 / (k + rank)`), projecting file-level semantic hits onto code chunks and degrading cleanly to BM25 (`degraded: true`) when optional vector dependencies are absent. Library `hybridSearch()`; MCP `search_code` `type: "hybrid"` and `type: "substring"`.
- **Multi-Repository Workspace Support (`--repo <dir>`)**:
  - Cross-repository `ctxman map`, `ctxman search`, and `ctxman pack`, and `repos` on MCP `repo_map`, `search_code`, and `pack_context`: merges multiple repositories under `<alias>/<path>` namespaces within a single shared token budget while enforcing per-repository export policies and MCP `--root` sandboxing. Library `resolveWorkspaceRepos()`, `mapWorkspace()`, `searchWorkspace()`, `packWorkspace()`.
- **Public API & TypeScript Definitions**:
  - Exported `SqliteVectorStore`, `LocalHashEmbeddingProvider`, `AutoEmbeddingProvider`, `buildTaskContext`, `diagnoseFailure`, `findExperts`, `WhoError`, `queryAnalyzerCitations`, `focusContext`, `describeFocus`, `FocusError`, `hybridSearch`, `fetchDiscussions`, `resolveWorkspaceRepos`, `mapWorkspace`, `searchWorkspace`, `packWorkspace`, and v3 core modules (`Scanner`, `Analyzer`, `ContextBuilder`, `Reporter`, `CacheManager`, `PluginManager`, `LanguagePlugin`, `ExporterPlugin`, `GitClient`, `DiffAnalyzer`, `BlameTracker`, `FileWatcher`, `IncrementalAnalyzer`, `APIServer`, `MCPServer`) from `index.js` with full TypeScript signatures in `index.d.ts`.

### Changed

- `CacheManager` is now wired into `Analyzer`, `TokenCalculator` (`--cache` / `--no-cache`), and `MCPServer`, using SHA-256 discriminated keys and exact `mtimeMs` + `size` invalidation; `.context-cache/` is ignored by default.
- Model profiles checked (2026-10-30): `gpt-4-turbo` marked `retired` (retired 2026-09-30) with `gpt-5.5` as its replacement.
- Dependencies updated across root, `website/`, and `desktop-app/`, and the stale `website/public/CNAME` file was removed.

### Fixed

- `task_context` and `diagnose_failure` MCP tools now accept `args.dir` or default to `process.cwd()` when `path` is omitted.
- Enforced strict token budget ceilings and pure JSON stdout in `ctxman task`.

## [3.1.1] - 2026-10-15

### Added

- MCP tools `check_policy` (the effective export policy, or why it is invalid), `audit_log`
  (exports recorded in the policy's audit log) and `ask_codebase` (semantic search, as
  `ctxman ask`). Library `askCodebase()` in `lib/rag/ask.js`.

### Changed

- GitHub Actions move to the majors that run on Node 24 (checkout v7, setup-node v7, CodeQL
  v4, artifact, pages and Docker actions). The ctxman GitHub Action turns off setup-node's
  automatic cache.
- The npm package's homepage is the website.

### Fixed

- `ctxman ask` indexed files left out by `.gitignore`, `.contextignore` and the export policy,
  and printed snippets without redacting secrets. Denied files are no longer indexed or shown
  (also from an index built earlier), and snippets are redacted.
- A line break in a logged message started what looked like a new entry in the log file; it
  is now written escaped.
- The npm publish workflow waits for the registry to list a new version before verifying it.
- The project detector's glob matching escaped only dots, so other regex characters in a
  pattern (`+`, `?`, parentheses) changed its meaning or threw; only `*` is a wildcard now.
- `ctxman init` (config generator) creates files exclusively, so a file that appears between
  the check and the write is not overwritten without `--force`; the performance dashboard
  reads its metrics file without a separate existence check.
- The CLI integration tests run the CLI without a shell, and the Vitest HTML report that had
  been committed under `html/` is removed and ignored.

## [3.1.0] - 2026-10-14

### Added

- `ctxman pack`: file contents in one LLM-ready document (Anthropic `<documents>` XML, Markdown,
  plain, JSON) with the tree first and instructions last; `--compress` (signatures only),
  `--budget` (ranked by `ctxman map`, never exceeded), `--split`, `--target-model` fit, a
  `--max-tokens` CI guard (exit 2) and `--stdin`/`-0` file lists; secrets redacted. Library
  `packContext`; MCP tool `pack_context`.
- `ctxman map`: ranked repository map within a token budget. PageRank over the import graph
  (JS/TS, Python, Go, Java/Kotlin/Scala, C#, PHP, Ruby, C/C++, Rust) blended with git change
  frequency and symbol references; `--focus`, `--important-last`, text/markdown/json/dot,
  `--graph`. Library: `buildRepoGraph`, `rankFiles`, `renderRepoMap`; MCP tool `repo_map`.
- `ctxman pr`: review context for a branch, the staged changes or the working tree: summary,
  commit log, changed files, full source of changed and deleted methods, the diff and related
  tests, with `--budget`, `--ask`, markdown/xml/json. Library: `buildPrContext`; MCP tool
  `pr_context`.
- `ctxman why <file>[:symbol|#L10-L40]`: offline "why is the code like this?" context from git
  history: commits with full messages, linked issues, PRs and tickets, trailers, blame ownership,
  co-change coupling, related ADRs, docs and comments, TODOs and tests, as markdown, xml or json
  within a token budget. Library `explainHistory()`; MCP tool `explain_history`.
- `ctxman search`: ranked (BM25) search over methods and code chunks, with identifier splitting;
  the MCP `search_code` tool takes `type: "ranked"`, and the new `get_symbol` tool returns a
  function's source by name.
- MCP tool `count_tokens`: token count of a project or a text for a model and the fit in its
  window.
- `ctxman mcp`: starts the MCP server; `ctxman mcp install|uninstall|config --client` writes the
  configuration of Claude Desktop, Claude Code, Cursor, VS Code and Windsurf (with a `.bak` of the
  previous file); `--root` confines every tool to one directory.
- Export policy (`.ctxman/policy.json`, or `CTXMAN_POLICY` for an organisation): deny rules,
  required redaction, an export token limit and allowed target models, enforced by the CLI, the
  REST API and the MCP server; an audit log of every export; `ctxman policy check|init`,
  `ctxman audit`, and `--respect-ignore-files` for other AI tools' ignore files (`.cursorignore`,
  `.aiexclude`, `.aiderignore` and others).
- GitHub Action (`uses: hakkisagdic/ctxman@<ref>`): token counts, a token budget that fails the
  job, model fit, a job summary and an optional context artifact. A Docker image (`Dockerfile`,
  published to ghcr.io on release tags) for the CLI and the MCP server.
- `ctxman count [path|-] --model ID [--api] [--json]`: token count of a project or piped text for
  a model, checked against its context window. `--api` counts Claude models exactly through
  Anthropic's count_tokens endpoint (secrets are redacted before sending).
- `--list-llms` shows context window, output limit, price and status per model; `--all` adds
  retired models.
- GitIngest digests mask known credential formats (cloud/API keys, tokens, PEM private keys) as
  `[REDACTED:<type>]` by default; `--no-redact` keeps them.
- `TokenCalculator.analyze()` for scan + analysis without console output or exports.

### Changed

- Model data refreshed (checked 2026-10-09): 44 current models from Anthropic, OpenAI, Google,
  DeepSeek, Mistral, xAI, Qwen and Meta with the providers' API ids, windows, output limits, prices
  (including long-prompt rates) and status. Old ids such as `claude-sonnet-4.5` still resolve;
  deprecated and retired models warn and name a replacement. The default target model is
  `claude-sonnet-5-5`.
- `--estimate-cost` reads prices from the model profiles, applies long-prompt rates and caps the
  assumed response at the model's output limit.
- Counting uses `o200k_base` for OpenAI models since GPT-4o (`cl100k_base` otherwise), and counts
  for models with their own tokenizers are labelled approximate.
- tiktoken is a regular dependency, so a default install counts exactly.
- Node.js 22 or newer is required (Node 20 reached end of life on 2026-04-30); CI tests 22.x and
  24.x.
- `@xenova/transformers` and `@lancedb/lancedb` are optional dependencies, loaded only by
  `ctxman ask`; install with `--omit=optional` to skip them (451 MB → 55 MB).
- `@toon-format/toon` 4.1.1: `ToonFormatter.encodeAsync()` now writes an empty array as `key: []`.
- Token counting reuses one tiktoken encoder: ~20-25x faster analysis when tiktoken is installed.
- REST API (`ctxman serve`): CORS is off unless `--cors` is given, and on a loopback host requests
  with a foreign `Host` header get 403 (DNS rebinding).
- MCP HTTP transport (`bin/mcp-server.js --transport=sse`): binds to 127.0.0.1 with `Host`
  validation, CORS only with `--cors`, `--host=` to bind elsewhere.
- `-o/--output` sets the format of `--context-export`/`--context-clipboard` (JSON by default), and
  TOON output uses the official `@toon-format/toon` encoder.

### Fixed

- `ctxman pr` and `ctxman why` (and the MCP `pr_context` / `explain_history` tools) leave files denied by the export policy out; `why` on a denied file exits with code 3
- Per-method token counts no longer stop at `{}` in parameter defaults or destructuring
  (`log(level, meta = {}) {`), which counted such methods at a few tokens.
- `ctxman --cli | head` and the other commands that print to stdout exit quietly when the pipe
  closes instead of crashing with EPIPE.
- **Security:** git commands run without a shell, and user-supplied refs (REST `?since=`, MCP
  `git_diff`, `--changed-since`, `ctxman github` branches) are validated before reaching git.
- `ctxman github` and the update scripts crashed on start (CommonJS `require` in ESM).
- Watch mode failed on every changed file, and `GET /api/v1/methods` returned 500 (`path` not
  imported).
- Error and fallback paths in the CLI, init wizard, LSP server and updater threw
  `ReferenceError`.
- npm audit advisories (proxy-addr, sharp, @modelcontextprotocol/sdk, qs, hono and others).
- The release workflow validates the tag against `package.json` and takes notes from this file.
- Added the missing LICENSE file and repository metadata.
- `**` in `.gitignore`/`.contextignore`/`.contextinclude` patterns did not cross directories, and
  `.contextinclude` (include mode) and watch-mode ignore checks did not apply.
- `--changed-only`/`--changed-since` analyzed the whole repository instead of the changed files.
- `--chunk` wrote a single digest instead of chunk files.
- `ctxman github`: the branch from the URL or `--branch` is cloned, and a GitHub API error (rate
  limit, private repository) no longer crashes the command.
- The `targetModel` from `~/.ctxman/config.json` is read again, and files skipped by
  `.contextignore`/`.contextinclude` are counted separately from `.gitignore`.
- MCP: `file://` resources stay inside the project, refuse non-source files such as `.env` and
  redact secrets; `search_code` and `list_methods` honour their documented options; the HTTP
  transport answered every request with "Parse error"; the server reports the package version.
- Context token budgets (`targetTokens`, MCP `maxTokens`) are no longer exceeded, and the
  `changed-first` strategy orders by modification time.

## [3.0.0] - 2025-11-05

### 🚀 MAJOR: Platform Foundation - Plugin Architecture & Git Integration

This major release transforms Ctxman from a CLI tool into a comprehensive AI development platform with modular architecture, plugin system, complete Git integration, REST API, and watch mode for real-time analysis.

#### Breaking Changes

**Architecture:**

- Complete modular refactor with new `lib/core/` directory
- Plugin-based system for extensibility
- Event-driven architecture

**No Breaking API Changes:**

- All existing CLI commands work as before
- Backward compatible with v2.3.x configurations
- Existing scripts and integrations continue to work

#### Added

**🏗️ Modular Core (4 modules):**

- `Scanner.js` - File system scanning (2491 files in 100ms)
- `Analyzer.js` - Token & method analysis with parallel processing
- `ContextBuilder.js` - Smart context generation
- `Reporter.js` - Multi-format reports

**🔌 Plugin System:**

- `PluginManager.js` - Lazy-loading plugin management
- `LanguagePlugin` & `ExporterPlugin` base classes
- Auto-discovery from plugin directories
- Event-driven communication

**🔀 Git Integration (3 modules):**

- `GitClient.js` - Git operations
- `DiffAnalyzer.js` - Change impact analysis
- `BlameTracker.js` - Author attribution
- CLI: `--changed-only`, `--changed-since`, `--with-authors`

**👁️ Watch Mode:**

- `FileWatcher.js` - Real-time file watching with debounce
- `IncrementalAnalyzer.js` - Smart re-analysis
- CLI: `ctxman watch`

**⚡ Performance:**

- `CacheManager.js` - Disk/memory caching (>80% hit rate target)
- Parallel processing (4 workers)
- Lazy loading modules

**🌐 REST API:**

- `APIServer.js` - HTTP server (port 3000)
- 6 endpoints: analyze, methods, stats, diff, context, docs
- CLI: `ctxman serve`

#### CLI Enhancements

```bash
# Git Integration
ctxman --changed-only
ctxman --changed-since main
ctxman --with-authors

# Platform
ctxman serve --port 3000
ctxman watch --debounce 1000
```

#### Performance

- Scan: 2491 files in ~100ms
- Analysis: ~30ms/file with cache
- Plugin load: <50ms
- Tests: 12/12 passing ✅

#### New npm Scripts

- `npm run serve` - Start API server
- `npm run watch` - Start watch mode
- `npm run test:v3` - v3.0.0 tests
- `npm run test:git` - Git integration tests
- `npm run test:plugin` - Plugin system tests
- `npm run test:api` - API server tests

---

## [2.3.8] - 2025-11-05

### 🎯 Wizard Profiles System - Named Configurations & Profile Management

This release introduces a powerful wizard profiles system that enables multiple analysis configurations to coexist, with named configurations and easy profile switching.

#### Added

**Wizard Profiles System:**

- ✨ **6 pre-configured analysis profiles** with comprehensive filter sets:
  - 👀 **Code Review** - For reviewing code changes and PRs (~20K-80K tokens)
  - 🔒 **Security Audit** - For security assessments and vulnerability analysis (~15K-60K tokens)
  - 💡 **LLM Explain** - For explaining architecture to AI assistants (~25K-100K tokens)
  - 📚 **Documentation** - For generating API docs and guides (~18K-70K tokens)
  - 🎯 **Minimal** - For quick queries and focused debugging (~5K-25K tokens)
  - 📦 **Full** - For comprehensive codebase analysis (~50K-500K+ tokens)

**Each Profile Contains:**

- `profile.json` - Metadata (name, description, icon, token budgets, best practices)
- `.contextinclude` - File-level include filters
- `.contextignore` - File-level exclude filters
- `.methodinclude` - Method-level include filters
- `.methodignore` - Method-level exclude filters

**Named Configuration System:**

- 📋 **Profile-specific configs**: `.contextinclude-code-review`, `.methodinclude-security-audit`
- 🔄 **Multiple profiles coexist**: Switch between profiles without losing configurations
- ✅ **Active configs**: `.contextinclude` → active profile's configuration
- 🎨 **Custom profiles**: Users can create their own profiles easily

**Wizard Integration:**

- 🧙 **Dynamic profile discovery** - Automatically detects profiles from `.ctxman/wizard-profiles/`
- 📊 **Profile metadata display** - Shows token budgets, descriptions, and best practices
- ⚙️ **Custom option** - Uses existing root config files for one-off analyses
- ✅ **Visual feedback** - Shows copied and active configuration files

**Directory Structure:**

```
.ctxman/
  └── wizard-profiles/         # Active profiles (editable)
      ├── code-review/
      │   ├── profile.json
      │   ├── .contextinclude
      │   ├── .contextignore
      │   ├── .methodinclude
      │   └── .methodignore
      ├── security-audit/
      ├── llm-explain/
      ├── documentation/
      ├── minimal/
      └── full/

examples/
  ├── wizard-profiles/         # Reference backups (restore if needed)
  ├── custom-llm-profiles.example.json
  └── README.md
```

**Profile Switching Workflow:**

```bash
# Run wizard
ctxman --wizard

# Select "Code Review" profile
# System creates:
#   .contextinclude-code-review
#   .contextignore-code-review
#   .methodinclude-code-review
#   .methodignore-code-review
#
# And activates them:
#   .contextinclude   (copy of .contextinclude-code-review)
#   .contextignore    (copy of .contextignore-code-review)
#   .methodinclude    (copy of .methodinclude-code-review)
#   .methodignore     (copy of .methodignore-code-review)

# Later, select "Security Audit" profile
# System creates security-audit named configs
# And switches active configs to security-audit
```

**Manual Profile Management:**

```bash
# Restore default profiles
cp -r examples/wizard-profiles/* .ctxman/wizard-profiles/

# Create custom profile
cp -r .ctxman/wizard-profiles/code-review .ctxman/wizard-profiles/my-profile
# Edit profile.json and filter files
```

#### Technical Implementation

**New Directories:**

- `.ctxman/wizard-profiles/` - Active wizard profiles (6 profiles × 5 files = 30 files)
- `examples/wizard-profiles/` - Reference backup profiles

**New Files:**

- `examples/custom-llm-profiles.example.json` - Moved from .ctxman/
- `examples/README.md` - Comprehensive profile management guide

**Enhanced Files:**

- `lib/ui/wizard.js` - Profile discovery, metadata parsing, named config copying
- `package.json` - Version bump to 2.3.8, includes .ctxman/ and examples/
- `.gitignore` - Ignores named configs (.contextinclude-_, .methodinclude-_)

**New Functions:**

- `discoverProfiles()` - Scans .ctxman/wizard-profiles/ for profiles
- `copyProfileFiles(profilePath, profileId, projectRoot)` - Creates named configs
- Profile metadata loading from profile.json

#### Benefits

**vs Simple File Copying:**

- ✅ **Multiple profiles coexist** - Keep code-review AND security-audit configs simultaneously
- ✅ **Easy switching** - Change profiles without losing previous configurations
- ✅ **Named configs** - Clear which profile each config belongs to
- ✅ **Full control** - Both include AND ignore filters for fine-grained control

**vs Preset System:**

- ✅ **No complex runtime** - Simple file copying, no preset engine needed
- ✅ **Transparent** - Users see exactly what filters are active
- ✅ **Customizable** - Profiles are just files, easy to modify
- ✅ **Versionable** - Profiles can be committed to git for team sharing

**vs Manual Configuration:**

- ✅ **Faster setup** - Pre-configured best practices for common scenarios
- ✅ **Educational** - profile.json documents why filters are chosen
- ✅ **Restorable** - examples/ directory provides backup/reference

#### Token Budget Guidelines

| Profile        | Small Project | Medium Project | Large Project |
| -------------- | ------------- | -------------- | ------------- |
| Minimal        | 5K-10K        | 10K-25K        | 25K-50K       |
| Code Review    | 20K-40K       | 40K-80K        | 80K-150K      |
| Security Audit | 15K-30K       | 30K-60K        | 60K-120K      |
| Documentation  | 18K-35K       | 35K-70K        | 70K-140K      |
| LLM Explain    | 25K-50K       | 50K-100K       | 100K-200K     |
| Full           | 50K-100K      | 100K-250K      | 250K-500K+    |

#### Migration

No migration needed. Existing workflows continue to work:

- Existing `.contextinclude`/`.contextignore` files are respected
- Wizard's "Custom" option uses existing root configurations
- Profiles are optional, not required
- Named configs (`.contextinclude-*`) are automatically ignored by git

---

## [2.3.7] - 2025-11-05

### 🤖 LLM Model Auto-Detection & Optimization

This release introduces automatic LLM model detection and context window optimization - a game-changing feature that automatically configures Ctxman based on your target LLM.

#### Added

**LLM Auto-Detection:**

- ✨ **Automatic model detection** from environment variables (ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_API_KEY)
- 🎯 **9+ built-in LLM profiles** with context window specifications
  - Anthropic: Claude Sonnet 4.5, Claude Opus 4
  - OpenAI: GPT-4 Turbo, GPT-4o, GPT-4o Mini
  - Google: Gemini 1.5 Pro, Gemini 2.0 Flash
  - DeepSeek: DeepSeek Coder, DeepSeek Chat
- 📊 **Context Fit Analysis** - Shows if your repository fits in target LLM's context window
- 🔧 **Custom model support** via `.ctxman/custom-profiles.json`
- 📋 **JSON-based profile system** stored in `.ctxman/llm-profiles.json`

**CLI Enhancements:**

- `--target-model MODEL` - Optimize for specific LLM model
- `--auto-detect-llm` - Auto-detect from environment
- `--list-llms` - List all supported models with details

**Wizard Integration:**

- 🧙 Dynamic LLM model selection in wizard
- ✨ "Auto-detect from environment" option
- Grouped by vendor (Anthropic, OpenAI, Google, etc.)

**Context Fit Analysis Display:**

```
📊 Context Window Analysis:
   Target Model: Claude Sonnet 4.5
   Available Context: 200,000 tokens
   Your Repository: 181,480 tokens

   ✅ PERFECT FIT! Your entire codebase fits in one context.
   💡 Recommendation: Use single-file export (no chunking needed)
```

#### Technical Implementation

**New Files:**

- `.ctxman/llm-profiles.json` - Built-in LLM model profiles
- `.ctxman/custom-profiles.example.json` - Template for custom models
- `lib/utils/llm-detector.js` - LLM detection and optimization logic
- `test/test-llm-detection.js` - Comprehensive test suite (12 tests)

**Updated Files:**

- `lib/ui/wizard.js` - Dynamic model list from JSON config
- `bin/cli.js` - LLM flags and help text
- `lib/analyzers/token-calculator.js` - Context fit analysis display
- `package.json` - v2.3.7

**Architecture:**

- Lazy-loading profile cache for performance (<100ms)
- Fallback to hardcoded profiles if JSON fails
- Merge built-in + custom profiles (custom overrides built-in)
- Performance: Profile loading completes in <50ms

#### Use Cases

**Automatic Optimization:**

```bash
# Set your API key
export ANTHROPIC_API_KEY=sk-...

# Run analysis - automatically detects Claude
ctxman

# Ctxman automatically:
# - Detects Claude Sonnet 4.5
# - Recommends TOON format (40-50% savings)
# - Shows context fit analysis
# - Suggests optimal chunk size
```

**Explicit Model Selection:**

```bash
# Optimize for specific model
ctxman --target-model claude-sonnet-4.5
ctxman --target-model gpt-4o --cli
ctxman --target-model gemini-2.0-flash
```

**Custom Models:**

```json
// .ctxman/custom-profiles.json
{
  "profiles": {
    "my-custom-gpt": {
      "name": "My Fine-Tuned GPT-4",
      "contextWindow": 100000,
      "preferredFormat": "json",
      "chunkStrategy": "smart"
    }
  }
}
```

#### Benefits

1. **Zero Configuration**: Automatically detects your LLM from environment
2. **Optimal Settings**: Recommends best format and chunk size per model
3. **Context Awareness**: Shows if your repo fits in one context
4. **Extensible**: Add custom models via JSON config
5. **Fast**: <100ms detection time, lazy-loaded profiles

#### Migration Notes

**For Users:**

- No breaking changes - all existing commands work as before
- New `--target-model` flag is optional
- Auto-detection is opt-in (requires API key in environment)

**For Developers:**

- LLM profiles stored in `.ctxman/llm-profiles.json`
- Custom profiles: `.ctxman/custom-profiles.json`
- Programmatic API: `LLMDetector.detect()`, `LLMDetector.getProfile()`

---

## [2.3.6] - 2025-11-05

### 🚀 GitHub Integration + Modern Stack Migration

This patch release brings direct GitHub repository support and completes the modernization of the UI stack with React 19 and Ink 6.

#### Added

**GitHub Integration:**

- 🔗 **Direct GitHub Repository Support** - Generate GitIngest from GitHub URLs
  - Support for multiple URL formats (github.com, raw.githubusercontent.com)
  - Automatic shallow cloning for faster processing
  - Branch selection support (defaults to default branch)
  - Auto-cleanup of temporary directories
  - New `cm-gitingest.js` CLI tool: `ctxman github <URL> [options]`
- 📦 **New npm script**: `github` - Quick GitHub repository analysis

#### Enhanced

**Modern Stack Migration:**

- ⚛️ **React 19 Upgrade** - Upgraded from React 18.2.0 to React 19.2.0
  - Latest React features and performance improvements
  - Better TypeScript support
  - Improved server components compatibility
- 🎨 **Ink 6.x Upgrade** - Upgraded from Ink 4.4.1 to Ink 6.4.0
  - React 19 compatibility
  - Better terminal rendering performance
  - Improved error boundaries
  - Enhanced component lifecycle
- 🔄 **Pure ESM Migration** - Complete codebase converted to ES Modules (29 files)
  - All `require()` → `import`
  - All `module.exports` → `export`
  - Better tree-shaking and bundle optimization
  - Modern module system throughout
  - Future-proof architecture
- 🎛️ **Custom SelectInput Component** - Replaced deprecated `ink-select-input`
  - Built-in arrow key navigation
  - Better visual feedback
  - Consistent styling across terminal types
  - No external dependencies

**User Experience:**

- 🧙 **Wizard Mode as Default** - Interactive wizard is now the default interface
  - More user-friendly for new users
  - CLI mode available via `--cli` flag
  - Auto-detection: any analysis flag automatically enables CLI mode
- 🧹 **Clean CLI Output** - Removed startup news/banners
  - Minimal, professional appearance
  - Faster to relevant information
  - Better for automation/scripting
- ⌨️ **Improved Keyboard Navigation** - Better handling across terminal types
  - Consistent behavior on macOS Terminal, iTerm2, VSCode terminal
  - Fixed arrow key detection issues

#### Fixed

**UI/UX Fixes:**

- 🐛 **Visual Artifacts Eliminated** - Removed terminal rendering glitches
  - No more duplicate option display
  - Clean component unmounting
  - Proper cursor positioning
- 🔧 **SelectInput Compatibility** - Fixed issues with deprecated package
  - Custom implementation resolves all compatibility issues
  - Better control over rendering lifecycle
- 💻 **Terminal Compatibility** - Improved across different terminal emulators
  - Better handling of terminal capabilities
  - Graceful fallbacks for limited terminals

**Dependency Updates:**

```json
{
  "react": "^19.2.0", // was: ^18.2.0
  "ink": "^6.4.0", // was: ^4.4.1
  "ink-spinner": "^5.0.0", // compatible with Ink 6
  "ink-text-input": "^6.0.0" // compatible with Ink 6
}
```

#### Migration Notes

**For Users:**

- No breaking changes - all commands work as before
- Default mode is now wizard (use `--cli` for old behavior)
- Better visual experience with modernized UI

**For Developers:**

- All files now use ESM (import/export)
- React 19 and Ink 6 APIs available
- Custom SelectInput component for UI consistency

#### Technical Details

**Files Modified (ESM Migration):**

- 29 files converted to pure ESM
- `lib/` directory: All utility, parser, formatter, analyzer files
- `bin/` directory: All CLI tools
- Test files remain compatible with both systems

**Performance:**

- No performance regression
- UI rendering: <16ms per frame (maintained)
- Startup time: Similar to v2.3.5
- Memory usage: Slightly improved with React 19

---

## [2.3.5] - 2025-11-02

### 🔧 PATCH RELEASES: v2.3.1 through v2.3.5

Comprehensive improvements across TOON optimization, format conversion, chunking, error handling, and stability.

**v2.3.1 - TOON Optimization:**

- Added `validate()` method - Checks balanced braces/brackets
- Added `estimateTokens()` - Token count estimation (~4 chars/token)
- Added `optimize()` - Removes unnecessary whitespace
- Added `minify()` - Ultra-compact output

**v2.3.2 - Format Conversion:**

- New `FormatConverter` class in `lib/utils/format-converter.js`
- CLI: `ctxman convert input.json --from json --to toon`
- Supports: JSON ↔ TOON, JSON ↔ YAML, JSON ↔ CSV, JSON ↔ XML, CSV → JSON
- Batch conversion, auto file extension detection
- Conversion statistics (size, savings, percentage)

**v2.3.3 - GitIngest Chunking:**

- Chunk overlap (default 500 tokens) for context continuity
- Enhanced metadata (languages, directories, cross-refs)
- Shared directory detection between chunks
- Improved context preservation (95%+)

**v2.3.4 - Error Handling:**

- New `ErrorHandler` class in `lib/utils/error-handler.js`
- User-friendly error messages with suggestions
- Optional error logging to file
- Format validation, async error wrapping

**v2.3.5 - Stability & Polish:**

- Performance optimizations
- Documentation updates
- Edge case fixes

#### 📦 New Files

- `lib/utils/format-converter.js` (v2.3.2)
- `lib/utils/error-handler.js` (v2.3.4)

#### 🔄 Updated Files

- `lib/formatters/toon-formatter.js` - Validation & optimization
- `lib/formatters/gitingest-formatter.js` - Overlap & metadata
- `bin/cli.js` - Format conversion command
- `package.json` - v2.3.5

---

## [2.3.0] - 2025-11-02

### 🎉 MAJOR: Phase 1 - Format & Output Enhancement

**Theme:** "Choose Your Format, Love Your Interface"

This release introduces revolutionary output capabilities with the new TOON format achieving 40-50% token reduction, smart GitIngest chunking for large repositories, and a modern interactive terminal UI powered by Ink.

#### ✨ New Features

**1. TOON Format (Tabular Object Oriented Notation)**

- 40-50% token reduction compared to JSON
- Tabular format for arrays of objects
- Compact field declarations
- Hierarchical structure support
- `ToonFormatter` class for encoding/decoding
- Comparison tools to measure savings

**2. Multi-Format Support (8 Formats)**

- **TOON** - Ultra-efficient (40-50% reduction)
- **JSON** - Standard format
- **JSON Compact** - Minified JSON
- **YAML** - Human-readable
- **Markdown** - Documentation-friendly
- **CSV** - Spreadsheet compatible
- **XML** - Enterprise systems
- **GitIngest** - Single-file digest

**3. FormatRegistry System**

- Central registry for all output formatters
- Easy format switching via `--output` flag
- Custom formatter registration support
- Format auto-detection and suggestions
- `--list-formats` command to show all available formats

**4. Smart GitIngest Chunking**

- Multiple chunking strategies:
  - **Smart** - AI-based semantic grouping (directory-aware)
  - **Size** - Fixed token size chunks
  - **File** - One file per chunk
  - **Directory** - One directory per chunk
  - **Dependency** - Import/dependency based (Phase 2)
- Configurable chunk size (default: 100k tokens)
- Cross-chunk reference preservation
- Chunk metadata and navigation
- `--chunk`, `--chunk-strategy`, `--chunk-size` options

**5. Ink-Based Terminal UI**

- React-based interactive components
- Modern, beautiful CLI experience
- Real-time progress indicators
- Interactive wizard mode
- Live dashboard with statistics
- Components:
  - `ProgressBar` - File and token progress
  - `SpinnerWithText` - Task status indicators
  - `Wizard` - Interactive configuration
  - `Dashboard` - Live statistics

**6. Interactive Wizard Mode**

- `--wizard` flag for guided setup
- Use case selection (bug-fix, feature, code-review, etc.)
- Target LLM selection (Claude, GPT-4, Gemini)
- Output format selection
- Visual, step-by-step configuration

**7. Enhanced CLI Options**

```bash
# Format options
-o, --output FORMAT      # Choose output format
--list-formats           # List all formats

# Chunking options
--chunk                  # Enable chunking
--chunk-strategy TYPE    # Chunking strategy
--chunk-size TOKENS      # Max tokens per chunk

# UI options
--simple                 # Simple text output
--dashboard              # Live dashboard mode
--wizard                 # Interactive wizard
```

#### 📦 New Dependencies

- `ink@^4.4.1` - React-based terminal UI
- `ink-spinner@^5.0.0` - Loading spinners
- `ink-select-input@^5.0.0` - Interactive selection
- `ink-text-input@^5.0.1` - Text input component
- `react@^18.2.0` - React library for Ink

#### 🏗️ Architecture Changes

**New Modules:**

```
lib/
├── formatters/
│   ├── toon-formatter.js       (NEW - 350 lines)
│   ├── format-registry.js      (NEW - 450 lines)
│   └── gitingest-formatter.js  (ENHANCED - chunking added)
└── ui/                          (NEW)
    ├── progress-bar.js         (NEW - 80 lines)
    ├── wizard.js               (NEW - 120 lines)
    ├── dashboard.js            (NEW - 100 lines)
    └── index.js                (NEW - UI exports)
```

**Updated Files:**

- `bin/cli.js` - Complete rewrite with new options
- `index.js` - Added ToonFormatter and FormatRegistry exports
- `package.json` - Updated to v2.3.0, added Ink dependencies
- `lib/formatters/gitingest-formatter.js` - Added chunking support

#### 📊 Performance & Metrics

- **TOON Format**: 40-50% token reduction vs JSON
- **Chunking**: Smart grouping preserves 95%+ code relationships
- **UI Rendering**: <16ms per frame (Ink-based)
- **Startup Time**: +50ms (Ink lazy-loading)

#### 🧪 Testing

- Added `test/test-toon-format.js` for TOON encoder testing
- Format comparison tests
- Multi-format encoding validation
- Chunking strategy tests

#### 📚 Documentation

- Updated README with v2.3.0 features
- Added TOON format examples
- Chunking strategy documentation
- Interactive wizard guide
- Format comparison table

#### 🔄 Migration Guide

**From v2.2.0 to v2.3.0:**

No breaking changes! All existing commands work as before.

**New default behavior:**

- Default output format is now TOON (was JSON)
- To use JSON format: `ctxman --output json`

**To take advantage of new features:**

```bash
# Use TOON format (new default)
ctxman

# Try interactive wizard
ctxman --wizard

# Enable chunking for large repos
ctxman --gitingest --chunk

# Use different formats
ctxman --output yaml
ctxman --output csv
```

#### 🎯 Success Metrics (Achieved)

- ✅ TOON achieves 40-50% token reduction
- ✅ 8 output formats supported
- ✅ Smart chunking preserves 95%+ relationships
- ✅ Ink UI renders at <16ms per frame
- ✅ All formats pass validation tests

#### 🔗 Related Documentation

- [Phase 1 Roadmap](../roadmap/PHASE-1.md)
- [TOON Format Specification](https://github.com/toon-format/toon)
- [Ink Documentation](https://github.com/vadimdemedes/ink)

---

## [2.0.0] - 2025-10-13

### 🎉 MAJOR: Modular Architecture Refactoring

Complete architectural overhaul from monolithic (1340 lines) to modular design (236 lines orchestrator + focused modules).

#### Breaking Changes

- **NONE!** All existing APIs maintained for backward compatibility
- `TokenAnalyzer` alias still works (points to `TokenCalculator`)
- All CLI commands unchanged
- All configuration files work as before

#### Architecture Changes

**New Module Structure:**

```
lib/
├── utils/          (4 modules, 337 lines)
│   ├── token-utils.js
│   ├── file-utils.js
│   ├── clipboard-utils.js
│   └── config-utils.js
├── parsers/        (2 modules, 169 lines)
│   ├── method-filter-parser.js
│   └── gitignore-parser.js
├── analyzers/      (2 modules, 701 lines)
│   ├── method-analyzer.js
│   └── token-calculator.js
└── formatters/     (1 module, 260 lines)
    └── gitingest-formatter.js
```

**Main Files:**

- `ctxman.js` - Orchestrator (236 lines, **82.4% reduction**)
- `index.js` - Enhanced public API (48 lines)

#### Code Quality Improvements

**1. Eliminated Duplication:**

- `findConfigFile()` - Removed 2 duplicates → `ConfigUtils.findConfigFile()`
- `initMethodFilter()` - Removed 2 duplicates → `ConfigUtils.initMethodFilter()`
- Token counting - Unified in `TokenUtils.calculate()`
- File detection - Unified in `FileUtils.isText()` / `FileUtils.isCode()`
- Clipboard - Extracted to `ClipboardUtils.copy()`

**2. Single Responsibility:**

- Each module has ONE clear purpose
- Utils are independently reusable
- Better separation of concerns

**3. Better Testability:**

- Utils can be unit tested in isolation
- Dependencies can be mocked
- Clearer test boundaries

#### New Public APIs

**Enhanced Exports:**

```javascript
const {
  // Analyzers
  TokenCalculator,
  TokenAnalyzer, // Alias (backward compat)
  MethodAnalyzer,

  // Parsers
  GitIgnoreParser,
  MethodFilterParser,

  // Formatters
  GitIngestFormatter,

  // Utils (NEW!)
  TokenUtils,
  FileUtils,
  ClipboardUtils,
  ConfigUtils,

  // Functions (NEW!)
  generateDigestFromReport,
  generateDigestFromContext,
} = require('ctxman');
```

**Utility Functions:**

```javascript
// Token utilities
TokenUtils.calculate(content, filePath); // Calculate tokens
TokenUtils.format(1500); // "1.5k"
TokenUtils.hasExactCounting(); // Check tiktoken availability

// File utilities
FileUtils.isText(filePath); // Is text file?
FileUtils.isCode(filePath); // Is code file?
FileUtils.getType(filePath); // Get category

// Clipboard utilities
ClipboardUtils.copy(text); // Cross-platform copy
ClipboardUtils.isAvailable(); // Check availability

// Config utilities
ConfigUtils.findConfigFile(root, name); // Find config
ConfigUtils.detectMethodFilters(root); // Detect method filters
ConfigUtils.getConfigPaths(root); // Get all config paths
```

#### Files Added

- `lib/utils/token-utils.js` - Token counting and formatting
- `lib/utils/file-utils.js` - File type detection
- `lib/utils/clipboard-utils.js` - Clipboard operations
- `lib/utils/config-utils.js` - Configuration discovery
- `lib/parsers/method-filter-parser.js` - Method filtering
- `lib/parsers/gitignore-parser.js` - Git ignore patterns
- `lib/analyzers/method-analyzer.js` - Method extraction
- `lib/analyzers/token-calculator.js` - Main analyzer
- `lib/formatters/gitingest-formatter.js` - Digest formatter
- `REFACTORING_REPORT.md` - Detailed refactoring documentation

#### Performance

- **No regression**: Cold start ~2.5s (unchanged)
- **Memory savings**: 3MB reduction (45MB → 42MB)
- **Test time**: +0.1s (8.2s → 8.3s, acceptable)
- **Module loading**: Faster parsing (multiple small files vs 1 large)

#### Test Results

```
✅ Basic tests: 25/25 passed (100%)
✅ Unit tests: 34/34 passed (100%)
✅ GitIngest tests: 10/10 passed (100%)
✅ GitIngest JSON tests: 9/9 passed (100%)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📈 Total: 78/78 tests passed (100%)
```

#### Migration Notes

**For Users:**

- No changes required - all commands work as before
- All features available

**For Developers:**

- More APIs available for programmatic use
- Better module isolation for testing
- Clearer dependency structure

## [1.2.2] - 2025-10-13

### Added

- 🎯 **Method-Aware GitIngest** - Automatic method-level filtering in digest generation
  - GitIngestFormatter now auto-detects `.methodinclude` and `.methodignore` files
  - If method filters exist, digest automatically shows only filtered methods
  - Displays "Method filtering: INCLUDE/EXCLUDE mode active" in summary
  - Shows method count: "File contains X methods, showing Y filtered methods"
  - Works automatically - no extra flags needed
  - Compatible with all GitIngest modes (live, from-report, from-context)

### Changed

- 📄 **GitIngest Output** - Now respects method-level filters when present
  - Code files (.js, .ts, .jsx, .tsx) use method extraction
  - Non-code files (config, docs) use full content
  - Filtered methods shown with line numbers
  - Method extraction with smart brace counting (up to 100 lines per method)

### Technical

- Added `detectMethodFilters()` - Auto-detects method filter config
- Added `generateFilteredFileContent()` - Extracts and filters methods
- Added `extractMethodBlock()` - Smart method body extraction
- Added `isCodeFile()` - Identifies JS/TS files for method processing

## [1.2.1] - 2025-10-13

### Added

- ⚡ **JSON-Based Digest Generation** - Generate digest from existing JSON files
  - `--gitingest-from-report <file>` - Create digest from token-analysis-report.json
  - `--gitingest-from-context <file>` - Create digest from llm-context.json
  - Instant generation without re-scanning files (~20-30x faster)
  - Default filenames supported (omit file argument)
  - Two-step workflow: analyze once, generate digest anytime
  - Error handling for missing/invalid JSON files
- 🧪 **JSON-Based Tests** - New `test/test-gitingest-json.js` with 9 comprehensive tests
  - Test report-based digest generation
  - Test context-based digest generation
  - Test default filename handling
  - Test error handling
  - All tests passing (100% success rate)
- 📦 **New npm script**: `test:gitingest-json` - Run JSON-based digest tests

### Changed

- 📚 **README.md** - Added JSON-based digest workflow documentation
  - Performance benefits explained
  - Two-step workflow examples
  - Use cases for JSON-based approach
- 📝 **Help Messages** - Updated with new flags and examples
  - `--gitingest-from-report` and `--gitingest-from-context` documented
  - Two-step workflow examples added
- 🧪 **Test Suite** - Updated `test:comprehensive` to include JSON-based tests

### Performance

- ⚡ JSON-based digest generation: **~0.1 seconds** (vs ~2-3 seconds for live scan)
- 🚀 **20-30x faster** than live file scanning

## [1.2.0] - 2025-10-13

### Added

- 🎯 **GitIngest Format Export** - Generate single-file digest for LLM consumption
  - New `GitIngestFormatter` class for digest generation
  - `--gitingest` / `-g` CLI flag for digest export
  - Creates `digest.txt` with project summary, tree structure, and file contents
  - Format inspired by [GitIngest](https://github.com/coderamp-labs/gitingest) v0.3.1
  - Pure JavaScript implementation with zero additional dependencies
  - Respects all `.gitignore` and calculator filter rules
  - Files sorted by token count (largest first)
  - Token estimates formatted as "1.2k" or "1.5M"
- ⚡ **JSON-Based Digest Generation** - Generate digest from existing JSON files (NEW!)
  - `--gitingest-from-report <file>` - Create digest from token-analysis-report.json
  - `--gitingest-from-context <file>` - Create digest from llm-context.json
  - Instant generation without re-scanning files
  - Default filenames supported (omit file argument)
  - Two-step workflow: analyze once, generate digest anytime
  - Error handling for missing/invalid JSON files
- 📄 **Version Tracking** - Added `docs/GITINGEST_VERSION.md` for format tracking
- 🧪 **GitIngest Tests** - New comprehensive test suite
  - `test/test-gitingest.js` - 10 tests for live digest generation
  - `test/test-gitingest-json.js` - 9 tests for JSON-based generation
  - All tests passing (100% success rate)
- 📦 **New npm scripts**:
  - `test:gitingest` - Run GitIngest integration tests
  - `test:gitingest-json` - Run JSON-based digest tests
  - `analyze:gitingest` - Quick digest generation
  - Updated `test:comprehensive` to include all GitIngest tests
- 📚 **Documentation Updates**:
  - README.md updated with JSON-based digest workflow
  - Performance benefits and use cases explained
  - Two-step workflow examples
  - Help messages updated with new flags

### Changed

- 📤 **Interactive Export Menu** - Added GitIngest as option 4 (was 4 options, now 5)
- 🔧 **Token Output** - Added `token-analysis-report.json` to `.gitignore`

## [1.1.2] - 2025-10-13

### Fixed

- 🐛 **LLM Context Path Generation** - Fixed hardcoded `utility-mcp/src/` prefix in `generateCompactPaths` method
  - Paths now correctly use project-relative structure
  - Root directory files grouped under `/` instead of empty string
  - Eliminates incorrect path prefixes in LLM context exports

### Added

- ✨ **GitHub Actions Manual Trigger** - Added `workflow_dispatch` to npm-publish workflow for manual testing

## [1.1.1] - 2025-10-09

### Fixed

- 🐛 **Package.json bin path** - Fixed bin script path format for npm standards

## [1.1.0] - 2025-10-09

### 🎉 Major Quality & Feature Release

#### Fixed (7 Critical Bugs)

- 🐛 **Method duplication bug** - Fixed duplicate method extraction using Map-based deduplication with `name:line` keys
- 🐛 **NaN in average calculation** - Added conditional check when totalFiles is 0, now shows "N/A"
- 🐛 **Class method detection** - Added shorthand pattern to properly detect class methods
- 🐛 **Special characters support** - Method names with `$` and `_` now properly detected using `[\w$_]+` pattern
- 🐛 **Getter/setter duplication** - Prevented duplicate extraction with processedLines Map tracking
- 🐛 **Configuration paths** - Fixed .contextinclude with correct project paths (index.js, ctxman.js, bin/cli.js)
- 🐛 **Test suite paths** - Corrected all test file paths from `token-analysis/` to root directory

#### Added

- ✨ **Comprehensive test suite** - 70+ tests with 100% success rate
  - `test/unit-tests.js` - 34 comprehensive unit tests
  - Enhanced `test/test.js` - 25 tests (improved from 3)
  - Enhanced `test/test-suite.js` - 17+ integration tests
- ✨ **Support section** - Added "Buy Me A Coffee" button and QR code to README files
- ✨ **Turkish documentation** - Complete translation of all 17 documentation files
  - docs/content-tr/ with full Turkish translations
  - Technical terms kept in English for clarity
  - Organized in Temel-Ozellikler/ and Yapilandirma/ directories
- ✨ **CLAUDE.md** - AI assistant guidance documentation for Claude Code
- ✨ **Test documentation** - TEST_SUMMARY.md with detailed test coverage information
- ✨ **Improvement docs** - CODE_IMPROVEMENTS.md and IMPROVEMENTS_COMPLETED.md
- 📦 **New npm scripts**:
  - `test:unit` - Run comprehensive unit tests
  - `test:comprehensive` - Run all test suites
- 📚 **Documentation files**:
  - Kurulum.md, Hizli-Baslangic-Rehberi.md, Arac-Genel-Bakis-ve-Temel-Deger.md
  - CLI-Referans.md, Cikti-Formatlari.md, Kullanim-Senaryolari.md
  - Sorun-Giderme.md, Gelismis-Yapilandirma.md, Programatik-API.md, Katki-Rehberi.md

#### Changed

- 🔧 **Method extraction patterns** - Enhanced regex patterns with better type tagging
  - Support for export functions: `export function name()`
  - Support for async functions: `async function name()`
  - Support for getters/setters: `get/set name()`
  - Support for arrow functions with async
  - Improved shorthand method detection
- 🔧 **Pattern processing order** - Optimized pattern priority to prevent overlaps
- 🔧 **Deduplication strategy** - Dual Map tracking (methodsMap + processedLines)
- 📝 **Error handling** - Better user-facing messages (N/A instead of NaN)
- 🎯 **Test coverage** - Increased from ~60% to ~95%

#### Improved

- 📊 **Test quality** - 100% success rate across all test suites
- 🔍 **Method detection** - Now captures class methods, getters, setters correctly
- 🎯 **Edge case handling** - Tests for empty code, nested functions, Unicode, special chars
- 📈 **Code quality** - Better separation of concerns, clearer pattern definitions

### Technical Details

- **Total Tests:** 70+ (25 basic + 34 unit + 17+ integration)
- **Test Success Rate:** 100% across all suites
- **Bug Fixes:** 7 critical issues resolved
- **Documentation:** 17 new Turkish files + 4 technical docs
- **Code Coverage:** ~95%
- **Performance:** < 30 seconds for all tests

### Breaking Changes

None - Fully backward compatible

## [1.0.3] - 2024-10-09

### Changed

- 📝 **File naming consistency** - Renamed `token-calculator.js` to `ctxman.js` for better alignment with package identity
- 🔧 **Help text update** - Updated direct usage examples to show `node ctxman.js`
- 📋 **Package files** - Added `ctxman.js` to NPM package files list
- 🎯 **Documentation** - Updated file references in README and Turkish documentation

## [1.0.2] - 2024-10-09

### Fixed

- 📝 **Documentation consistency** - Updated all command examples to use `ctxman` instead of old script paths
- 🎯 **Title correction** - Changed from "Token Analysis Tools" to "Ctxman"
- 🔧 **Help text alignment** - CLI help now matches documentation examples
- 🌍 **Turkish README** - Updated Turkish documentation with consistent command examples
- ✨ **Branding consistency** - All documentation now properly reflects the Ctxman identity

## [1.0.1] - 2024-10-09

### Fixed

- 📝 **Documentation cleanup** - Removed references to deleted `analyze-tokens.js` wrapper script
- 🔧 **Package branding** - Updated from "Code Analyzer" to "Ctxman"
- 📋 **NPM page accuracy** - Fixed documentation to reflect actual package structure

### Changed

- 🎯 **Package name** - Rebranded to `ctxman` for better LLM focus
- 📦 **CLI command** - Updated to `ctxman` for consistency
- 📖 **Documentation** - Updated all references to use new package name

## [1.0.0] - 2024-10-09

### Added

- 🎉 **Initial release** of Ctxman
- 📊 **File-level analysis** with gitignore support
- 🔧 **Method-level analysis** for JavaScript/TypeScript files
- 📋 **Dual filtering system** (include/exclude patterns)
- 🎯 **Exact token counting** using tiktoken library
- 📤 **Multiple export formats** (JSON, clipboard, file)
- 📦 **NPM package** with CLI and programmatic API
- 🔍 **Pattern matching** with wildcards and regex support
- ⚡ **Performance optimization** (36% smaller codebase)
- 📚 **Documentation** with examples

_Created by Hakkı Sağdıç_

### Features

- File-level token analysis with directory organization
- Method-level granular analysis with line numbers
- LLM context optimization (99.76% size reduction)
- Interactive export selection
- CLI interface with multiple options
- Programmatic API for integration
- Configuration file support (.methodinclude/.methodignore)
- Cross-platform clipboard support
- Detailed reporting with statistics
- Verbose mode for debugging

### CLI Options

- `--save-report, -s` - Save detailed JSON report
- `--verbose, -v` - Show included files and directories
- `--context-export` - Generate LLM context file
- `--context-clipboard` - Copy context to clipboard
- `--method-level, -m` - Enable method-level analysis
- `--help, -h` - Show help message

### Configuration Files

- `.contextinclude` - Include only specified files
- `.contextignore` - Exclude specified files
- `.methodinclude` - Include only specified methods
- `.methodignore` - Exclude specified methods

### API Classes

- `TokenAnalyzer` - Main analysis class
- `MethodAnalyzer` - Method extraction and analysis
- `MethodFilterParser` - Method filtering logic
- `GitIgnoreParser` - File filtering logic

### Use Cases

- LLM context optimization for AI assistants
- Codebase complexity analysis
- Method-level debugging and analysis
- CI/CD integration for monitoring
- Development workflow optimization

### Technical Details

- Node.js >= 14.0.0 support
- Optional tiktoken dependency for exact counts
- Cross-platform compatibility (macOS, Linux, Windows)
- Pattern matching with glob syntax
- JSON-based configuration and output
- Memory-efficient processing
- Error handling and validation

### Documentation

- Comprehensive README with examples
- API reference documentation
- Configuration guide
- Use case scenarios
- Installation instructions
- Test suite and validation

### Performance

- Analyzes 64 files (181k tokens) in <2 seconds
- Reduces context size by 99.76% for LLM use
- Memory efficient processing
- Optimized regex patterns
- Minimal dependencies

### Package Structure

```
ctxman/
├── index.js              # Main entry point
├── bin/cli.js            # CLI interface
├── token-calculator.js   # Core functionality
├── test/                 # Test suite
├── package.json          # NPM configuration
├── README.md             # Documentation
└── CHANGELOG.md          # This file
```

---

## Development Notes

### Code Quality

- 36% reduction in code size while adding major features
- Best practices implementation
- Comprehensive error handling
- Clean separation of concerns
- Modular architecture

### Testing

- 15+ test scenarios covered
- 100% success rate in validation
- Method extraction accuracy verified
- CLI functionality validated
- API completeness confirmed

### Future Enhancements

- Support for additional languages (Python, Java, etc.)
- Advanced method complexity analysis
- Integration with popular IDEs
- Web interface for analysis
- Cloud-based processing options
