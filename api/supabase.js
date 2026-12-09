export default async function handler(req, res) {
  const targetHost = 'tmxgbvvravjjzkjvcwtp.supabase.co';
  const rawPath = req.url.replace(/^\/supabase/, '') || '/';
  const targetUrl = `${targetHost}${rawPath.startsWith('/') ? rawPath : '/' + rawPath}`;

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (!['host', 'connection', 'content-length', 'accept-encoding'].includes(lower)) {
      headers[key] = value;
    }
  }

  let body = undefined;
  if (!['GET', 'HEAD'].includes(req.method) && req.body !== undefined) {
    body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  }

  try {
    const response = await fetch(targetUrl, {
      method: req.method,
      headers,
      body
    });

    const text = await response.text();
    res.status(response.status);
    const contentType = response.headers.get('content-type');
    if (contentType) res.setHeader('Content-Type', contentType);
    res.send(text);
  } catch (err) {
    const causeMsg = err.cause ? `${err.cause.code || ''} ${err.cause.message || ''}` : '';
    res.status(502).json({
      message: `Fetch gagal: ${err.message} (${causeMsg.trim()})`,
      error: err.message
    });
  }
}
