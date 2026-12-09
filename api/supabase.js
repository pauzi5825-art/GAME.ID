import https from 'node:https';

export default async function handler(req, res) {
  const targetHost = 'tmxgbvvravjjzkjvcwtp.supabase.co';
  const targetPath = req.url.replace(/^\/supabase/, '') || '/';

  // 1. Cari IP asli Supabase langsung via Cloudflare DNS-over-HTTPS (1.1.1.1)
  let resolvedIp = null;
  try {
    const dohRes = await fetch(
      `https://1.1.1.1/dns-query?name=${targetHost}&type=A`,
      { headers: { Accept: 'application/dns-json' } }
    );
    const dohData = await dohRes.json();
    const aRecord = (dohData.Answer || []).find((r) => r.type === 1);
    if (aRecord) resolvedIp = aRecord.data;
  } catch (_) {}

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!['host', 'connection', 'content-length'].includes(key.toLowerCase())) {
      headers[key] = value;
    }
  }
  headers['host'] = targetHost;

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const bodyStr = hasBody
    ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}))
    : undefined;
  if (bodyStr) {
    headers['content-length'] = Buffer.byteLength(bodyStr);
  }

  return new Promise((resolve) => {
    const options = {
      hostname: resolvedIp || targetHost,
      port: 443,
      path: targetPath,
      method: req.method,
      headers,
      servername: targetHost // SNI wajib agar sertifikat SSL Supabase valid
    };

    const proxyReq = https.request(options, (proxyRes) => {
      res.status(proxyRes.statusCode || 500);
      for (const [k, v] of Object.entries(proxyRes.headers)) {
        if (!['content-encoding', 'transfer-encoding'].includes(k.toLowerCase())) {
          res.setHeader(k, v);
        }
      }
      const chunks = [];
      proxyRes.on('data', (chunk) => chunks.push(chunk));
      proxyRes.on('end', () => {
        res.send(Buffer.concat(chunks));
        resolve();
      });
    });

    proxyReq.on('error', (err) => {
      res.status(502).json({
        message: `Proxy error (${resolvedIp || 'no-ip'}): ${err.message}`,
        error: err.message
      });
      resolve();
    });

    if (bodyStr) proxyReq.write(bodyStr);
    proxyReq.end();
  });
}
