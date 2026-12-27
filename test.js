// স্বয়ংক্রিয় টেস্ট: সার্ভার, দুই ক্লায়েন্টের সিঙ্ক, ডুপ্লিকেট ঠেকানো, বাংলা UI
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

const PORT = 3217;
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? (pass++, console.log('✔', name)) : (fail++, console.log('✘', name)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function get(path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:${PORT}${path}`, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve({ status: res.statusCode, body: d }));
    }).on('error', reject);
  });
}
function post(path, obj) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(obj);
    const req = http.request({ host: 'localhost', port: PORT, path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
      (res) => { let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve({ status: res.statusCode, body: d })); });
    req.on('error', reject); req.end(data);
  });
}
function sseClient(path) {
  return new Promise((resolve) => {
    const events = [];
    const req = http.get(`http://localhost:${PORT}${path}`, (res) => {
      res.on('data', (c) => {
        for (const line of c.toString().split('\n')) {
          if (line.startsWith('data: ')) { try { events.push(JSON.parse(line.slice(6))); } catch (e) {} }
        }
      });
      resolve({ events, close: () => req.destroy() });
    });
  });
}

(async () => {
  // ফাইল ও বাংলা UI যাচাই
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  ok('শিরোনাম বাংলায় আছে', html.includes('নদী থেকে নগর'));
  ok('বাংলা মিশন আছে', html.includes('খাল বাঁচাও') && html.includes('রুমানা আপা'));
  ok('ক্যামেরা বদল আছে', html.includes('toggleCamera'));
  ok('সেভ/লোড আছে', html.includes('localStorage') && html.includes('loadGame'));
  ok('ক্যারিয়ার দুটি পথ আছে', html.includes('teacher:{') && html.includes('engineer:{'));
  ok('দ্বিতীয় ধাপের ৪ পেশা আছে', ['doctor:{','farmer:{','founder:{','reporter:{'].every((k) => html.includes(k)));
  ok('পেশা বদলের সুযোগ আছে', html.includes('careerMenu') && html.includes('পেশা বদলান'));
  ok('বন্যা-সহায়তা মিশন আছে', html.includes('startFlood') && html.includes('ত্রাণ পৌঁছেছে'));
  ok('দ্বিতীয় বড় প্রকল্প আছে', html.includes('PROJECTS2') && html.includes('buildProject2Visual'));
  ok('নতুন ভবন আছে', html.includes('খালপাড় স্বাস্থ্যকেন্দ্র') && html.includes('সবুজ খামার') && html.includes('নদী টেক স্টার্টআপ'));
  ok('নৈতিক সিদ্ধান্ত আছে', html.includes('finishProject(true)') && html.includes('finishProject(false)'));

  const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT } });
  await sleep(700);
  try {
    const health = await get('/api/health');
    ok('সার্ভার চালু ও সুস্থ', health.status === 200 && JSON.parse(health.body).ok);

    const page = await get('/');
    ok('গেমের পৃষ্ঠা পরিবেশিত হচ্ছে', page.status === 200 && page.body.includes('নদী থেকে নগর'));

    // দুই স্বতন্ত্র ক্লায়েন্ট একই রুমে
    const a = await sseClient('/api/room/test-room/events');
    const b = await sseClient('/api/room/test-room/events');
    await sleep(250);

    await post('/api/room/test-room/action', { type: 'cleanup', value: 3, from: 'playerA', name: 'আরিফ' });
    await sleep(300);
    ok('ক্লায়েন্ট B যৌথ অগ্রগতি পেয়েছে', b.events.some((e) => e.type === 'cleanup' && e.value === 3));

    const dup = await post('/api/room/test-room/action', { type: 'cleanup', value: 3, from: 'playerB', name: 'ফাতেমা' });
    ok('ডুপ্লিকেট অগ্রগতি ঠেকানো হয়েছে', JSON.parse(dup.body).deduped === true);

    await post('/api/room/test-room/action', { type: 'pos', x: 5, z: 9, yaw: 1, from: 'playerA', name: 'আরিফ' });
    await sleep(300);
    ok('ক্লায়েন্ট B সঙ্গীর অবস্থান পেয়েছে', b.events.some((e) => e.type === 'pos' && e.from === 'playerA'));

    const bad = await post('/api/room/test-room/action', { type: 'give-money', value: 99999, from: 'hacker' });
    ok('অননুমোদিত কাজ প্রত্যাখ্যাত', bad.status === 400);

    a.close(); b.close();
  } finally {
    srv.kill();
  }
  console.log(`\nফলাফল: ${pass}টি পাস, ${fail}টি ফেল`);
  process.exit(fail ? 1 : 0);
})();
