# ctxman Durum

Tarih: 2027-01-02, taban kayıt: `4529780e`.

## Şu an

- `package.json` sürümü `3.4.0`, son sürüm etiketi `v3.4.0`.
- Ana dala (`main`) en son PR 38 ile biçimlendirme düzeltmeleri ve uyarılı dört geliştirme bağımlılığının güncellenmesi indi.
- Son sürümden bu yana `CHANGELOG.md` ve `main` geçmişinde yer alan başlıca eklemeler: Faz 20 çözümleyicileri (`assessDependencyAbandonmentRisk`, `auditDockerfileHardening`, `detectAiCodeSmells`), `research` komutu ve MCP aracı, `ctxman pack` için `--remove-comments` ile `--remove-empty-lines`, `ctxman why --chats` ve `--chats-weak` yerel sohbet kanıtı.
- Güvenlik ve altyapı tarafında KVKK/BDDK PII maskelemesi dışa aktarımlarda varsayılan açık duruma getirildi; sır maskeleyici, MCP dosya kök kısıtı, Prettier biçimlendirmesi, test zaman aşımı ölçeklemesi ve `workflow_dispatch` CI tetiklemesi eklendi.
- CI iş akışları `.github/workflows/` dizinindedir (`ci.yml`, `deploy-pages.yml`, `npm-publish.yml`, `release.yml`).

## Açık işler

- 3.5.0 sürüm hazırlığı PR 39'da bekliyor (dal `is/20261228-fab-815-surum-3-5-0`, ana dalda değil).

`docs/GELISTIRME_LISTESI.md` Faz 20 kalemlerinin `git grep` ile kodda kontrolü:

- F20-1 (`auditJwtSecurityConfig`): kodda var (`lib/security/jwt-auditor.js`, `index.js`, `index.d.ts`, `test/f20-jwt-security.test.js`).
- F20-2 (`detectAiCodeSmells`): kodda var (`lib/analyzers/ai-code-smells.js`, `index.js`, `index.d.ts`, `test/f20-ai-code-smells.test.js`).
- F20-3 (`auditDockerfileHardening`): kodda var (`lib/security/dockerfile-hardening.js`, `index.js`, `index.d.ts`, `test/f20-dockerfile-hardening.test.js`).
- F20-4 (`auditUnboundedPagination`): kodda var (`lib/architecture/unbounded-pagination.js`, `index.js`, `index.d.ts`, `test/f20-unbounded-pagination.test.js`).
- F20-5 (`assessDependencyAbandonmentRisk`): kodda var (`lib/security/dependency-abandonment.js`, `index.js`, `index.d.ts`, `test/f20-dependency-abandonment.test.js`).
- `CHANGELOG.md` içindeki `Unreleased` bölümünde F20-2, F20-3 ve F20-5 kayıtlı; F20-1 ve F20-4 henüz ayrı madde olarak yer almıyor.

## Sıradaki adım

- PR 39'un ana dala inmesi.
- `v3.5.0` etiketi ve npm yayını ayrı bir adımdır, henüz yapılmadı.

## Doğrulama

- `npm run lint:strict && npm run format:check && npm test`
