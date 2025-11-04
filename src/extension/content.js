// src/extension/content.js
//
// BFCache-safe content script sample. It demonstrates how to guard against
// double initialization when pages are restored from the back/forward cache and
// how to talk to the Cloud Run proxy exactly once per page lifetime.

(function () {
  const INIT_FLAG = '__loldabangInitDone';

  const runtimeConfiguredOrigin =
    typeof window !== 'undefined' && typeof window.__LOL_DABANG_GATEWAY_ORIGIN__ === 'string'
      ? window.__LOL_DABANG_GATEWAY_ORIGIN__.trim()
      : null;
  const DEFAULT_GATEWAY_ORIGIN = 'https://web-gateway-886894446495.asia-northeast3.run.app';
  const SANITISED_RUNTIME_ORIGIN =
    runtimeConfiguredOrigin &&
    !/loldabang-production\.up\.railway\.app/i.test(runtimeConfiguredOrigin)
      ? runtimeConfiguredOrigin
      : null;

  const API_BASE = (SANITISED_RUNTIME_ORIGIN || DEFAULT_GATEWAY_ORIGIN).replace(/\/$/, '');

  if (window[INIT_FLAG]) {
    console.debug('[loldabang-ext] already initialized, skip');
    return;
  }

  window[INIT_FLAG] = true;

  async function pingHealth() {
    const endpoint = `${API_BASE}/api/health`;
    try {
      const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      console.info('[loldabang-ext] API 테스트 응답', res.status);
    } catch (error) {
      console.warn('[loldabang-ext] API 테스트 실패', error);
    }
  }

  function bootstrap() {
    console.debug('[loldabang-ext] bootstrap start — 롤다방 API 테스트 시작…');
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => pingHealth(), { once: true });
    } else {
      void pingHealth();
    }
  }

  bootstrap();

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      console.debug('[loldabang-ext] BFCache restore detected → health check skip (이미 1회 실행)');
    }
  });
})();

