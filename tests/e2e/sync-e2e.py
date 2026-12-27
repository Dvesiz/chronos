import asyncio
import os
import tempfile
from playwright.async_api import async_playwright

URL = "http://127.0.0.1:8899/index.html"
OUT = os.environ.get("CHRONOS_E2E_OUT", os.path.join(tempfile.gettempdir(), "chronos-e2e"))
os.makedirs(OUT, exist_ok=True)

# 模拟服务端：内存里维护云端状态与 head_seq / revision（兼容协议 v2）
SERVER = r"""
window.__fake = {
  state: { days: {}, reviews: {}, template: [] },
  headSeq: 0,
  revision: 0,
  calls: [],
  rejectReplace: true
};
window.fetch = async (url, opts = {}) => {
  const u = String(url);
  const body = opts.body ? JSON.parse(opts.body) : {};
  window.__fake.calls.push(u.replace(/^https?:\/\/[^/]+/, ''));
  const json = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => JSON.stringify(data),
    json: async () => data
  });

  if (u.includes('/v1/auth/verify')) {
    return json({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', email: 'u@e.com', nickname: '' } });
  }
  if (u.includes('/v1/sync/snapshot')) {
    return json({
      state: JSON.parse(JSON.stringify(window.__fake.state)),
      headSeq: window.__fake.headSeq,
      revision: window.__fake.revision,
      tombstones: []
    });
  }
  if (u.includes('/v1/sync/head')) {
    return json({ headSeq: window.__fake.headSeq, revision: window.__fake.revision });
  }
  if (u.includes('/v1/sync/ack')) {
    return json({ ok: true });
  }
  if (u.includes('/v1/sync/events')) {
    const events = body.events || [];
    const results = [];
    for (const ev of events) {
      const ops = ev.ops || [];
      const fullReplace = ops.some(o => o.op === 'replace' && (!o.path || o.path.length === 0));
      if (fullReplace && window.__fake.headSeq > 0 && window.__fake.rejectReplace) {
        return json({ error: 'replace_forbidden', message: '云端已有数据，不允许整份覆盖' }, 409);
      }
      for (const op of ops) {
        if (op.op === 'replace' && (!op.path || op.path.length === 0)) {
          window.__fake.state = JSON.parse(JSON.stringify(op.value));
        } else if (op.op === 'set' && op.path && op.path.length) {
          let cur = window.__fake.state;
          for (let i = 0; i < op.path.length - 1; i++) {
            cur[op.path[i]] = cur[op.path[i]] || {};
            cur = cur[op.path[i]];
          }
          cur[op.path[op.path.length - 1]] = JSON.parse(JSON.stringify(op.value));
        }
      }
      window.__fake.headSeq++;
      window.__fake.revision++;
      results.push({ eventId: ev.eventId, serverSeq: window.__fake.headSeq, revision: window.__fake.revision, status: 'accepted' });
    }
    return json({
      ok: true,
      headSeq: window.__fake.headSeq,
      revision: window.__fake.revision,
      accepted: results,
      results,
      state: JSON.parse(JSON.stringify(window.__fake.state))
    });
  }
  return json({ error: 'not_found' }, 404);
};
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()

        # ---- 设备 A（安卓）：写入新数据并上传 ----
        a = await b.new_page(viewport={"width": 1280, "height": 900})
        await a.add_init_script("""(() => {
          localStorage.setItem('chronos.web.demo-seen.v1', '1');
          localStorage.setItem('chronos.state.v1', JSON.stringify({
            schemaVersion: 3,
            theme:'light', motion:true, remind:true, advance:5,
            template:[], reviews:{}, milestones:{}, celebrated:{}, pendingCelebration:{}, summary:{},
            days: { '2026-11-13': { tasks: [{ id: 'android-1', title: '安卓新记录', subject:'工作', start:540, end:660, status:'done', focusAcc:3600, pomoAcc:0, focusStart:null }], createdAt: Date.now() } },
            pomo:{ preset:25, auto:false, sound:true, sessions:{}, phase:'focus', remain:1500, running:false, endAt:null, round:0, guard:false, taskId:null, taskTitle:'', sessionStartAt:null }
          }));
        })();""")
        await a.add_init_script(SERVER)
        await a.goto(URL, wait_until="networkidle", timeout=60000)
        await a.wait_for_timeout(800)
        await a.evaluate("() => window.ChronosCloud.verify('u@e.com', '123456')")
        await a.wait_for_timeout(2000)
        cloud_after_a = await a.evaluate("JSON.parse(JSON.stringify(window.__fake.state))")
        heads = await a.evaluate("window.__fake.headSeq")
        revs = await a.evaluate("window.__fake.revision")
        print("A uploaded -> headSeq:", heads, "rev:", revs, "| cloud days:", list(cloud_after_a.get('days', {}).keys()))

        # ---- 设备 B（浏览器）：本地是几小时前的旧数据，登录 ----
        bb = await b.new_page(viewport={"width": 1280, "height": 900})
        await bb.add_init_script("""(() => {
          localStorage.setItem('chronos.web.demo-seen.v1', '1');
          localStorage.setItem('chronos.state.v1', JSON.stringify({
            schemaVersion: 3,
            theme:'light', motion:true, remind:true, advance:5,
            template:[], reviews:{}, milestones:{}, celebrated:{}, pendingCelebration:{}, summary:{},
            days: { '2026-11-01': { tasks: [{ id:'browser-old', title:'浏览器旧记录', subject:'学习', start:540, end:600, status:'done', focusAcc:600, pomoAcc:0, focusStart:null }], createdAt: Date.now() } },
            pomo:{ preset:25, auto:false, sound:true, sessions:{}, phase:'focus', remain:1500, running:false, endAt:null, round:0, guard:false, taskId:null, taskTitle:'', sessionStartAt:null }
          }));
        })();""")
        await bb.add_init_script(SERVER)
        await bb.goto(URL, wait_until="networkidle", timeout=60000)
        await bb.wait_for_timeout(600)
        # 注入 A 已上传的云端状态
        await bb.evaluate(
            "([s, h, r]) => { window.__fake.state = s; window.__fake.headSeq = h; window.__fake.revision = r; }",
            [cloud_after_a, heads, revs]
        )
        await bb.evaluate("() => window.ChronosCloud.verify('u@e.com', '123456')")
        await bb.wait_for_timeout(2000)

        cloud_after_b = await bb.evaluate("JSON.parse(JSON.stringify(window.__fake.state))")
        local_b = await bb.evaluate("JSON.parse(localStorage.getItem('chronos.state.v1') || '{}')")
        b_days = list((local_b.get('days') or {}).keys())
        b_tasks = ((local_b.get('days') or {}).get('2026-11-13') or {}).get('tasks') or []
        b_android_task = any(t.get('id') == 'android-1' for t in b_tasks)
        cloud_android_tasks = ((cloud_after_b.get('days') or {}).get('2026-11-13') or {}).get('tasks') or []
        cloud_has_android = any(t.get('id') == 'android-1' for t in cloud_android_tasks)
        print("B cloud days:", list(cloud_after_b.get('days', {}).keys()))
        print("B local days:", b_days)
        print("B sees android-1:", b_android_task, "| cloud retains android-1:", cloud_has_android)
        assert b_android_task, "browser login must retain the Android record"
        assert cloud_has_android, "browser stale login must not overwrite cloud Android record"
        await bb.screenshot(path=f"{OUT}/sync-login-browser.png")

        await a.close()
        await bb.close()
        await b.close()

if __name__ == "__main__":
    asyncio.run(main())
