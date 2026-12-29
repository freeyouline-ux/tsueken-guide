(() => {
  if (location.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;

  const script = document.currentScript;
  const configUrl = new URL('data/skill-posts-config.json', script.src);
  let configRequest;
  let lastPage;
  window.recordGuidePageView = async page => {
    if (page === lastPage) return;
    lastPage = page;
    try {
      configRequest ??= fetch(configUrl).then(async response => {
        if (!response.ok) return null;
        return response.json();
      });
      const config = await configRequest;
      if (!config?.url || !config.publishableKey) return;
      await fetch(new URL('/rest/v1/rpc/guide_record_page_view', config.url), {
        method: 'POST',
        headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_page: page }),
        keepalive: true,
      });
    } catch {
      // Counters must never interrupt navigation.
    }
  };
  if (script.dataset.guidePage) window.recordGuidePageView(script.dataset.guidePage);
})();
