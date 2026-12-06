import http from 'node:http';

export interface StoredS3Item {
  body: Buffer;
  contentType: string;
  cacheControl?: string;
  contentDisposition?: string;
  lastModified: Date;
}

export interface MockS3Server {
  port: number;
  endpoint: string;
  buckets: Map<string, Map<string, StoredS3Item>>;
  close: () => Promise<void>;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function startMockS3Server(
  bucketNames = ['images', 'files']
): Promise<MockS3Server> {
  const buckets = new Map<string, Map<string, StoredS3Item>>();
  for (const name of bucketNames) {
    buckets.set(name, new Map());
  }

  const server = http.createServer((req, res) => {
    const corsHeaders: Record<string, string> = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, HEAD, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Expose-Headers': 'ETag, Content-Length, Content-Type',
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const segments = url.pathname.replace(/^\/+/, '').split('/');
    const bucket = decodeURIComponent(segments[0] || '');
    const key = segments.slice(1).map(decodeURIComponent).join('/');

    const bucketMap = buckets.get(bucket);
    if (!bucketMap) {
      res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/xml' });
      res.end('<Error><Code>NoSuchBucket</Code></Error>');
      return;
    }

    // Bucket-level operations
    if (!key) {
      if (req.method === 'HEAD') {
        res.writeHead(200, corsHeaders);
        res.end();
        return;
      }

      if (req.method === 'GET') {
        const prefix = url.searchParams.get('prefix') || '';
        const items = Array.from(bucketMap.entries()).filter(([k]) => k.startsWith(prefix));
        const contentsXml = items
          .map(
            ([k, item]) =>
              `<Contents><Key>${escapeXml(k)}</Key><LastModified>${item.lastModified.toISOString()}</LastModified><Size>${item.body.length}</Size><ETag>"mock"</ETag></Contents>`
          )
          .join('');
        const xml = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${escapeXml(bucket)}</Name><Prefix>${escapeXml(prefix)}</Prefix><KeyCount>${items.length}</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>false</IsTruncated>${contentsXml}</ListBucketResult>`;
        res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/xml' });
        res.end(xml);
        return;
      }
    }

    // Object-level operations
    if (req.method === 'PUT') {
      const copySource = req.headers['x-amz-copy-source'];
      if (typeof copySource === 'string' && copySource) {
        const srcClean = decodeURIComponent(copySource.replace(/^\/+/, ''));
        const slashIdx = srcClean.indexOf('/');
        const srcBucket = srcClean.slice(0, slashIdx);
        const srcKey = srcClean.slice(slashIdx + 1);
        const srcObj = buckets.get(srcBucket)?.get(srcKey);
        if (!srcObj) {
          res.writeHead(404, corsHeaders);
          res.end();
          return;
        }
        bucketMap.set(key, {
          body: srcObj.body,
          contentType: (req.headers['content-type'] as string) || srcObj.contentType,
          cacheControl: (req.headers['cache-control'] as string) || srcObj.cacheControl,
          contentDisposition: srcObj.contentDisposition,
          lastModified: new Date(),
        });
        res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/xml' });
        res.end('<CopyObjectResult><ETag>"mock"</ETag></CopyObjectResult>');
        return;
      }

      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        bucketMap.set(key, {
          body,
          contentType: (req.headers['content-type'] as string) || 'application/octet-stream',
          cacheControl: req.headers['cache-control'] as string | undefined,
          contentDisposition: req.headers['content-disposition'] as string | undefined,
          lastModified: new Date(),
        });
        res.writeHead(200, { ...corsHeaders, ETag: '"mock"' });
        res.end();
      });
      return;
    }

    if (req.method === 'HEAD') {
      const obj = bucketMap.get(key);
      if (!obj) {
        res.writeHead(404, corsHeaders);
        res.end();
        return;
      }
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Length': String(obj.body.length),
        'Content-Type': obj.contentType,
        ...(obj.cacheControl ? { 'Cache-Control': obj.cacheControl } : {}),
        'Last-Modified': obj.lastModified.toUTCString(),
        ETag: '"mock"',
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      const obj = bucketMap.get(key);
      if (!obj) {
        res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/xml' });
        res.end('<Error><Code>NoSuchKey</Code></Error>');
        return;
      }

      // Simulate private bucket refusal when unsigned request hits files bucket
      if (bucket === 'files' && !url.searchParams.has('X-Amz-Signature')) {
        res.writeHead(403, { ...corsHeaders, 'Content-Type': 'application/xml' });
        res.end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }

      const respContentType = url.searchParams.get('response-content-type') || obj.contentType;
      const respDisp =
        url.searchParams.get('response-content-disposition') || obj.contentDisposition;

      const range = req.headers.range;
      if (typeof range === 'string' && range.startsWith('bytes=')) {
        const [startStr, endStr] = range.slice(6).split('-');
        const start = Number(startStr) || 0;
        const end = endStr ? Math.min(Number(endStr), obj.body.length - 1) : obj.body.length - 1;
        const slice = obj.body.subarray(start, end + 1);
        res.writeHead(206, {
          ...corsHeaders,
          'Content-Type': respContentType,
          'Content-Length': String(slice.length),
          'Content-Range': `bytes ${start}-${end}/${obj.body.length}`,
          ...(respDisp ? { 'Content-Disposition': respDisp } : {}),
        });
        res.end(slice);
        return;
      }

      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': respContentType,
        'Content-Length': String(obj.body.length),
        ...(obj.cacheControl ? { 'Cache-Control': obj.cacheControl } : {}),
        ...(respDisp ? { 'Content-Disposition': respDisp } : {}),
      });
      res.end(obj.body);
      return;
    }

    if (req.method === 'DELETE') {
      bucketMap.delete(key);
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    res.writeHead(405, corsHeaders);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    port,
    endpoint: `http://127.0.0.1:${port}`,
    buckets,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
