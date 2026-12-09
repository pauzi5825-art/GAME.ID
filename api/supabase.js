export default async function handler(req, res) {
  const targetPath = req.url.replace(/^\/supabase/, '') || '/';
  const targetUrl = `https://txmgbvvravjjzkjvcwtp.supabase.co${targetPath}`;

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!['host', 'connection', 'content-length'].includes(key.toLowerCase())) {
      headers[key] = value;
    }
  }

  try {
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const body = hasBody
      ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
      : undefined;

    const response = await fetch(targetUrl, {
      method: req.method,
      headers,
      body
    });

    const arrayBuffer = await response.arrayBuffer();
    res.status(response.status);
    response.headers.forEach((value, key) => {
      if (!['content-encoding', 'transfer-encoding'].includes(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    res.status(502).json({
      error: 'Proxy gagal terhubung ke Supabase',
      detail: err.message
    });
  }
}
