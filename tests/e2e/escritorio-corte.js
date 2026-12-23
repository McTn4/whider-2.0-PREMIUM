// App de ordenador: si se corta de golpe (se cierra a la fuerza, se apaga el ordenador), lo último que se guardó está al
// volver. Chromium escribe localStorage en el disco con retraso, así que la app pide que se escriba ya tras cada cambio
// (js/core/disk.js → flushStorageData). Aquí se matan todos sus procesos a la vez, con kill -9.
const { _electron: electron } = require('playwright');
const { DESK } = require('./_util');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };

(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-corte-'));
  const errs = [];
  const abre = async () => {
    const app = await electron.launch({ executablePath: path.join(DESK, 'node_modules', '.bin', 'electron'), args: [DESK, '--no-sandbox', '--lang=es-ES'], cwd: DESK,
      env: Object.assign({}, process.env, { WHIDER_E2E: '1', WHIDER_USER_DATA: userData, WHIDER_E2E_CONFIG: 'window.WHIDER_CONFIG = { firebase: null };', NODE_OPTIONS: '' }) });
    const win = await app.firstWindow();
    win.on('pageerror', (e) => errs.push(e.message));
    await win.waitForFunction(() => window.Whider && Whider.State && document.querySelector('.screen.active'));
    return { app, win };
  };
  const corta = async (app) => {
    const pid = await app.evaluate(() => process.pid);
    const hijosDe = {};
    execFileSync('ps', ['-eo', 'pid=,ppid=']).toString().trim().split('\n').forEach((l) => { const [p, pp] = l.trim().split(/\s+/).map(Number); (hijosDe[pp] = hijosDe[pp] || []).push(p); });
    const todos = [];
    (function junta(p) { todos.push(p); (hijosDe[p] || []).forEach(junta); })(pid);
    todos.forEach((p) => { try { process.kill(p, 'SIGKILL'); } catch (e) { /* ya no está */ } });
    await sleep(1200);
  };
  const tareas = (win) => win.evaluate(() => Whider.State.tasks.map((t) => t.text).sort());

  let { app, win } = await abre();
  await win.evaluate(() => { Whider.State.setMeta('onboarded', true); Whider.State.addTask({ text: 'Primera' }); });
  // Desde el segundo guardado, Chromium espera mucho más antes de escribir
  await sleep(7500);
  await win.evaluate(() => { Whider.State.addTask({ text: 'Comprar pan' }); Whider.State.setSetting('theme', 'light'); });
  await sleep(1500);
  await corta(app);

  ({ app, win } = await abre());
  let t = await tareas(win);
  ok(JSON.stringify(t) === '["Comprar pan","Primera"]', 'la tarea añadida justo antes del corte está', t);
  ok(await win.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'y el tema elegido');
  await win.evaluate(() => { Whider.State.addTask({ text: 'La última' }); });
  await sleep(1000);
  await corta(app);

  ({ app, win } = await abre());
  t = await tareas(win);
  ok(t.length === 3 && t.includes('La última'), 'también un segundo después de escribir', t);
  ok(!errs.length, 'sin errores', errs);
  await app.close();
  fs.rmSync(userData, { recursive: true, force: true });
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
