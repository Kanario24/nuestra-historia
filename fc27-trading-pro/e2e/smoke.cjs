// Prueba funcional de extremo a extremo (navegador real) sobre una base de datos VACÍA.
// Uso: arranca el servidor de producción y ejecuta `node e2e/smoke.cjs` (requiere playwright instalado).
// Variables: E2E_URL (por defecto http://localhost:4000), E2E_OUT (carpeta de capturas).
const { chromium } = require('playwright');
const OUT = process.env.E2E_OUT || require('node:os').tmpdir();
const B = process.env.E2E_URL || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  const step = async (name, fn) => { try { await fn(); console.log('OK  ', name); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); await page.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` }); } };

  await page.goto(B + '/login');
  await step('register', async () => {
    await page.getByText('Regístrate').click();
    await page.getByLabel('Nombre').fill('Jesús');
    await page.getByLabel('Email').fill('admin@fc27.dev');
    await page.getByLabel('Contraseña').fill('Password1234');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  });
  await page.screenshot({ path: `${OUT}/01-dashboard-empty.png` });

  await step('settings capital', async () => {
    await page.goto(B + '/settings');
    const cap = page.getByLabel('Capital inicial');
    await cap.fill('200000');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.getByText('Configuración guardada').first().waitFor();
  });

  await step('add player + prices', async () => {
    await page.goto(B + '/market');
    await page.getByRole('button', { name: 'Añadir jugador' }).first().click();
    await page.getByLabel('Nombre').fill('Delantero Ejemplo');
    await page.getByLabel('Valoración').fill('87');
    await page.getByLabel('Posición').fill('ST');
    await page.getByLabel('Liga').fill('LaLiga');
    await page.getByLabel('Nacionalidad').fill('España');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.getByText('Registrar precio observado').waitFor();
    const prices = [24000, 24500, 25000, 24250, 21000];
    const base = Date.now() - 5 * 3600e3;
    for (const [i, p] of prices.entries()) {
      await page.getByLabel('Precio', { exact: true }).fill(String(p));
      const d = new Date(base + i * 3600e3); const pad = (n) => String(n).padStart(2, '0');
      await page.getByLabel('Fecha y hora (opcional)').fill(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
      await page.getByRole('button', { name: 'Añadir observación' }).click();
      await page.waitForTimeout(350);
    }
    await page.getByText('Compra recomendada').waitFor();
  });
  await page.screenshot({ path: `${OUT}/02-player-detail.png`, fullPage: true });

  await step('strategy + run + confirm', async () => {
    await page.goto(B + '/engine');
    await page.getByRole('button', { name: 'Estrategias' }).click();
    await page.getByRole('button', { name: 'Nueva estrategia' }).click();
    await page.getByLabel('Nombre').fill('Oportunidades');
    await page.getByLabel('Tipo').selectOption('MARKET_OPPORTUNITY');
    await page.getByText('Estrategia activa').click();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.getByText('Rentabilidad mínima').first().waitFor({ state: 'detached' }).catch(() => {});
    await page.getByRole('button', { name: 'Oportunidades' }).first().click();
    await page.getByRole('button', { name: 'Ejecutar análisis ahora' }).click();
    await page.getByText('Confirmar compra').waitFor();
    await page.screenshot({ path: `${OUT}/03-engine.png` });
    await page.getByRole('button', { name: 'Confirmar compra' }).click();
    await page.getByRole('button', { name: 'Registrar simulación' }).click();
    await page.getByText('Operación simulada registrada').first().waitFor();
  });

  await step('purchase manager', async () => {
    await page.goto(B + '/purchases');
    await page.getByText('Presupuesto general').waitFor();
    await page.getByRole('button', { name: 'Añadir jugador' }).first().click();
    await page.locator('select').first().selectOption({ index: 1 }).catch(() => {});
  });
  await page.screenshot({ path: `${OUT}/04-purchases.png` });
  await page.keyboard.press('Escape');

  await step('sessions preview+start+stop', async () => {
    await page.goto(B + '/sessions');
    await page.getByRole('button', { name: 'Iniciar', exact: true }).first().click();
    await page.getByText('Resumen antes de iniciar').waitFor();
    await page.screenshot({ path: `${OUT}/05-session-preview.png` });
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.getByRole('button', { name: 'Detener sesión' }).waitFor();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Detener sesión' }).click();
    await page.getByText('Detenida por el usuario').first().waitFor();
  });

  await step('portfolio sell', async () => {
    await page.goto(B + '/portfolio');
    await page.getByRole('button', { name: 'Vendido' }).first().click();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForTimeout(800);
    await page.getByRole('combobox').first().selectOption('all');
    await page.locator('tbody').getByText('Vendido', { exact: true }).first().waitFor();
  });

  await step('history + csv link', async () => {
    await page.goto(B + '/history');
    await page.getByLabel('Tipo').selectOption('true');
    await page.getByText('Delantero Ejemplo').first().waitFor();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Exportar CSV').click()]);
    if (!(await dl.suggestedFilename()).endsWith('.csv')) throw new Error('bad csv');
  });
  await page.screenshot({ path: `${OUT}/06-history.png` });

  await step('auto mode locked', async () => {
    await page.goto(B + '/safety');
    await page.getByText(/Desactivado: EA no ofrece/).first().waitFor();
  });
  await page.screenshot({ path: `${OUT}/07-safety.png`, fullPage: true });

  await step('connect EA', async () => {
    await page.goto(B + '/connect');
    await page.getByRole('button', { name: 'PlayStation' }).click();
    await page.getByRole('button', { name: 'Comprobar disponibilidad' }).first().click();
    await page.getByText('Conexión no disponible').first().waitFor();
  });
  await page.screenshot({ path: `${OUT}/08-connect.png`, fullPage: true });

  await step('STOP ALL', async () => {
    await page.getByRole('button', { name: 'STOP ALL' }).click();
    await page.getByRole('button', { name: 'Detener todo' }).click();
    await page.getByText('STOP ALL activo:').waitFor();
    await page.getByRole('button', { name: 'Reanudar' }).first().click();
    await page.getByText('Operativa reanudada').first().waitFor();
  });

  for (const p of ['/', '/notifications', '/settings', '/admin', '/admin/users', '/admin/limits', '/market']) {
    await step('visit ' + p, async () => { await page.goto(B + p); await page.waitForLoadState('networkidle'); await page.locator('h1').first().waitFor(); });
  }
  await page.goto(B + '/'); await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/09-dashboard.png`, fullPage: true });
  await page.goto(B + '/admin'); await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/10-admin.png` });

  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await m.context().addCookies(await page.context().cookies());
  for (const p of ['/', '/market', '/engine']) {
    await m.goto(B + p); await m.waitForTimeout(800);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    console.log(overflow ? 'FAIL' : 'OK  ', 'mobile no h-scroll ' + p);
    await m.screenshot({ path: `${OUT}/m-${p.replace(/\W/g, '') || 'home'}.png` });
  }
  console.log('CONSOLE ERRORS:', errors.length ? errors : 'none');
  await browser.close();
})();
