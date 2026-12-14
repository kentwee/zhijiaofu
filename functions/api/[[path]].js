// 智交付后端 · 多项目版：Cloudflare Pages Functions + D1（绑定 DB）+ KV（绑定 ZJF，放照片和文件）
import { json, fail, pinOK, whoIs } from '../_lib/util.js';
import { readRoute } from '../_lib/read.js';
import { writeRoute } from '../_lib/write.js';

export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const method = request.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!env.DB) return fail(500, '后端没有绑定 D1 数据库（DB）');
  if (!env.ZJF) return fail(500, '后端没有绑定 KV（ZJF）');

  try {
    if (method === 'GET') {
      let m;
      if ((m = path.match(/^photo\/(.+)$/))) {
        const { value, metadata } = await env.ZJF.getWithMetadata('ph:' + m[1], 'arrayBuffer');
        if (!value) return fail(404, '没有这张照片');
        return new Response(value, { headers: { 'content-type': metadata?.ct || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
      }
      if ((m = path.match(/^file\/(.+)$/))) {
        const key = decodeURIComponent(m[1]);
        if (!/^(f|tpl):/.test(key)) return fail(404, '没有这个文件');
        const { value, metadata } = await env.ZJF.getWithMetadata(key, 'arrayBuffer');
        if (!value) return fail(404, '没有这个文件');
        return new Response(value, { headers: { 'content-type': metadata?.ct || 'application/octet-stream', 'cache-control': 'private, max-age=3600' } });
      }
      const r = await readRoute(ctx, path, url);
      return r || fail(404, '没有这个接口');
    }
    if (method !== 'POST') return fail(404, '没有这个接口');
    // NANA 问答只读数据，评委在浏览模式也能问
    if (path !== 'ai/ask' && !pinOK(request, env)) return fail(401, '操作口令不对');
    const r = await writeRoute(ctx, path, url, whoIs(request));
    return r || fail(404, '没有这个接口');
  } catch (e) {
    return fail(500, '后端出错：' + (e && e.message ? e.message : String(e)));
  }
}
