import https from 'node:https';

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req, res) {
  const targetHost = 'txmgbvvravjjzkjvcwtp.supabase.co';
  const rawPath = req.url.replace(/^\/supabase/, '') || '/';
  const targetPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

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

  const rawBody = await new Promise((resolve) => {
    if (['GET', 'HEAD'].includes(req.method)) return resolve(null);
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (!['host', 'connection', 'content-length'].includes(lower)) {
      headers[key] = value;
    }
  }
  headers['host'] = targetHost;
  if (rawBody && rawBody.length > 0) {
    headers['content-length'] = rawBody.length;
  }

  return new Promise((resolve) => {
    const options = {
      hostname: resolvedIp || targetHost,
      port: 443,
      path: targetPath,
      method: req.method,
      headers,
      servername: targetHost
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
        message: `Proxy error: ${err.message}`,
        error: err.message
      });
      resolve();
    });

    if (rawBody && rawBody.length > 0) proxyReq.write(rawBody);
    proxyReq.end();
  });
}
