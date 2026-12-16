/**
 * Prueba de humo del panel con Playwright contra un stack en marcha.
 * Requisitos: API + worker + web arrancados, seed demo cargado y una conversación de "Jorge"
 * creada por webhook (ver DEPLOYMENT.md → "Prueba local de punta a punta").
 * Uso: node e2e/smoke.cjs ./screenshots   (env: WEB_URL, E2E_EMAIL, E2E_PASSWORD)
 */
const { chromium } = require('playwright');
const WEB = process.env.WEB_URL ?? 'http://localhost:3000';
const fs = require('fs');
(async () => {
  fs.mkdirSync(process.argv[2] ?? './screenshots', { recursive: true });
  if (!process.argv[2]) process.argv[2] = './screenshots';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.goto(WEB + '/');
  await page.waitForURL('**/login');
  await page.fill('#email', process.env.E2E_EMAIL ?? 'owner@demo.local');
  await page.fill('#password', process.env.E2E_PASSWORD ?? 'DemoPass123!');
  await page.click('button:has-text("Entrar")');
  await page.waitForURL(WEB + '/');
  await page.waitForSelector('text=Conversaciones iniciadas');
  await page.screenshot({ path: process.argv[2] + '/dashboard.png' });
  await page.click('a:has-text("Conversaciones")');
  await page.waitForSelector('text=Jorge');
  await page.click('button:has-text("Jorge")');
  await page.waitForSelector('text=Motivo de traspaso');
  // respuesta manual del asesor
  await page.fill('input[placeholder^="Escribe"]', 'Hola Jorge, soy del equipo. ¡Felicidades por los 10 años!');
  await page.click('button:has-text("Enviar")');
   await page.waitForSelector('text=Felicidades por los 10 años', { timeout: 10000 });
  await page.waitForTimeout(2500);
  await page.click('button:has-text("Jorge")');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: process.argv[2] + '/inbox.png' });
  for (const [link, file, wait] of [['Contactos y CRM', 'contacts', 'Nuevo'], ['Pedidos', 'orders', 'Pedidos'], ['Productos', 'products', 'DEMO-BASICA'], ['Base de conocimiento', 'knowledge', 'Preguntas frecuentes'], ['Automatizaciones', 'automations', 'fuera de horario'], ['Configuración', 'settings', 'Verify token']]) {
    await page.click(`aside a:has-text("${link}")`);
    await page.waitForSelector(`text=${wait}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.argv[2]}/${file}.png`, fullPage: true });
  }
  await page.click('button:has-text("Modo oscuro")');
  await page.click('aside a:has-text("Dashboard")');
  await page.waitForSelector('text=Conversaciones iniciadas');
  await page.waitForTimeout(400);
  await page.screenshot({ path: process.argv[2] + '/dashboard-dark.png' });
  if (errors.length) { console.error('Errores en consola:', errors); process.exit(1); }
  console.log('OK: recorrido del panel sin errores');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
