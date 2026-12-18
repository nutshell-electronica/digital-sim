/* DIGITAL-SIM · carcasa de la aplicación: páginas, navegación inferior, prácticas, informe */
(function () {
'use strict';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const AVATAR = window.__AVATAR__ || '';
const PAGES = [
  { id: 'kmap', n: 1, t: 'Tablas y Karnaugh', tip: 'Alt+1 · Tabla de verdad, Karnaugh y circuito (como Logisim)' },
  { id: 'schem', n: 2, t: 'Esquema lógico', tip: 'Alt+2 · Puertas, biestables e integrados con su patillaje, simulación y cronograma (como SimulIDE)' },
  { id: 'board', n: 3, t: 'Protoboard', tip: 'Alt+3 · Protoboard 830, placas Arduino/ESP32 con su programa, instrumentos (como Tinkercad)' },
  { id: 'fpga', n: 4, t: 'PLD · FPGA · ASIC', tip: 'Alt+4 · PROM, PLA, PAL, GAL, FPGA Alhambra II y ASIC' },
  { id: 'report', n: 5, t: 'Informe', tip: 'Alt+5 · Informe de la práctica con tus datos' }
];
const SIGLAS = [['TTL', 'Transistor-Transistor Logic', 'Familia lógica 74LS. Entrada baja: la puerta saca ≈ 0,4 mA por la patilla.'], ['CMOS', 'Complementary MOS', 'Familia 74HC. Entradas de impedancia muy alta: no pueden quedar al aire.'], ['DIP', 'Dual In-line Package', 'Encapsulado de dos filas de patillas; se monta a caballo del canal de la protoboard.'], ['VCC / GND', 'Alimentación / masa', '+5 V en la patilla de VCC y 0 V en la de GND (revisa cada hoja de datos).'], ['VOH · VOL', 'Tensiones de salida', 'Mínima en alto y máxima en bajo garantizadas.'], ['VIH · VIL', 'Tensiones de entrada', 'Mínima reconocida como 1 y máxima reconocida como 0.'], ['NMH = VOH − VIH', 'Margen de ruido en alto', ''], ['NML = VIL − VOL', 'Margen de ruido en bajo', ''], ['JK', 'Biestable JK', 'Con J = K = 1 cambia de estado en cada flanco activo.'], ['PR · CLR', 'Preset · Clear', 'Entradas asíncronas, activas a nivel bajo.'], ['555 monoestable', 'T = 1,1·R·C', ''], ['555 astable', 'tH = 0,693·(RA+RB)·C · tL = 0,693·RB·C', ''], ['MB102', 'Fuente para protoboard', 'Entrada 6,5–12 V, salidas 3,3 V o 5 V, máximo 700 mA, carriles superior e inferior independientes.'], ['FPGA', 'Field-Programmable Gate Array', 'Circuito que se configura, no se cablea.'], ['PWM', 'Pulse-Width Modulation', 'analogWrite(): tren de pulsos con ciclo de trabajo variable.'], ['I²C', 'Inter-Integrated Circuit', 'Bus de dos hilos SDA/SCL.']];

const MCU_TEMPLATE = 'void setup() {\n  \n}\n\nvoid loop() {\n  \n}\n';
const App = window.App = { practice: '', caps: {}, page: 'kmap', lastCompare: '', fpgaVerilog: '' };

function el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; }
App.avatarHTML = (px) => AVATAR ? `<img class="av" alt="" width="${px}" height="${px}" src="${AVATAR}">` : '';

App.init = function () {
  const root = $('#app');
  root.innerHTML = `<header class="top"><div class="auth">${App.avatarHTML(28)}<span>José Luis Guerrero Marín</span></div><div class="brand">DIGITAL-SIM</div>
    <nav class="menu"><button data-m="arch">Archivo ▾</button><button data-m="prac" id="mprac">Prácticas…</button><button data-m="ayuda">Ayuda ▾</button></nav><button class="b sm" id="hcode" hidden title="Muestra u oculta el panel de código y monitor serie">⌨ Código</button><div id="hsens" class="hsens" hidden></div><button class="b sm" id="hsx" hidden title="Ampliar la barra de controles de sensores (Esc para cerrar)">⤢ Sensores</button><div id="pcur" class="pcur"></div></header>
  <div id="tabs">${PAGES.map(p => `<button data-tab="${p.id}" title="${esc(p.tip)}"><b class="tn">${p.n}</b> ${p.t}</button>`).join('')}</div>
  <div id="pbar" hidden></div><main id="main">${PAGES.map(p => `<section class="pg" id="pg-${p.id}" hidden></section>`).join('')}</main>
  <div id="status"><span id="st1"></span><span id="st2"></span><span id="st4" title="Estado del autoguardado"></span><span class="sp"></span><span id="st3">Arrastra piezas del catálogo al lienzo · doble clic para editar sus valores · Supr borra</span></div>
  <div id="menupop" hidden></div><div id="toast"></div>
  <div class="ov" id="ov-home" hidden></div><div class="ov" id="ov-prac" hidden></div><div class="ov" id="ov-enun" hidden></div><div class="ov" id="ov-guide" hidden></div><div class="ov" id="ov-gloss" hidden></div><div class="ov" id="ov-bom" hidden></div><div class="ov" id="ov-chk" hidden></div><div class="ov" id="ov-share" hidden></div><div class="ov" id="ov-help" hidden></div>`;
  buildPractices(); buildGuide(); buildOverlays();
  App.kmap = new KarnaughUI($('#pg-kmap'), App);
  const sch = $('#pg-schem'); sch.classList.add('ed'); Schem.registerICs();
  App.schemEd = new Schem.Editor(sch, { onChange: (k, a) => App.onSchem(k, a) }); App.schem = App.schemEd;
  const bd = $('#pg-board'); bd.classList.add('ed'); App.boardEd = new Board.Editor(bd, { onChange: (k, a) => App.onBoard(k, a) }); App.board = App.boardEd;
  buildMcuPage(); if (window.VT && VT.panelInit) VT.panelInit(App); App.fpgaUI = new FpgaUI($('#pg-fpga'), App); App.fpgaUI.setMode('fpga'); $('#pg-fpga').classList.add('fp');
  buildReport();
  $('#tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) App.go(b.dataset.tab); };
  document.querySelector('header .menu').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; if (b.dataset.m === 'prac') { openOv('ov-prac'); } else menu(b, b.dataset.m); };
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menupop') && !e.target.closest('.menu')) $('#menupop').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.target.matches('input,textarea,select,[contenteditable]')) return;
    const k = e.key; if (k === 'Escape') { closeOv(); $('#menupop').hidden = true; } else if (k === 'F1' || k === '?') { e.preventDefault(); openOv('ov-guide'); }
    else if (e.altKey && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); App.go(PAGES[+e.code.slice(5) - 1].id); } });
  restore(); openShared(); window.addEventListener('hashchange', () => openShared());
  App.go('kmap'); requestAnimationFrame(tick);
  Home.init($('#ov-home'), { avatar: App.avatarHTML(34), onFree: () => App.openPractice('LIBRE'), onPrac: () => openOv('ov-prac'), onBack: () => closeOv() });
  document.querySelector('header .brand').onclick = () => openOv('ov-home'); document.querySelector('header .brand').title = 'Pantalla de inicio';
  openOv('ov-home'); if (window.VT && VT.bootDron && /[?&]dron=1/.test(location.search)) VT.bootDron(App);
};
function fs() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }
function closeOv() { document.querySelectorAll('.ov').forEach(o => o.hidden = true); }
function openOv(id) { closeOv(); if (id === 'ov-home') Home.setContinue(App.hasWork()); if (id === 'ov-prac') buildPractices(); if (id === 'ov-enun') buildEnun(App.enunId); $('#' + id).hidden = false; }
function menu(btn, which) {
  const m = $('#menupop'), r = btn.getBoundingClientRect();
  const items = which === 'arch' ? [['Nuevo (vacía todo)', 'new'], ['Abrir proyecto…', 'open'], ['Guardar proyecto (.json)', 'save'], ['Autoguardado en un archivo…', 'autofile'], ['Compartir por enlace…', 'share'], ['Lista de materiales de la protoboard', 'bom']] : [['Guía de uso (F1)', 'guide'], ['Novedades (versión ' + Versiones.ACTUAL + ')', 'news'], ['Siglas y fórmulas', 'gloss'], ['Atajos y consejos', 'help'], ['Pantalla completa', 'fs']];
  m.innerHTML = items.map(x => `<button data-x="${x[1]}">${x[0]}</button>`).join(''); m.style.left = r.left + 'px'; m.style.top = r.bottom + 'px'; m.hidden = false;
  m.onclick = (e) => { const b = e.target.closest('[data-x]'); if (!b) return; m.hidden = true; const x = b.dataset.x;
    if (x === 'guide') openOv('ov-guide'); else if (x === 'news') { openOv('ov-guide'); setTimeout(() => { const t = document.querySelector('#ov-guide #g14'); if (t) t.scrollIntoView({ block: 'start' }); }, 50); } else if (x === 'gloss') openOv('ov-gloss'); else if (x === 'help') openOv('ov-help'); else if (x === 'fs') fs();
    else if (x === 'save') saveFile(); else if (x === 'autofile') autoFile(); else if (x === 'open') $('#rpo').click(); else if (x === 'new') App.newProject(); else if (x === 'bom') showBom(); else if (x === 'share') shareLink(); };
}
/* autocorrección de la práctica: qué está bien y qué hay que corregir */
function showCheck() {
  let res; try { res = Correccion.run(App); } catch (e) { res = { R: [{ a: 'Práctica', k: 'info', m: 'No se ha podido comprobar: ' + e.message }] }; }
  const R = res.R, areas = [...new Set(R.map(r => r.a))], nb = R.filter(r => r.k === 'mal').length, ic = { ok: '✔', mal: '✘', info: 'ℹ' };
  const o = $('#ov-chk'), P = Practicas.get(App.practice);
  o.innerHTML = `<div class="ovc chk"><button class="ovx" data-close title="Cerrar (Esc)">×</button><h3>Comprobación de la práctica ${esc(App.practice)}${P ? ' · ' + esc(P.title) : ''}</h3>
    <p class="${nb ? 'chk-bad' : 'chk-good'}">${nb ? `Hay ${nb} cosa${nb > 1 ? 's' : ''} que corregir. Arréglalas y vuelve a pulsar «Comprobar».` : 'No he encontrado nada que corregir en lo que puedo revisar.'}</p>
    ${areas.map(a => `<h4>${esc(a)}</h4><ul class="chk-l">${R.filter(r => r.a === a).map(r => `<li class="chk-${r.k}"><span>${ic[r.k]}</span>${esc(r.m)}</li>`).join('')}</ul>`).join('')}
    <p class="mut sm">${res.auto ? 'En esta práctica se comprueban automáticamente ' + esc(res.auto) + ', además del montaje. ' : 'En esta práctica solo se revisa el montaje (alimentación, entradas al aire, LED sin resistencia, daños) y, si hay placa, el programa. '}Las medidas, las capturas y las respuestas del informe las revisa el profesor.</p></div>`;
  openOv('ov-chk'); }
/* lista de materiales del montaje */
function showBom() {
  const bm = Board.bom(App.board.board), o = $('#ov-bom'), tsv = Board.bomTSV(bm);
  o.innerHTML = `<div class="ovc"><button class="ovx" data-close title="Cerrar (Esc)">×</button><h3>Lista de materiales de la protoboard</h3><p class="mut">Lo que hay que sacar del almacén para montar de verdad lo que hay en la protoboard. Se pega en Word o en una hoja de cálculo con «Copiar».</p>${Board.bomHTML(bm, esc)}
    <div class="row"><button class="b prim" id="bomc">Copiar la tabla</button><button class="b" id="bomd">Descargar CSV</button></div></div>`;
  openOv('ov-bom');
  $('#bomc').onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(tsv) : Promise.reject()).then(() => App.toast('Tabla copiada: pégala en Word o en la hoja de cálculo.'), () => App.toast('No se pudo copiar: descarga el CSV.')); };
  $('#bomd').onclick = () => { const csv = '\ufeff' + tsv.split('\n').map(l => l.split('\t').map(c => /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c).join(';')).join('\r\n'), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'lista-de-materiales.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
}
App.toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(App._tt); App._tt = setTimeout(() => e.classList.remove('on'), 3800); };
App.newProject = function () { if (App.hasWork() && !confirm('Se vaciarán el esquema, la protoboard, la FPGA y la tabla. ¿Continuar?')) return; App.practice = ''; App.blank(); App.toast('Proyecto nuevo.'); App.go('schem'); App.touch(); };

App.go = function (id) {
  if (id === 'mcu') id = 'board';
  const prev = App.page;
  if (prev === 'schem' && id !== 'schem') App.caps.schem = App.schemEd.svgToDataURL();
  if (prev === 'board' && id !== 'board') { App.caps.board = App.boardEd.svgToImg(); App.caps.la = laImage(); }
  if (prev === 'fpga' && id !== 'fpga') { App.caps.fpga = App.fpgaUI.ed.svgToDataURL(); if (App.fpgaUI.mode === 'pld' || App.fpgaUI.pld.hasWork()) App.caps.pld = App.fpgaUI.pld.capture(); }
  App.page = id; PAGES.forEach(p => { const e = $('#pg-' + p.id); e.hidden = p.id !== id; });
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === id));
  if (id === 'schem') App.schemEd.dirty = true; if (id === 'board') { App.boardEd.dirty = true; if (!App.boardEd.fitted) App.boardEd.fit(); } if (id === 'fpga') App.fpgaUI.ed.dirty = true;
  if (id === 'kmap') App.kmap.render(); if (id === 'report') refreshReport(); if (id === 'board') refreshMcu(true); updatePbar();
  closeOv();
};
function laImage() { const c = App.boardEd.timing.c; try { return { svg: `<img src="${c.toDataURL('image/png')}" style="width:100%;border:1px solid #E2DFD8">` }; } catch (e) { return null; } }
App.touch = () => { App.fileDirty = true; autoStatus(); clearTimeout(App._sv); App._sv = setTimeout(() => { save(); if (App.fh) writeFH(); }, 600); };

/* ---------- inicio ---------- */
const icChip = (id) => { const h = DSim.dsHref(id); const nm = DSim.IC[id] ? DSim.IC[id].name : id; return h ? `<a class="chipl" href="${h}" target="_blank" rel="noopener" title="Hoja de datos en alldatasheet.es (versión HC)">${esc(nm)}</a>` : `<span class="chipl off" title="No hay hoja de datos en la carpeta">${esc(nm)}</span>`; };
function buildPractices() {
  const h = $('#ov-prac');
  const free = Practicas.free, frow = `<div class="prow free ${App.practice === 'LIBRE' ? 'cur' : ''}"><div class="pn">Libre</div><div class="pb"><div class="pt">${esc(free.title)}</div><div class="pd">${esc(free.brief)}</div><div class="pm">Sin enunciado ni informe guiado · empieza en <b>${Practicas.TOOLNAME[free.tool]}</b></div></div><button class="b ${App.practice === 'LIBRE' ? 'prim' : ''}" data-open="LIBRE">Abrir</button></div>`;
  const rows = frow + Practicas.list.map(p => `<div class="prow ${p.id === App.practice ? 'cur' : ''}"><div class="pn">${p.id}</div><div class="pb"><div class="pt">${esc(p.title)}</div><div class="pd">${esc(p.brief)}</div><div class="pm">Tema ${p.tema} · ${esc(p.ra)} · empieza en <b>${Practicas.TOOLNAME[p.tool]}</b></div>${p.ics.length ? `<div class="pm">Material: ${p.ics.map(icChip).join(' ')}</div>` : ''}</div><div class="pbtn"><button class="b ${p.id === App.practice ? 'prim' : ''}" data-open="${p.id}">Abrir</button><button class="b" data-enun="${p.id}">Enunciado</button></div></div>`).join('');
  h.innerHTML = `<div class="ovc"><button class="ovx" data-close title="Cerrar (Esc)">×</button><div class="kick">EQUIPOS MICROPROGRAMABLES</div><h3>Prácticas</h3>
    <p class="lead">Elige una práctica para ver su enunciado y el material. <button class="b" data-allpdf style="margin-left:8px" title="Un PDF con todos los guiones: elige «Guardar como PDF» en el diálogo de impresión">Todos los guiones en PDF</button> El espacio de trabajo siempre empieza vacío: tú montas el circuito, tú simulas y tú mides.</p>
    <div class="plgrid"><section class="plist">${rows}</section><aside>
    <div class="inv"><div class="ih">Cómo se trabaja</div><p>1. Arrastra piezas del catálogo (izquierda) al lienzo, o dibuja cables arrastrando de una patilla/agujero a otro.</p><p>2. Doble clic en una pieza para cambiar su valor.</p><p>3. Pulsa «Simular». Si algo falla, falla como en el taller: entrada al aire, VCC sin conectar, LED sin resistencia…</p><p>4. En «Informe» tienes tus tablas, mapas y capturas; tú añades lo medido y las fotos.</p><p>Primera vez: <a href="#" data-guide>Guía de uso</a>.</p></div>
    <div class="inv"><div class="ih">Integrados modelados</div><p>74LS/74HC 00, 02, 04, 08, 10, 14, 32, 86 · 74LS/74HC 74 y 76 · 74LS83 · 74LS/74HC 151 · 7442 · 74LS47/48 · 74LS148 · 74LS/74HC 165 · 74HC175 · 74HC595 · 74LS194 · NE555.</p></div></aside></div></div>`;
  h.onclick = (e) => { if (e.target.closest('[data-allpdf]')) { printGuiones(Practicas.list.map(p => p.id)); return; } const b = e.target.closest('[data-open]'); if (b) App.openPractice(b.dataset.open); const en = e.target.closest('[data-enun]'); if (en) { App.enunId = en.dataset.enun; openOv('ov-enun'); } const g = e.target.closest('[data-goto]'); const gd = e.target.closest('[data-guide]'); if (gd) { e.preventDefault(); openOv('ov-guide'); } };
}
/* enunciado: HTML del cuerpo, texto plano, copiar y guión en PDF (diálogo de impresión) */
function enunBody(id) {
  const p = Practicas.get(id), E = (Practicas.enun || {})[id]; if (!p || !E) return '';
  const box = (b) => { const k = /SEGURIDAD|ANTES DE DAR TENSI|ANTES DE EMPEZAR/.test(b.t) ? 'warn' : /TERMINADA/.test(b.t) ? 'chk' : /ENUNCIADO/.test(b.t) ? 'enu' : '';
    const body = k === 'chk' ? '<ul>' + b.p.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : b.p.map(x => `<p class="${/^[–-] /.test(x) ? 'bl' : ''}">${esc(x)}</p>`).join('');
    return `<div class="ebox ${k}"><div class="eh">${esc(b.t)}</div>${body}</div>`; };
  const mat = p.ics.map(icChip).join(' ');
  return `<div class="kick">PRÁCTICA ${p.id} · TEMA ${p.tema} · ${esc(p.ra)}</div><h3>${esc(p.title)}</h3>${E.boxes.map(box).join('')}${mat ? `<p class="pm">Hojas de datos: ${mat}</p>` : ''}
    ${E.heads.length ? `<div class="ebox"><div class="eh">APARTADOS DEL CUADERNO</div><ol class="eap">${E.heads.map(x => `<li>${esc(x.replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol></div>` : ''}`;
}
function enunText(id) {
  const p = Practicas.get(id), E = (Practicas.enun || {})[id]; if (!p || !E) return '';
  let t = `PRÁCTICA ${p.id} · TEMA ${p.tema} · ${p.ra}\n${p.title}\n`;
  E.boxes.forEach(b => { t += `\n${b.t}\n` + b.p.map(x => (/TERMINADA/.test(b.t) ? '• ' : '') + x).join('\n') + '\n'; });
  if (p.ics.length) t += `\nHojas de datos: ${p.ics.join(', ')}\n`;
  if (E.heads.length) t += '\nAPARTADOS DEL CUADERNO\n' + E.heads.map((x, i) => `${i + 1}. ${x.replace(/^\d+\.\s*/, '')}`).join('\n') + '\n';
  return t;
}
function copyText(t, msg) {
  const ok = () => App.toast(msg || 'Copiado.'), fb = () => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (er) { App.toast('No se pudo copiar: selecciona el texto a mano.'); } a.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fb); else fb();
}
function printGuiones(ids) {
  ids = ids.filter(i => (Practicas.enun || {})[i]); if (!ids.length) return App.toast('No hay enunciado que imprimir.');
  const old = $('#printroot'); if (old) old.remove(); const d = document.createElement('div'); d.id = 'printroot';
  d.innerHTML = ids.map(i => `<section class="guion">${enunBody(i)}</section>`).join(''); document.body.appendChild(d); document.body.classList.add('printing');
  App.toast('En el diálogo de impresión elige «Guardar como PDF».');
  setTimeout(() => { window.print(); setTimeout(() => { document.body.classList.remove('printing'); d.remove(); }, 400); }, 250);
}
/* enunciado completo de una práctica (tomado de su cuaderno) */
function buildEnun(id) {
  const p = Practicas.get(id), h = $('#ov-enun'), E = (Practicas.enun || {})[id]; if (!p || !E) { h.innerHTML = ''; return; }
  const box = (b) => { const k = /SEGURIDAD|ANTES DE DAR TENSI|ANTES DE EMPEZAR/.test(b.t) ? 'warn' : /TERMINADA/.test(b.t) ? 'chk' : /ENUNCIADO/.test(b.t) ? 'enu' : '';
    const body = k === 'chk' ? '<ul>' + b.p.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : b.p.map(x => `<p class="${/^[–-] /.test(x) ? 'bl' : ''}">${esc(x)}</p>`).join('');
    return `<div class="ebox ${k}"><div class="eh">${esc(b.t)}</div>${body}</div>`; };
  const cur = App.practice === id, mat = p.ics.map(icChip).join(' ');
  h.innerHTML = `<div class="ovc enun"><button class="ovx" data-close title="Cerrar (Esc)">×</button>${enunBody(id)}
    <div class="eact"><button class="b" data-ecopy="${p.id}" title="Copia el enunciado como texto">Copiar enunciado</button><button class="b" data-epdf="${p.id}" title="Abre el diálogo de impresión: elige «Guardar como PDF»">Guión en PDF</button>${cur ? '<button class="b prim" data-estart>Empezar a trabajar</button>' : `<button class="b prim" data-eopen="${p.id}">Abrir esta práctica</button>`}<button class="b" data-close>Cerrar</button></div></div>`;
  h.onclick = (e) => { const cp = e.target.closest('[data-ecopy]'); if (cp) copyText(enunText(cp.dataset.ecopy), 'Enunciado copiado al portapapeles.'); const pd = e.target.closest('[data-epdf]'); if (pd) printGuiones([pd.dataset.epdf]);
    if (e.target.closest('[data-estart]')) { closeOv(); App.go(p.tool); } const o = e.target.closest('[data-eopen]'); if (o) App.openPractice(o.dataset.eopen, true); };
}
/* barra con el enunciado de la práctica actual */
function updatePbar() {
  const b = $('#pbar'), p = Practicas.get(App.practice);
  const show = p && App.page !== 'report';
  b.hidden = !show; if (!show) return;
  const mat = p.ics.map(icChip).join(' ');
  b.innerHTML = `<div class="pb1"><b>${p.free ? 'Modo libre' : 'Práctica ' + p.id}</b> · ${p.free ? '' : esc(p.title)} <span class="mut">— ${esc(p.brief)}</span> ${p.free ? '' : '<button class="b sm" id="pbe">Enunciado</button> <button class="b sm prim" id="pbk" title="Revisa la tabla, el esquema, la protoboard y el programa contra el enunciado y te dice qué corregir">✔ Comprobar</button>'} <button class="b sm" id="pbt">${p.free ? 'Cómo se trabaja ▾' : 'Método de trabajo ▾'}</button></div>${mat ? `<div class="pb2">Hojas de datos: ${mat}</div>` : ''}<ol class="pb3" id="pbs" hidden>${p.pasos.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  $('#pbt').onclick = () => { const o = $('#pbs'); o.hidden = !o.hidden; };
  const be = $('#pbe'); if (be) be.onclick = () => { App.enunId = App.practice; openOv('ov-enun'); };
  const bk = $('#pbk'); if (bk) bk.onclick = showCheck;
}

App.openPractice = function (id, noEnun) {
  const p = Practicas.get(id); if (!p) return;
  const dirty = App.hasWork && App.hasWork();
  if (dirty && !confirm('Al abrir otra práctica se vacían los editores (esquema, protoboard, FPGA, tabla). ¿Continuar? Guarda antes el proyecto (Archivo ▸ Guardar) si quieres conservarlo.')) return;
  App.practice = id; App.blank();
  App.toast(p.free ? 'Modo libre: espacio de trabajo vacío, sin enunciado.' : `Práctica ${id}: espacio de trabajo vacío. Monta tu circuito desde cero.`); App.go(p.tool); App.touch();
  if (p.free || noEnun) closeOv(); else { App.enunId = id; openOv('ov-enun'); }
};
App.blank = function () {
  App.caps = {}; App.lastCompare = ''; App.mcuCtl = null; App.fpgaVerilog = '';
  const st = Report.state; st.fields = {}; st.photos = {};
  App.kmap.st = { n: 3, names: ['A', 'B', 'C'], outs: [{ name: 'F', t: new Array(8).fill(0) }], title: '', dcAs: 'auto' }; App.kmap.recalc(); App.kmap.render();
  App.schemEd.load(new Schem.Doc().toJSON()); App.fpgaUI.ed.load(new Schem.Doc().toJSON()); App.fpgaUI.pld.reset(); App.fpgaUI.asic.reset(); App.pldText = ''; App.asicText = '';
  const nb = Board.newBoard(); App.boardEd.load(nb); App.boardEd.log = []; if ($('#mcc')) { $('#mcc').value = MCU_TEMPLATE; $('#mcsr').dataset.n = ''; }
};
App.hasWork = function () { try { return App.schemEd.doc.parts.length > 0 || App.boardEd.board.items.length > 0 || App.fpgaUI.ed.doc.parts.length > 0 || App.fpgaUI.pld.hasWork(); } catch (e) { return false; } };

/* ---------- guía de uso ---------- */
function buildGuide() {
  const g = $('#ov-guide');
  const icrows = Object.keys(DSim.IC).map(k => { const d = DSim.IC[k], h = DSim.dsHref(k); const f = DSim.dsFile(k); if (!f) return `<tr><td><b>${esc(d.name)}</b></td><td>${esc(d.desc)}</td><td class="mut">sin versión HC; búscala en alldatasheet.es</td></tr>`;
    return `<tr><td><b>${esc(d.name)}</b></td><td>${esc(d.desc)}</td><td><a href="${h}" target="_blank" rel="noopener">${esc(f)} · ${DSim.dsMaker(k)} (alldatasheet.es)</a></td></tr>`; }).join('');
  g.innerHTML = `<button class="ovx" data-close title="Cerrar (Esc)">×</button><div class="guide"><nav class="gtoc"><div class="ih">Contenido</div>${[['g1', '1 · Qué es y cómo se trabaja'], ['g2', '2 · Tablas y Karnaugh'], ['g3', '3 · Esquema lógico'], ['g4', '4 · Protoboard'], ['g5', '5 · Instrumentos'], ['g6', '6 · Programar Arduino / ESP32'], ['g7', '7 · FPGA Alhambra II'], ['g8', '8 · Informe de práctica'], ['g9', '9 · Errores que puedes cometer'], ['g10', '10 · Límites del simulador'], ['g11', '11 · Atajos de teclado'], ['g13', '12 · Pod del dron y SANT·SIM'], ['g12', '13 · Hojas de datos'], ['g14', '14 · Historial de versiones']].map(x => `<a href="#" data-sc="${x[0]}">${x[1]}</a>`).join('')}</nav>
  <article>
  <h1>Guía de uso</h1><p class="lead">El simulador no monta nada por ti: parte de un espacio vacío y trabaja con las mismas piezas y medidas que en el taller. Deja cometer errores y los muestra como los vería el instrumento.</p>

  <h2 id="g1">1 · Qué es y cómo se trabaja</h2>
  <p>Son cinco módulos que comparten el mismo motor de simulación. Lo que montas en el esquema y lo que montas en la protoboard se calcula igual (tensiones y corrientes reales de cada nudo, no solo ceros y unos).</p>
  <ul><li><b>Tablas y Karnaugh</b>: sustituye a Logisim. Para analizar y simplificar funciones.</li><li><b>Esquema lógico</b>: sustituye a SimulIDE. Puertas, biestables e integrados con su patillaje, y cronograma.</li><li><b>Protoboard</b>: sustituye a Tinkercad. Protoboard de 830 puntos, fuente MB102, multímetro, sonda lógica y analizador lógico de 8 canales. Al seleccionar una placa Arduino o ESP32 aparece su programa a la derecha.</li><li><b>FPGA Alhambra II</b>: diseño con puertas, asignación de pines y placa virtual.</li></ul>
  <p><b>Flujo recomendado:</b> abre la práctica en «Prácticas» → lee el enunciado y la hoja de datos del integrado (enlace en la barra superior) → razona el circuito → monta → mide → ajusta → «Informe». La barra de la práctica, bajo el título, tiene el botón «Método de trabajo» con una guía de pasos (no con la solución).</p>

  <h2 id="g2">2 · Tablas y Karnaugh</h2>
  <ol><li>Elige el número de variables (2 a 4) y escribe sus nombres; la primera es la más significativa (MSB). Añade o quita salidas.</li><li>Haz clic en una celda de la tabla de verdad (o del mapa) para ciclar <b>0 → 1 → X → 0</b>. La X es una combinación indiferente: el simulador la toma como 1 o como 0 según convenga y te dice cuáles ha usado.</li><li>Debajo de cada mapa tienes la expresión simplificada (Quine-McCluskey, mínimo exacto), los grupos con su color y las variables que no intervienen.</li><li>Apartado «Circuito con puertas de 2 entradas»: cuenta cuántas puertas e integrados necesitas con puertas estándar o solo con NAND. «Ver Verilog» muestra la función en código.</li><li>«Generar esquema» crea el circuito en el módulo Esquema (úsalo para comprobar tu propio diseño, no para saltártelo); «Comparar con el esquema» confronta la tabla de verdad de lo que has dibujado con la de este módulo y muestra las filas que difieren. «Enviar al informe» guarda mapas y expresiones.</li></ol>

  <h2 id="g3">3 · Esquema lógico</h2>
  <ul><li><b>Cables con codos</b>: pica en una patilla, luego en zonas libres para ir poniendo codos (el trazado sale siempre en horizontal y vertical) y termina picando en otra patilla <b>o en cualquier punto de otro cable</b>, y se crea un nudo ahí. El programa elige el trazado con el mínimo de codos. Esc cancela. También vale arrastrar directamente de patilla a patilla.</li><li><b>Deshacer y rehacer</b>: Ctrl+Z deshace la última acción (colocar, mover, cablear, borrar, girar, cambiar un valor, pegar, vaciar…) y Ctrl+Y o Ctrl+Mayús+Z la rehacen; también están los botones ↶ y ↷ de la barra. Guarda hasta 100 pasos en el esquema y otros 100 en la protoboard. No deshace el programa de la placa (el editor de código tiene su propio Ctrl+Z), ni la EEPROM, ni la posición de interruptores, pulsadores y controles de los sensores. Al abrir un proyecto o empezar uno nuevo el historial se vacía.</li><li><b>Copiar y pegar</b>: selecciona uno o varios componentes (clic o recuadro), Ctrl+C y Ctrl+V. La copia aparece al lado, con los cables que unían los componentes copiados, nuevos identificadores y ya seleccionada para arrastrarla a su sitio. Ctrl+X corta. Funciona también en la protoboard: la copia se pega en columnas libres a un lado.</li><li><b>Interruptor y pulsador</b>: en «Entradas» hay un <b>Interruptor</b> y un <b>Pulsador</b> reales, de dos terminales y con su símbolo eléctrico: abren o cierran el circuito, y tú pones la tensión (+5 V, resistencias, GND). Clic en el interruptor lo abre o cierra; el pulsador conduce mientras lo mantienes pulsado (NA) o al revés (NC). Las «Entrada digital fija» y «Entrada digital pulsada» dan directamente un 0 o un 1, para simplificar.</li><li><b>Colocar</b>: arrastra un componente del catálogo (izquierda) y suéltalo en el lienzo; también vale hacer clic en él y luego en el lienzo. Supr o Retroceso borran la selección. Los integrados salen con su caja y el nombre de cada pata.</li><li><b>Editar valores</b>: doble clic sobre el componente (resistencia, color del LED, nombre, frecuencia del reloj, número de entradas…). El enlace a la hoja de datos de un integrado sale en ese mismo cuadro.</li><li><b>Cablear</b>: arrastra desde una patilla hasta otra (o haz clic en una y luego en la otra). El cable se dibuja ortogonal. Selecciona un cable y pulsa Supr para borrarlo.</li><li><b>Mover</b>: arrastra el componente. Arrastra el fondo para desplazar la vista y usa la rueda para el zoom.</li><li><b>Antes del montaje físico</b>: este esquema se simula por sí solo (pestaña «Esquema lógico», botón Simular). Compruébalo aquí y después móntalo en la protoboard.</li><li><b>Entradas</b>: interruptor (clic para cambiar 0/1), pulsador (activo mientras lo mantienes), reloj (frecuencia en Hz, se edita en Propiedades), +5 V y GND.</li><li><b>Alimentación de los integrados</b>: en el esquema lógico los integrados se alimentan solos (VCC y GND), para que te centres en la lógica. La alimentación real, con sus cables y errores posibles, se trabaja en la pestaña Protoboard.</li><li><b>Cronograma</b>: añade «Señal para cronograma» a los nudos que quieras ver. Con los cursores mides periodo, frecuencia y ciclo de trabajo. Los glitches se dibujan.</li><li>«Tabla de verdad del circuito» extrae la tabla de las entradas y salidas rotuladas del esquema.</li></ul>

  <h2 id="g4">4 · Protoboard (830 puntos)</h2>
  <ul><li><b>Mover resistencias, LED y condensadores</b>: arrástralos a cualquier agujero, también a los de los carriles de alimentación. Si los sacas de la placa quedan sueltos y sin conectar (útil para reordenarlos); al devolverlos a un agujero se vuelven a conectar. Los integrados, pulsadores, relojes, microinterruptores y displays también se pueden sacar de la placa: quedan sueltos y sin conectar hasta que los vuelvas a soltar sobre ella. Al sacar un pulsador, agárralo por el borde de su cuerpo: el botón central lo pulsa.</li><li><b>Colocación libre</b>: integrados, microinterruptores, pulsadores, displays y el generador de reloj se pueden poner en cualquier fila de la placa, también sin respetar el canal central. Si se montan mal (patas en cortocircuito, por ejemplo), la simulación lo refleja y salta el aviso.</li><li><b>Autoajuste</b>: junto a Velocidad y Paso. Detecta el reloj más rápido, ajusta velocidad, paso y ventana del analizador y arranca la simulación para que la señal cruce la pantalla en unos 6 s.</li><li><b>Generador de reloj</b>: módulo de 3 patas (VCC, CLK y GND) para las prácticas secuenciales. Alimenta VCC (3,3–5 V) y GND como cualquier integrado, y cablea CLK a la entrada de reloj. Haz clic en él para fijar la frecuencia (de 0,01 Hz a 100 kHz, admite 1k, 10k…) y el ciclo de trabajo. Sin alimentación no da señal.</li><li><b>Disposición</b>: 63 columnas con las filas a–e arriba/f–j abajo unidas dentro de cada columna (el canal central las separa) y 4 carriles de alimentación (T+, T−, B+, B−) de 50 agujeros.</li><li><b>Piezas</b>: arrástralas del catálogo a la placa: resistencia (con código de colores), LED (el extremo con el círculo es el ánodo), condensador, pulsador de 4 patas, minipuerto DIP 8, displays de 7 segmentos (5161 de ánodo común y de cátodo común) e integrados DIP. Al soltar, la pieza se encaja en los agujeros más cercanos: colócala donde quieras, también mal.</li><li><b>Cables</b>: arrastra de un agujero a otro. El color se cambia con doble clic sobre el cable.</li><li><b>Mover y editar</b>: arrastra una pieza para moverla; con la pieza seleccionada aparecen círculos en sus extremos para recolocar solo un lado. Doble clic = cambiar valor (resistencia, color, condensador, referencia del integrado…).</li><li><b>Integrados</b>: se montan a caballo del canal central. Si los sueltas mal alineados, verás qué pasa.</li><li><b>Alimentación</b>: la fuente MB102 va a los carriles. Elige 3,3 V o 5 V en cada carril superior e inferior y su interruptor. Hay que cablear los carriles a las filas, y los integrados necesitan sus patas VCC y GND cableadas.</li><li><b>Vista</b>: rueda = zoom; arrastra el fondo para desplazar. Pasa el ratón por un agujero para ver su tensión y a qué nudo pertenece. En el panel derecho, la tabla de patas de un integrado muestra el nivel de cada una.</li><li><b>Pausar / Reiniciar / Velocidad / Paso</b>: la simulación es de paso fijo. Para ver ceros y unos de un reloj rápido (555), baja el paso; para ver cosas lentas, sube la velocidad.</li></ul>
  <h3>Sensores y actuadores (persiana «Sensores y actuadores» de la protoboard)</h3>
  <ul><li><b>Cómo se usan</b>: arrastra la pieza a la placa; sus patillas entran en una fila de agujeros (en la placa se ve la etiqueta de cada patilla). Alimenta cada módulo según su hoja de características y comprueba con el multímetro. Con la pieza seleccionada, el panel de la derecha muestra sus <b>estímulos físicos</b>: temperatura, luz, distancia, humedad, movimiento, giro del potenciómetro, etc. Cambia el control y el circuito reacciona.</li>
  <li><b>Sensores</b>: potenciómetro, joystick KY-023, LDR, NTC 10 kΩ, TMP36, LM35, DHT11, DHT22, DS18B20, HC-SR04, PIR HC-SR501, humedad de suelo FC-28, gas MQ-2 y llama IR. <b>Actuadores</b>: servo SG90, zumbador activo y pasivo (suenan de verdad), módulo relé, motor DC y LED RGB.</li>
  <li><b>Programación</b>: en el editor de la placa funcionan <code>pulseIn</code>, <code>tone/noTone</code>, <code>analogWrite</code>, <code>Servo.h</code>, <code>DHT.h</code>, <code>OneWire.h</code> y <code>DallasTemperature.h</code>. Hay un ejemplo de cada sensor en la lista de ejemplos del editor.</li>
  <li><b>Buses I²C y SPI</b>: BMP280, MPU6050 y OLED SSD1306 (I²C: SDA/SCL del UNO = A4/A5, del ESP32-S3 = GPIO8/9) ADC MCP3008 y lector RFID RC522 (SPI; alimentado a 3,3 V, con la tarjeta elegida en un desplegable de la barra superior y botón «Acercar tarjeta» y librería MFRC522: UID, lectura/escritura de bloques y volcado). Cablea como en la realidad: el dispositivo solo responde si está alimentado y sus patillas van a los pines del bus. Se emulan a nivel de librería (Wire, SPI, Adafruit_BMP280, Adafruit_MPU6050, Adafruit_SSD1306, MCP3008), sin temporización de bits.</li>
  <li><b>Entrada por el monitor serie</b>: escribe bajo el monitor y pulsa Enter (↑ repite lo anterior). Funcionan <code>Serial.available/read/peek</code>, <code>parseInt</code>, <code>parseFloat</code>, <code>readString</code>, <code>readStringUntil</code> y <code>setTimeout</code>. Los caracteres llegan con el retardo real de los baudios y el búfer es de 64 bytes (UNO) o 256 (ESP32). El selector de fin de línea hace lo mismo que el del IDE de Arduino: con «Nueva línea» el salto queda en el búfer tras un <code>parseInt</code> y la vuelta siguiente espera 1 s y lee 0, como en la placa real.</li>
  <li><b>Interrupciones</b>: <code>attachInterrupt(digitalPinToInterrupt(pin), rutina, FALLING | RISING | CHANGE | LOW)</code>, <code>detachInterrupt</code>, <code>noInterrupts()</code> e <code>interrupts()</code>. En la UNO solo los pines 2 y 3 admiten interrupción (el monitor avisa si usas otro). La rutina se ejecuta de principio a fin: no uses <code>delay()</code> en ella y declara <code>volatile</code> lo que comparta con el programa. En el ESP32 puedes escribir <code>IRAM_ATTR</code>.</li>
  <li><b>char es un número</b>: como en C, <code>'a'</code> vale 97. Funcionan <code>c - 'a'</code>, <code>c - '0'</code>, <code>c + 1</code>, <code>c++</code>, <code>c &gt;= 'a' &amp;&amp; c &lt;= 'z'</code>, <code>switch</code> con <code>case 'a':</code> y las funciones que devuelven <code>char</code>. Al imprimirlo o sumarlo a un <code>String</code> (<code>s += c</code>) sale la letra. <code>toupper</code> y <code>tolower</code> devuelven un <code>int</code>, igual que en C, así que <code>Serial.print(toupper(c))</code> imprime el número: usa <code>(char)toupper(c)</code> o guárdalo en un <code>char</code>. También hay <code>isDigit</code>, <code>isAlpha</code>, <code>isUpperCase</code>, <code>isSpace</code>… y las de C (<code>isdigit</code>, <code>isalpha</code>…). Un <code>char</code> que vale 0 es falso en un <code>if</code>.</li>
  <li><b>shiftOut, shiftIn, 74HC595 y 74HC165</b>: <code>shiftOut(datos, reloj, MSBFIRST | LSBFIRST, valor)</code> saca un byte por un 74HC595 (en «Integrados»), y <code>shiftIn</code> lo lee de un 74HC165. En el 595 los datos pasan a las salidas con el flanco de subida de STCP (el «cerrojo»), MR̅ va a VCC y OE̅ a GND. <code>shiftIn</code> lee después del flanco de subida, como el de Arduino: con un 74HC165 se pierde el primer bit si no pones el reloj a 1 antes de leer, igual que en la placa real. Cada pin cambia como mucho una vez por paso de simulación. Si el programa da un pulso de reloj con dos <code>digitalWrite</code> seguidos, el segundo cambio espera al paso siguiente, para que el integrado vea todos los flancos; por eso un byte tarda unos 0,8 ms en salir, en vez de los 0,1 ms de la placa real.</li>
  <li><b>Teclado 4×4 y librería Keypad</b>: el «Teclado 4×4» (en «Sensores») es una matriz de pulsadores sin electrónica: patas F1-F4 (filas) y C1-C4 (columnas). Con <code>#include &lt;Keypad.h&gt;</code> funcionan <code>Keypad(makeKeymap(teclas), filas, columnas, 4, 4)</code>, <code>getKey()</code> (devuelve <code>NO_KEY</code>, que vale 0, si no hay tecla nueva), <code>waitForKey()</code>, <code>getState()</code>, <code>isPressed()</code>, <code>setDebounceTime()</code>, <code>setHoldTime()</code> y <code>addEventListener()</code>. La librería barre el teclado de verdad: pone a 0 una columna cada vez y lee las filas con <code>INPUT_PULLUP</code>, así que un cable cambiado da teclas equivocadas, como en el taller. Mientras simulas, haz clic en una tecla y mantenla; con Mayús + clic se queda pulsada. En la barra superior también se elige la tecla. Una tecla pulsada durante un <code>delay()</code> se pierde, igual que en la placa real. Ejemplo 2.11: clave de acceso. Los arrays de dos dimensiones (<code>char teclas[4][4] = {{…}}</code>) ya se admiten.</li>
  <li><b>Display de 7 segmentos con la placa</b>: los ejemplos 5.4 (un pin por segmento) y 5.5 (con un 74HC595, solo 3 pines) montan el circuito completo, con una resistencia de 330 Ω por segmento y el común del display a GND.</li>
  <li><b>NeoPixel</b> (en «Actuadores»: tira de 8 y anillos de 12 y 16 LED WS2812B): patas GND, DIN y 5V. Librería <code>Adafruit_NeoPixel</code>: <code>begin</code>, <code>setPixelColor</code>, <code>Color</code>, <code>show</code>, <code>clear</code>, <code>fill</code>, <code>setBrightness</code>, <code>ColorHSV</code>, <code>rainbow</code>. Los colores solo cambian con <code>show()</code>. DIN tiene que ir al pin del programa directamente o con una resistencia en serie de hasta 1 kΩ, y GND tiene que ser común. La lectura de la pieza da el consumo (hasta 60 mA por LED en blanco).</li>
  <li><b>LCD 16×2 y 20×4 I²C</b> (en «Actuadores»): pantallas HD44780 con adaptador PCF8574 (0x27 o 0x3F), montadas de verdad en el bus I²C. Librería <code>LiquidCrystal_I2C</code>: <code>init</code>, <code>backlight</code>, <code>setCursor</code>, <code>print</code>, <code>write</code>, <code>clear</code>, <code>createChar</code> (8 caracteres propios; admite <code>B01010</code>), <code>scrollDisplayLeft</code>, <code>cursor</code>, <code>blink</code>. Se comportan como las reales: sin <code>init()</code> salen rectángulos en la primera línea, sin <code>backlight()</code> la luz queda apagada, el contraste se ajusta en la barra de sensores, a 3,3 V apenas se ve, el texto que pasa de la columna 16 se pierde (en la 20×4 salta a la tercera línea) y la «ñ» o el «°» escritos tal cual salen como símbolos raros (el grado es <code>lcd.write(223)</code>). Si en la protoboard no hay ninguna LCD I²C, el texto sale en la LCD virtual del panel con un aviso.</li>
  <li><b>Encoder rotativo KY-040</b> (en «Sensores»): patas CLK, DT, SW, + y GND. Gíralo con los botones ↺ / ↻ de la barra de sensores (cada clic es un paso: CLK y DT bajan desfasados) y pulsa el eje con la casilla. CLK y DT llevan pull-up en el módulo; SW no (usa <code>INPUT_PULLUP</code>).</li>
  <li><b>Relojes RTC DS1307 y DS3231</b> (en «Sensores», I²C 0x68). Librería <code>RTClib</code>: <code>RTC_DS3231 rtc;</code>, <code>begin</code>, <code>now</code>, <code>adjust(DateTime(F(__DATE__), F(__TIME__)))</code>, <code>isrunning</code>, <code>lostPower</code>, <code>getTemperature</code>, y <code>DateTime</code> (<code>year()</code>, <code>hour()</code>, <code>dayOfTheWeek()</code>, <code>timestamp()</code>, <code>toString("DD/MM/YYYY")</code>…) con <code>TimeSpan</code>. «Con pila y en hora» arranca con la hora del ordenador; «Sin pila» arranca el 1/1/2000 y el DS1307 está parado hasta <code>adjust()</code>. El DS1307 necesita 5 V: a 3,3 V no responde y <code>now()</code> devuelve 2165/165/165 165:165:85, como el real. El DS3231 comparte dirección con el MPU6050.</li>
  <li><b>PWM y temporizadores</b>: en el ESP32, <code>ledcAttach(pin, frecuencia, bits)</code>, <code>ledcWrite</code>, <code>ledcFade</code>, <code>ledcWriteTone</code> y <code>ledcRead</code> (núcleo 3.x; también <code>ledcSetup</code> + <code>ledcAttachPin</code> del 2.x), temporizadores con <code>timerBegin</code>, <code>timerAttachInterrupt</code> y <code>timerAlarm</code> (o <code>timerAlarmWrite</code> + <code>timerAlarmEnable</code> del 2.x) y <code>Ticker</code>. En el UNO, la librería <code>TimerOne</code>: <code>Timer1.initialize(µs)</code>, <code>attachInterrupt</code> y <code>pwm</code> de 10 bits en los pines 9 y 10. La rutina del temporizador se ejecuta entera, como las de <code>attachInterrupt</code>. El paso de simulación (50 µs) es el grano más fino: un PWM de 5 kHz solo tiene 4 escalones por periodo, aunque el brillo medio del LED es el correcto. Ejemplos 7.2 y 7.3.</li>
  <li><b>Display de 4 dígitos</b> (en «Actuadores», 5641AS de cátodo común o 5641BS de ánodo común): los cuatro dígitos comparten los segmentos, así que hay que multiplexar, encendiendo un dígito cada vez durante unos milisegundos. El dibujo muestra el brillo medio de los últimos 40 ms, como lo ve el ojo. Si el barrido es lento, los dígitos parpadean; si no apagas los dígitos antes de cambiar los segmentos, aparecen «fantasmas». La pata de un dígito lleva la corriente de hasta 8 segmentos: con 330 Ω pasaría de los 40 mA del pin, así que en el ejemplo 5.6 se usan resistencias de 1 kΩ.</li>
  <li><b>WiFi y MQTT (ESP32)</b>: con <code>#include &lt;WiFi.h&gt;</code> y <code>PubSubClient</code> la placa se conecta al router virtual del aula y a su bróker MQTT (<code>broker.emi.local</code>, puerto 1883). En el panel «WiFi y MQTT», bajo el monitor serie, cambias el nombre y la contraseña del router y la cobertura (o lo apagas), ves lo que publica la placa y publicas mensajes hacia ella como si fueras el móvil. Si no llamas a <code>client.loop()</code> en 15 s el bróker te desconecta, como el de verdad. El Arduino UNO no tiene WiFi. Mira el ejemplo 8.1. No hay Bluetooth.</li>
  <li><b>Servidor web (ESP32)</b>: con <code>WebServer server(80)</code>, <code>server.on("/", rutina)</code>, <code>server.send(200, "text/html", pagina)</code> y <code>server.handleClient()</code> en <code>loop()</code>, el navegador del panel «WiFi y MQTT» abre la página de la placa en <code>http://192.168.1.37/</code> (o <code>http://nombre.local/</code> con <code>MDNS.begin("nombre")</code>). Funcionan los enlaces, los formularios (<code>server.arg("campo")</code>), las redirecciones y <code>fetch()</code> desde la página. Las cadenas en bruto <code>R"rawliteral(…)rawliteral"</code> y <code>PROGMEM</code> se aceptan. Mira el ejemplo 8.2.</li>
  <li><b>Programar con bloques</b>: el botón «🧩 Bloques» encima del código cambia el editor por bloques. A la izquierda está la paleta (Salida, Entrada, Control, Matemáticas, Variables y Monitor serie): arrastra un bloque y suéltalo en «Al arrancar» (se ejecuta una vez) o en «Repetir siempre», entre otros bloques o dentro de «si», «repetir» o «mientras». Los huecos de valor admiten un número escrito o un bloque de valor (leer un pin, una operación, una comparación, una variable…). Para borrar, arrastra el bloque a la papelera o pulsa su ✕. El C++ que sale de los bloques se ve debajo y es el que se simula; los <code>pinMode</code> y <code>Serial.begin</code> se ponen solos. «⌨ Texto» vuelve al editor con ese código para seguir a mano; si después vuelves a bloques, el texto se genera de nuevo desde los bloques. El depurador funciona en modo texto.</li>
  <li><b>Botones de la placa</b>: el pulsador <b>RESET</b> del UNO y del Nano, y <b>RST</b> del ESP32-S3, reinician el programa desde <code>setup()</code> sin volver a compilar (la EEPROM se conserva y <code>millis()</code> vuelve a 0). Mientras lo mantienes pulsado, la placa está parada y sus pines quedan como entradas, como en la real. El botón <b>BOOT</b> del ESP32-S3 está unido al GPIO0: pulsado lo pone a 0, así que sirve como pulsador con <code>pinMode(0, INPUT_PULLUP)</code> y <code>digitalRead(0)</code>, o con <code>attachInterrupt(digitalPinToInterrupt(0), rutina, FALLING)</code>.</li>
  <li><b>Arduino Nano</b>: en «Alimentación y placas» o en el desplegable «Placa». Lleva el mismo ATmega328P que el UNO, así que el programa, los tiempos, el ADC de 10 bits y los 5 V son iguales, y los ejemplos del UNO funcionan con los mismos números de pin. Tiene dos entradas más, <code>A6</code> y <code>A7</code>, que solo son analógicas: con <code>pinMode</code>, <code>digitalRead</code> o <code>digitalWrite</code> en ellas el simulador avisa (en el Nano real no funcionan). I²C en A4/A5 y SPI en 10–13, como en el UNO.</li>
  <li><b>Pestañas del programa</b> (como en el IDE de Arduino): el botón «＋» encima del código crea una pestaña. Una pestaña <code>.h</code> (por ejemplo <code>motor.h</code>) se copia donde el programa principal pone <code>#include "motor.h"</code>; una <code>.ino</code> o <code>.cpp</code> se añade al final del programa. En la pestaña abierta, ✎ cambia el nombre y ✕ la borra. Los puntos de ruptura del depurador funcionan en todas las pestañas, y si el programa se para en otra pestaña, se abre sola. Los <b>prototipos</b> de funciones (<code>int suma(int a, int b);</code>) se aceptan como en C++.</li>
  <li><b>Depurador (🐞 Depurar)</b>: haz clic en el número de una línea del código para poner un <b>punto de ruptura</b> (se pone en rojo; otro clic lo quita) y pulsa «🐞 Depurar». El programa se para <b>antes de ejecutar</b> esa línea, que se marca en amarillo, y aparece la ventana de variables: las <b>locales</b> de la función en la que está, las <b>globales</b>, la pila de llamadas (<code>loop() › suma()</code>) y <code>millis()</code>. Los char se ven como letra y código (<code>'a' (97)</code>) y los arrays entre llaves. Botones: <b>▶ Continuar</b> (F8) hasta el siguiente punto de ruptura · <b>⤵ Paso a paso</b> (F11) una línea, entrando en tus funciones · <b>↷ Paso por encima</b> (F10) una línea, sin entrar en las funciones a las que llama · <b>⤴ Salir de la función</b> (Mayús+F11) · <b>❚❚ Pausar</b> donde esté · <b>■ Terminar</b>. Sin puntos de ruptura se para en la primera línea de <code>setup()</code>. Mientras está parado, el circuito también se congela, así que <code>millis()</code> no avanza; un <code>delay()</code> sí transcurre al pasar por encima de él. No se para dentro de las rutinas de interrupción ni en los métodos de las clases. «▶ Compilar y simular» vuelve a la ejecución normal.</li>
  <li><b>EEPROM y Preferences</b>: <code>EEPROM.read/write/update/get/put</code> y <code>EEPROM[i]</code>. La UNO tiene 1024 bytes y una posición sin escribir vale 255. En el ESP32 hay que llamar a <code>EEPROM.begin(n)</code> y los cambios no se guardan hasta <code>EEPROM.commit()</code>; también hay <code>Preferences</code> (<code>putInt/getInt</code>, <code>putString/getString</code>…). Los datos se guardan en el proyecto: sobreviven a «Compilar y simular», a guardar y abrir el archivo y al autoguardado. «Borrar EEPROM» los deja a 255.</li>
  <li><b>Editor de código</b>: «⤢ Ampliar» lo abre a casi toda la pantalla (con el monitor serie y la LCD al lado; Esc o «⤡ Reducir» vuelve); también puedes arrastrar la barra gris bajo el editor o usar ▲ ▼ para cambiar su alto.</li>
  <li><b>Arrastrar piezas</b>: se mueven con libertad; solo se «imantan» a un agujero cuando quedan a menos de unos 6 px. Una pieza que queda entre agujeros no conecta con nada.</li>
  <li><b>Protección</b>: los sensores y actuadores se queman si se alimentan por encima de su máximo absoluto (p. ej. DHT 6 V, TMP36 7 V) o con la polaridad invertida. En la placa, un pin con más de 5,5 V (UNO) o 3,6 V (ESP32-S3), o que maneje más de 40 mA durante un rato, queda dañado y deja de leer y escribir. Un LED sin resistencia se funde antes que el pin. Pulsa «Reiniciar» (barra de la protoboard) y todo vuelve a estar sano.</li>
  <li><b>Girar con R</b>: selecciona una pieza y pulsa R. Resistencias, LED y condensadores giran 90° alrededor de su primera patilla y se clavan donde caigan. Cualquier otra pieza (integrados, sensores, pulsadores…) gira 90° como dibujo sin conectar; a 180° vuelve a clavarse en la placa con las patillas invertidas (la 1 queda en el otro extremo); a 270° vuelve a no conectar; a 360° queda como al principio. Nada te impide equivocarte: una pieza puede quedar en cortocircuito en un carril de alimentación.</li>
  <li><b>Agujeros en verde</b>: un agujero verde tiene una patilla o un extremo de cable clavado. Si una pieza no tiene sus agujeros en verde, está suelta y no conecta.</li>
  <li><b>Segunda protoboard</b>: botón «Protoboard 2 (debajo)» en «Alimentación y placas». Sus carriles no tienen alimentación: llévala con cables desde la primera.</li>
  <li><b>Límites</b>: los pulsos de menos de un paso de simulación (50 µs por defecto) no se ven: el HC-SR04 los ensancha un paso, y el servo mide la anchura con esa resolución. El motor no simula el pico inductivo al cortar la corriente.</li></ul>
  <h3>Enunciados de las prácticas</h3>
  <ul><li>En el enunciado de cada práctica hay botones para <b>copiar el texto</b> al portapapeles y para sacar el <b>guión en PDF</b> (abre el cuadro de impresión: elige «Guardar como PDF»). Hay también un botón para todos los guiones juntos.</li></ul>

  <h2 id="g5">5 · Instrumentos y fuente</h2>
  <ul><li><b>Fuente MB102</b> (arriba de la placa, siempre visible): interruptor ON/OFF, y un jumper por cada carril. Pulsa el jumper para cambiarlo: 5 V → 3,3 V → sin jumper (0 V). El visor rojo muestra la tensión que llega al carril. Un integrado 74HC alimentado a 3,3 V responde distinto a uno a 5 V: pruébalo.</li><li><b>Multímetro</b>: botones V, A y Ω en la carcasa (o doble clic). En <b>V</b> mide tensión DC; en <b>A</b> se pone <b>en serie</b> (en paralelo es un cortocircuito y el simulador avisa); en <b>Ω</b> mide la resistencia entre las puntas con el circuito <b>sin alimentar</b> (solo cuentan resistencias y cables; «OL» = circuito abierto). «Anotar medida» la guarda para el informe.</li><li><b>Sonda lógica</b> (lápiz): arrastra su punta a cualquier agujero, carril o patilla. Rojo = nivel alto (≥ 3,3 V), verde = nivel bajo (≤ 1,6 V); sin luz = flotante o intermedio.</li><li><b>Analizador lógico</b>: se coloca como una caja con 8 canales y masa. Arrastra desde el zócalo del canal hasta el agujero que quieras medir; solo se dibujan los hilos que conectes. Para soltar un canal, arrastra su pinza lejos de cualquier agujero.</li><li><b>Cables con codos</b>: pica en un agujero, luego pica en zonas libres de la placa para ir marcando los codos (se colocan entre agujeros, nunca encima) y termina picando en el agujero final. Esc cancela. En un cable ya hecho, selecciónalo y arrastra los rombos naranja para añadir o mover codos.</li><li><b>Serigrafía de los integrados</b>: cada chip muestra la numeración de todas sus patas, con VCC en rojo y GND en marrón. Pasa el ratón sobre una pata para ver su nombre y su función (entrada, salida, alimentación) y sobre el chip para ver qué hace.</li><li><b>Sobrecargas (llama)</b>: si un componente supera sus límites aparece una llama sobre él y el aviso explica la causa. Límites: resistencia 1/4 W (250 mW) · LED y segmentos de display 30 mA · salidas de integrados 25 mA · alimentación de integrados fuera de rango · electrolítico con polaridad invertida. Al quemarse, la resistencia queda abierta y el LED o el integrado dejan de funcionar hasta que pulses «Reiniciar».</li><li><b>Mover y borrar placas</b>: arrastra el Arduino o el ESP32 por su cuerpo para colocarlos donde quieras (los cables siguen a sus pines); con la placa seleccionada, Supr la elimina.</li><li><b>Enunciado y modo libre</b>: al abrir una práctica se muestra su enunciado (botón «Enunciado» en la barra de la práctica para volver a verlo). «Modo libre» en el menú Prácticas abre un espacio general, sin enunciado, para montar lo que quieras.</li><li><b>Girar</b>: con una resistencia, LED o condensador seleccionado, pulsa <b>R</b> para girarlo 90° alrededor de su primera patilla.</li><li><b>Multímetro y analizador</b>: arrastra su cuerpo a cualquier sitio de la pantalla; las puntas y pinzas se llevan a los agujeros arrastrando sus extremos.</li><li><b>Piezas apiladas</b>: si varias piezas se solapan, <b>Alt + clic</b> selecciona la siguiente de las que hay bajo el cursor; así puedes elegir y mover cada una.</li><li><b>Guardado</b>: el trabajo se autoguarda en este navegador tras cada cambio y se recupera al abrir. Para no depender del navegador, activa <b>Archivo → Autoguardado en un archivo…</b> (Chrome/Edge): se reescribe el .json tras cada cambio. La barra inferior indica si hay cambios sin guardar en archivo. Doble clic en el cable para elegir color entre 12.</li></ul>
  <p><b>Exportar el analizador lógico</b>: el botón «VCD» bajo el cronograma descarga lo capturado en formato VCD, que abren PulseView o GTKWave (los mismos programas que se usan con un analizador lógico USB real).</p>
  <p><b>Compartir por enlace</b>: «Archivo → Compartir por enlace…» crea un enlace que lleva dentro todo el proyecto comprimido (esquema, protoboard, código, tabla y FPGA; no el informe ni las fotos). No se sube a ningún servidor: quien lo abre recibe el montaje tal cual, listo para simular. Útil para mandar un circuito con un fallo al profesor o un ejemplo a la clase. Un montaje con placa y varios módulos ocupa unos 2000 caracteres.</p>
  <p><b>Lista de materiales</b>: en «Archivo → Lista de materiales de la protoboard» sale lo que hay que sacar del almacén para montarlo de verdad (resistencias agrupadas por valor, LED por color, integrados, módulos y cables por color), lista para copiar en Word o descargar en CSV. También aparece en el informe.</p>
  <p><b>Ver qué está unido</b>: pasa el ratón por un agujero, un pin de la placa o un cable y se resaltan todos los agujeros, pines y cables del mismo nodo (los cables, con un halo amarillo), con su tensión. Sirve para encontrar a simple vista un cable que va a la fila equivocada.</p>
  <p>Más detalles de cada pieza: pasa el ratón por encima y aparece su ayuda.</p>

  <h2 id="g6">6 · Programar Arduino / ESP32</h2>
  <ul><li><b>Fallos graves:</b> si una pieza o un pin de la placa se daña (sobretensión, polaridad invertida, cortocircuito) aparece un panel con el motivo, la simulación se detiene y «Reiniciar» repone las piezas.</li><li><b>Código, monitor y sensores a la vez:</b> con una placa en la protoboard el panel de código y el monitor serie están siempre visibles; «⌨ Código» (arriba) o «✕ Ocultar» los ocultan, y pulsar la placa los muestra. Los controles de cada sensor (temperatura, distancia, posición…) están en la barra superior.</li><li><b>Ejemplos con circuito:</b> al elegir un ejemplo se carga también el montaje en la protoboard, listo para «Compilar y simular» (si ya tenías piezas, te pregunta antes de sustituirlas). En el ESP32 el relé del riego pone su entrada a 5 V al arrancar y salta el aviso de tensión.</li><li>En la pestaña Protoboard coloca una placa (Arduino UNO o ESP32-S3 DevKitC-1) y <b>haz clic en ella</b>: el panel derecho se convierte en el editor del programa, con el monitor serie y la pantalla LCD. «Compilar y simular» lo ejecuta contra lo que hayas cableado en la protoboard.</li><li>El editor colorea el código como el IDE de Arduino, numera las líneas, sangra solo, y sugiere funciones, constantes, métodos de <code>Serial</code> y <code>lcd</code> y plantillas (<code>for</code>, <code>if</code>, <code>switch</code>…) mientras escribes. Ctrl+Espacio fuerza la lista, Tab o Enter aceptan, Ctrl+/ comenta líneas. El selector «Ejemplos» carga programas de partida (Blink, pulsador, semáforo, PWM, voltímetro, LCD, reloj, marcador…) adaptados a la placa elegida.</li><li>Soportado: variables, funciones, <code>if / for / while</code>, <code>millis()</code>, <code>delay()</code>, <code>pinMode / digitalWrite / digitalRead</code>, <code>analogRead / analogWrite</code>, <code>Serial</code>, <code>sprintf</code> y <code>LiquidCrystal</code> (pantalla virtual, no usa pines).</li><li>La división de enteros trunca como en C. No hay desbordamiento de 16 bits en el UNO ni I²C real.</li><li>El ESP32 funciona a 3,3 V: lo que conectes a más de 3,7 V en un pin es una avería, y se avisa.</li><li><code>INPUT_PULLUP</code> activa la resistencia interna: con el pulsador sin pulsar el pin lee 1.</li></ul>

  <h2 id="g7">7 · PLD, FPGA y ASIC</h2>
  <ul><li>Dibuja la función con puertas. A cada interruptor, pulsador o LED asígnale un <b>pin de la placa</b> en Propiedades (SW1, SW2, LED0–LED7, D0–D7).</li><li>La placa virtual muestra los LED y deja pulsar los interruptores. Se generan el Verilog y el fichero de pines <code>.pcf</code> equivalentes a lo que harías en Icestudio.</li><li>Pines verificados con el <code>pinout.json</code> oficial de Icestudio para la Alhambra II: SW1 = 34, SW2 = 33, LED0–LED7 = 45, 44, 43, 42, 41, 39, 38, 37, D0–D7 = 2, 1, 4, 3, 8, 7, 10, 9, reloj 12 MHz = 49. Los pulsadores son de lógica positiva (1 al pulsar).</li></ul>

  <h3>PLD, FPGA y ASIC: de más a menos flexible</h3>
  <ul><li>La barra superior de la pestaña recorre la familia: PROM, PLA, PAL-H, PAL-L, GAL, FPGA y ASIC. Los cinco primeros abren la matriz de fusibles. Cada cruz es un fusible conectado: haz clic para programarla. Cambia las entradas A–D con un clic.</li><li><b>ASIC</b>: el mismo ejercicio como circuito fijo de puertas, sin fusibles, con sus recursos y una calculadora de coste frente al volumen (las cifras son orientativas y editables).</li><li><b>PROM</b>: AND fijo, OR programable (una tabla de verdad). <b>PLA</b>: AND y OR programables, los términos se comparten. <b>PAL</b>: AND programable, OR fijo (4 términos por salida), activo a 1 o a 0. <b>GAL</b>: PAL con macrocelda: polaridad, salida combinacional o registrada y realimentación.</li><li>Elige un ejercicio y mira la tabla «¿En qué dispositivos cabe?». «Rellenar» programa el chip por ti; «Comprobar» verifica tu mapa en todas las combinaciones.</li><li>Los PROM, PLA y PAL son de un solo uso: «Programar chip» quema los fusibles y no hay vuelta atrás (hay que pedir otro chip). El GAL se borra y se reprograma.</li></ul>

  <h2 id="g8">8 · Informe de práctica</h2>
  <ul><li>El informe recoge lo que has hecho en cada módulo: tablas, mapas, capturas del esquema, de la protoboard y del analizador, medidas anotadas, código del Arduino, Verilog.</li><li>Las capturas se toman al <b>salir</b> de cada módulo, o con el botón «Captura». «Actualizar datos» vuelve a leerlo todo.</li><li>Las celdas con fondo marcado son para <b>lo medido en el taller</b> y las observaciones; las zonas «Foto» son para subir tus fotos del montaje real.</li><li>«Imprimir / guardar PDF» abre la impresión con portada sin numerar y «Página X de Y» (requiere Chrome o Edge reciente). «Descargar HTML» guarda el informe suelto.</li><li>«Guardar proyecto» crea un .json con todo tu trabajo: es lo que entregas o recuperas otro día. El navegador también guarda una copia automática.</li></ul>

  <h3>Comprobar la práctica</h3>
  <ul><li>Con una práctica abierta, el botón <b>«✔ Comprobar»</b> de la barra de la práctica revisa tu trabajo contra el enunciado y te dice qué está mal para que lo corrijas. No pone nota.</li>
  <li><b>Tabla de verdad</b> (3.1, 3.2, 3.3, 4.1 y 8.1): compara cada casilla con lo que pide el enunciado, fila a fila; las filas indiferentes (X) no se comparan. Usa los nombres de variables y salidas del enunciado y su orden (la primera, la más significativa).</li>
  <li><b>Esquema lógico</b> (3.1, 3.2, 3.3 y 4.1): prueba el circuito con todas las combinaciones de las entradas fijas y mira los LED de salida. Ponles a entradas y LED los nombres del enunciado; si no, los toma de arriba abajo.</li>
  <li><b>Contadores</b> (5.1 y 5.2): da pulsos de reloj al esquema y comprueba la secuencia en los LED llamados Q2…Q0 (o Q3…Q0).</li>
  <li><b>Protoboard y placa</b> (todas): entradas al aire, integrados sin alimentación, LED sin resistencia, daños durante la simulación y, si hay Arduino / ESP32, errores del programa y pines dañados.</li></ul>
  <h2 id="g9">9 · Errores que puedes cometer (y el simulador reproducirá)</h2>
  <p>Está pensado para que te equivoques y entiendas por qué. Esto es lo que verás:</p>
  <table class="gt"><tr><th>Error</th><th>Qué pasa</th></tr>
  <tr><td>Integrado sin VCC o sin GND</td><td>No funciona; aviso en el panel.</td></tr>
  <tr><td>Entrada de un 74LS al aire</td><td>Flota a ≈ 1,4 V y se interpreta como 1 (TTL). En un 74HC la entrada queda sin definir: el simulador te avisa de que está al aire y no hay que fiarse de la lectura.</td></tr>
  <tr><td>Pull-down de valor alto en TTL</td><td>Por encima de ≈ 2 kΩ la entrada no baja de 0,8 V y no lee 0.</td></tr>
  <tr><td>Tensión de alimentación errónea</td><td>Por encima de ≈ 8 V en un 74LS (8,5 V en un 74HC) el integrado se daña; en polaridad inversa, también.</td></tr>
  <tr><td>LED sin resistencia</td><td>Por encima de 45 mA se quema el LED.</td></tr>
  <tr><td>Condensador electrolítico invertido</td><td>Aviso de avería por polaridad.</td></tr>
  <tr><td>Cortocircuito en la fuente</td><td>Aviso de cortocircuito de alimentación.</td></tr>
  <tr><td>Amperímetro en paralelo</td><td>Equivale a casi un cortocircuito (0,2 Ω): corriente enorme.</td></tr>
  <tr><td>Integrado mal alineado, patas en la misma fila</td><td>Cortocircuita las patas: el simulador lo calcula tal cual.</td></tr>
  <tr><td>Dos salidas conectadas entre sí</td><td>Contienda: tensión intermedia y corriente alta.</td></tr>
  <tr><td>ESP32 con 5 V en un pin</td><td>Avería del pin (> 3,7 V).</td></tr>
  <tr><td>Patillaje equivocado</td><td>Nada te lo impide: es el error más común. Contrasta con la hoja de datos.</td></tr></table>
  <p class="mut">Los avisos no impiden seguir simulando: son el equivalente a que «huela a quemado». Los puedes ignorar y ver las consecuencias.</p>

  <h2 id="g10">10 · Límites del simulador</h2>
  <ul><li>Simulación de paso fijo (10 µs–1 ms). No modela retardos de propagación reales (≈ 10 ns): sí un retardo de un paso, que basta para ver glitches.</li><li>Los modelos de integrados son funcionales: respetan patillaje, tabla y niveles, no todos los límites de la hoja (tiempos de setup/hold, corrientes de fuga…).</li><li>La LCD paralela de <code>LiquidCrystal</code> es virtual y no pasa por los pines (no puedes equivocarte en su cableado); la LCD I²C, la OLED y el resto de módulos I²C y SPI sí se cablean en la protoboard.</li><li>Serial, I²C y SPI se simulan a nivel de librería: el analizador lógico no ve los bits de esas comunicaciones, así que no hay decodificador UART ni I²C.</li><li>El programa de la placa es un subconjunto de C++ traducido en el navegador, no un compilador real: admite struct y clases sencillas, pero no herencia, sobrecarga, plantillas ni aritmética de punteros, ni delay() dentro de los métodos de una clase.</li><li>WiFi, MQTT y servidor web son virtuales y solo llegan al panel del simulador (no salen a internet). No hay Bluetooth.</li><li>El informe sin numeración de página en el índice.</li><li>Un resultado del simulador no sustituye a la medida en el taller: es para prepararla y compararla con ella.</li></ul>

  <h2 id="g11">11 · Atajos de teclado</h2>
  <p><b>1–8</b> módulo · <b>PgUp / PgDn</b> anterior / siguiente · <b>Inicio</b> primera página · <b>O</b> índice · <b>G</b> siglas · <b>?</b> ayuda · <b>F</b> pantalla completa · <b>Esc</b> cierra paneles o cancela la herramienta · <b>Supr</b> borra la selección · <b>Ctrl+Z</b> deshace y <b>Ctrl+Y</b> (o Ctrl+Mayús+Z) rehace en el esquema y en la protoboard.</p>

  <h2 id="g13">12 · Pod del dron y enlace con SANT·SIM</h2>
  <p>Con la placa <b>ESP32-S3</b> está el grupo 9 «Proyecto dron eXploraVTOL» del desplegable «Ejemplos»: cada sensor del pod eXploraVTOL por separado (BME280, SCD41, PMS5003, GPS, Pitot, microSD, MAVLink) y el <b>POD COMPLETO</b>, que monta el circuito y el programa. Pulsa «Compilar y simular» y mira el monitor serie.</p>
  <ul><li><b>Entorno de vuelo + sonda Pitot</b>: una pieza de ayuda (no es electrónica) que fija las condiciones que miden todos los sensores a la vez: velocidad, altitud, presión, temperatura, humedad, CO₂, partículas, satélites y rumbo. Si pones el origen de un sensor en «Manual», ese sensor usa sus propios controles.</li>
  <li><b>⤢ Sensores</b> (barra superior): amplía la barra de controles de los sensores para ver y mover todos a la vez sin tapar el monitor serie. Se cierra con Esc.</li>
  <li><b>Fuente del entorno</b> (propiedad de esa pieza): «Vuelo de ejemplo» (92 s: despegue vertical, crucero con una columna de humo y aterrizaje), «Prospección con viento» (ver más abajo) o <b>«SANT·SIM (en vivo)»</b>, que toma los datos del simulador de vuelo abierto en otra pestaña: posición GPS, velocidad aerodinámica, altitud, presión, temperatura, humedad, CO₂ y partículas del punto exacto donde está el dron.</li></ul>
  <p><b>Cómo conectarlos.</b> En SANT·SIM, pestaña «Electrónica adicional» del hangar: activa «Enviar datos» y pulsa «Abrir el simulador digital» (o abre este simulador con <b>?dron=1</b> al final de la dirección, que ya monta el pod con la fuente en vivo). Las dos pestañas tienen que abrirse desde la web (https) en el mismo navegador; desde archivos locales no se comunican. Mantén la velocidad de simulación en 1×. Si el simulador de vuelo se pausa o se cierra, el pod conserva los últimos valores y la pieza lo indica.</p>
  <p><b>Panel «▤ Datos»</b> (botón junto a «Sensores»; aparece cuando hay un entorno de vuelo en la placa):</p>
  <ul><li>Indicadores en vivo (PM2,5, CO₂, temperatura, humedad, altura, velocidad, satélites) y cinco gráficas: altura y velocidad, partículas, CO₂, temperatura y humedad, y la traza del GPS coloreada por PM2,5.</li>
  <li>Registra una muestra por segundo de simulación. «Grabando / En pausa» detiene o reanuda el registro, «Borrar» lo vacía y al reiniciar la simulación empieza uno nuevo. Con <b>SANT·SIM (en vivo)</b> graba una muestra por segundo de vuelo al llegar cada paquete, así que <b>sigue grabando aunque esta pestaña quede en segundo plano</b> mientras vuelas en la otra, y no se vacía al reiniciar la placa (solo con «Borrar»); los vuelos nuevos se añaden detrás y el mapa los separa.</li>
  <li><b>⬇ CSV</b>: todas las muestras (separador «;» y coma decimal, para abrirlo directamente en Excel). <b>⬇ Informe PDF</b>: resumen, gráficas, tabla, valores MAVLink, archivos de la SD y monitor serie. <b>⬇ SD</b>: descarga los archivos que el programa ha escrito en la tarjeta microSD.</li></ul>
  <p><b>🗺 Mapa y viento</b> (en el mismo panel): interpreta los datos registrados y abre una página que se puede descargar como HTML:</p>
  <ul><li><b>Viento.</b> En cada giro, la velocidad respecto al suelo (sacada de las posiciones GPS) cambia de dirección mientras la velocidad respecto al aire (Pitot, corregida con la densidad del BME280) se mantiene: los vectores dibujan una circunferencia de radio TAS cuyo centro es el viento. El simulador detecta los giros de más de 150° y ajusta |Vsuelo − W| = TAS. Se usa la velocidad y el rumbo sobre el suelo del GPS y se descartan los giros que darían un viento más rápido que el propio dron. Haz al menos media vuelta a velocidad constante, mejor una vuelta completa (que además da un factor de corrección del Pitot). El indicador «Viento est.» del panel se actualiza solo.</li>
  <li><b>Varios vuelos.</b> Si el registro junta vuelos distintos (reinicio en SANT·SIM, otro escenario o un salto de posición), el desplegable <b>«Vuelo»</b> los separa; por defecto muestra el último. Con la página abierta dentro del simulador, el mapa se actualiza solo cada 3 s.</li>
  <li><b>Cuadrícula de interés.</b> Se ajusta en todo momento a la traza GPS (rectángulo que envuelve las posiciones en vuelo) con celdas de 10 a 100 m.</li>
  <li><b>Mapa 2D por alturas.</b> Desplegable <b>«Objeto de estudio»</b> (PM2,5, PM10, PM1, CO₂, temperatura o humedad) y <b>«Capa de altura»</b> (todas o una franja sobre el suelo); cada celda muestra la media o el máximo, la altura a la que se midió su máximo y, al pasar el ratón, sus datos. Debajo: perfil vertical, corte a lo largo del viento, celdas más cargadas y el hodógrafo con la circunferencia del viento.</li>
  <li><b>Origen del penacho.</b> Para partículas y CO₂ prueba una malla de posibles focos a barlovento con un penacho gaussiano y marca el que mejor encaja (✕), la zona de focos casi igual de buenos y el cono del penacho. Es una estimación: supone viento uniforme y un solo foco; lo menos preciso es la distancia a lo largo del viento.</li>
  <li><b>Frente de fuego.</b> En el escenario «Incendio forestal» de SANT·SIM el humo sale de una línea de llamas, no de un punto. El mapa usa entonces un <b>foco lineal</b>: un segmento (de 100 m a 1 km) más o menos perpendicular al viento, dibujado como una línea terracota con su cono. Se puede forzar con el desplegable «Tipo de foco» (Automático, Puntual o Lineal).</li>
  <li><b>Para probarlo sin SANT·SIM</b>: en la pieza «Entorno de vuelo», pon la fuente en <b>«Prospección con viento»</b>, elige el viento con sus dos controles y pulsa «▶ Vuelo». Dura ≈4,5 min de simulación: despegue, vuelta de calibración, seis pasadas a 45 y 90 m sobre el penacho de un foco a barlovento y aterrizaje. Con SANT·SIM, haz un giro completo al llegar a la zona y vuela pasadas que crucen el humo a varias alturas.</li></ul>
  <p class="mut">Los valores de contaminación de SANT·SIM son representativos, no mediciones reales: sirven para practicar la toma de datos, no para sacar conclusiones ambientales.</p>

  <h2 id="g12">13 · Hojas de datos</h2>
  <p>Los enlaces abren la búsqueda en alldatasheet.es de la versión <b>HC</b> del integrado (fabricante NXP; STMicroelectronics para el NE555). Necesitas conexión a internet.</p>
  <table class="gt"><tr><th>Integrado</th><th>Función</th><th>Hoja de datos</th></tr>${icrows}</table>
  <p class="mut">Los patillajes se revisaron contra las hojas de datos 74LS; la serie 74HC comparte patillaje.</p>
  <h2 id="g14">14 · Historial de versiones</h2>
  <p>Lo que se ha ido añadiendo en cada sesión de trabajo, lo más reciente primero. Estás usando la <b>versión ${esc(Versiones.ACTUAL)}</b>.</p>
  ${Versiones.LISTA.map(r => `<h3>Versión ${esc(r.v)} · ${esc(r.titulo)} <span class="mut">(${esc(r.fecha)})</span></h3><ul>${r.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}
  </article></div>`;
  g.onclick = (e) => { const a = e.target.closest('[data-sc]'); if (a) { e.preventDefault(); const t = g.querySelector('#' + a.dataset.sc); t && t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
}

/* ---------- eventos de los editores ---------- */
App.onSchem = function (k, a) {
  if (k === 'toast') { App.toast(a.msg); return; }
  if (k === 'capture') App.caps.schem = a;
  if (k === 'tt') { const t = a; const m = `Tabla del circuito (${t.inputs.join(', ')} → ${t.outputs.join(', ')}). `; App.lastCompare = m + (t.rows.map(r => r.out.join('')).join(' ')); App.toast('Tabla de verdad extraída del esquema (se compara desde «Tablas y Karnaugh»).'); }
  if (k === 'alert') App.toast(a.msg);
  App.touch();
};
App.onBoard = function (k, a) {
  if (k === 'toast') { App.toast(a.msg); return; }
  if (k === 'capture') { App.caps.board = a; App.toast('Captura guardada para el informe.'); }
  if (k === 'mcu-build') attachMcu(a);
  if (k === 'mcu-btn') mcuButton(a.k, a.down);
  if (k === 'mcu' || k === 'mcusel') refreshMcu(true);
  if (k === 'log') App.toast(`Medida ${a.n} anotada: ${a.text}`);
  if (k === 'alert') { const al = App.boardEd.sim.alerts.concat((App.boardEd.extraAlerts || []).map(m => ({ msg: m }))); if (al.length) App.toast(al[al.length - 1].msg); }
  App.touch();
};

/* ---------- Arduino / ESP32: panel de programa en la protoboard ---------- */
/* Ejemplos agrupados por tema, con numeración «grupo.n» y un fondo suave por grupo. Un ejemplo nuevo que no esté en ningún grupo sale al final, en «Otros». */
const EX_GROUPS = [
  { t: 'Primeros pasos', c: '#EEF4FB', ids: ['blink', 'pulsador', 'semaforo', 'fade', 'serie', 'antirrebote', 'rgb'] },
  { t: 'Sensores y entradas', c: '#EEF7EE', ids: ['voltimetro', 'tmp36', 'ldr', 'ntc', 'hcsr04', 'dht', 'ds18b20', 'pir', 'joystick', 'riego', 'teclado', 'encoder'] },
  { t: 'Actuadores y sonido', c: '#FBF1E8', ids: ['servo', 'servo_barrido', 'melodia'] },
  { t: 'Monitor serie y texto', c: '#F4F0FA', ids: ['serie_led', 'serie_num', 'cesar'] },
  { t: 'Pantallas y displays', c: '#FBF7E3', ids: ['lcd', 'oled', 'lcdi2c', 'seg7', 'hc595', 'seg4', 'neopixel'] },
  { t: 'Buses I²C y SPI', c: '#EAF6F6', ids: ['i2cscan', 'bmp280', 'mpu6050', 'rtc', 'mcp3008', 'rfid', 'rfid_dump'] },
  { t: 'Interrupciones, temporizadores y memoria', c: '#FAEFF2', ids: ['irq', 'temporizador', 'ledc', 'eeprom', 'prefs'] },
  { t: 'WiFi (ESP32)', c: '#EDF0FA', ids: ['mqtt', 'webserver'] },
  { t: 'Proyecto dron eXploraVTOL (ESP32-S3)', c: '#F1F1EC', ids: ['dron_bme280', 'dron_scd41', 'dron_pms5003', 'dron_gps', 'dron_pitot_i2c', 'dron_pitot_analog', 'dron_sd', 'dron_mavlink', 'dron_pod'] },
];
function exampleOptions() {
  const L = Mcu.EXAMPLE_LIST, used = new Set(), name = (e) => e.title.replace(/^\d+ · /, '').replace(/^Dron · /, '');
  const groups = EX_GROUPS.map(g => ({ t: g.t, c: g.c, list: g.ids.map(id => L.find(e => e.id === id)).filter(Boolean) }));
  groups.forEach(g => g.list.forEach(e => used.add(e.id)));
  const rest = L.filter(e => !used.has(e.id)); if (rest.length) groups.push({ t: 'Otros', c: '#F5F5F5', list: rest });
  return groups.map((g, i) => `<optgroup label="${i + 1} · ${esc(g.t)}" style="background:${g.c}">${g.list.map((e, j) => `<option value="${e.id}" style="background:${g.c}">${i + 1}.${j + 1} · ${esc(name(e))}</option>`).join('')}</optgroup>`).join('');
}
function buildMcuPage() {
  const m = $('#bmcu'); m.className = 'mcp';
  m.innerHTML = `<div class="row"><label>Placa<select id="mcb"><option value="UNO">Arduino UNO</option><option value="NANO">Arduino Nano</option><option value="ESP32">ESP32-S3 DevKitC-1</option></select></label><label>Ejemplos<select id="mcx"><option value="">— cargar ejemplo —</option>${exampleOptions()}</select></label><span class="mcsz"><button class="b sm" id="mchide" title="Ocultar el panel de código (se vuelve a mostrar con «⌨ Código» o al pulsar la placa)">✕ Ocultar</button><button class="b sm" id="mcmax" title="Ampliar el editor a casi toda la pantalla (Esc para volver)">⤢ Ampliar</button><button class="b sm" id="mcdn" title="Editor más bajo">▲</button><button class="b sm" id="mcup" title="Editor más alto">▼</button></span></div>
    <div class="mctabs" id="mctabs"></div><div id="mced"></div><div id="mcblk" hidden><div id="mcbk"></div><details class="bk-code"><summary>Código C++ generado por los bloques</summary><pre id="mcbkc"></pre></details></div><div class="ce-rz" id="mcrz" title="Arrastra para cambiar el alto del editor">⋯</div>
    <div class="row mcbtn"><button class="b prim" id="mcr" title="Compila el programa y lo ejecuta en la placa de la protoboard">▶ Compilar y simular</button><button class="b" id="mcs">❚❚ Detener</button><button class="b" id="mcdb" title="Ejecuta el programa con el depurador: se para en los puntos de ruptura (clic en el número de línea) y deja avanzar línea a línea viendo las variables">🐞 Depurar</button><span id="mcst" class="mut"></span></div>
    <div id="mcdbg" class="mcdbg" hidden><div class="row"><button class="b sm prim" data-g="go" title="Sigue hasta el próximo punto de ruptura (F8)">▶ Continuar</button><button class="b sm" data-g="pause" title="Para el programa en la línea que vaya a ejecutar">❚❚ Pausar</button><button class="b sm" data-g="in" title="Ejecuta una línea; si llama a una función tuya, entra en ella (F11)">⤵ Paso a paso</button><button class="b sm" data-g="over" title="Ejecuta la línea entera, también las funciones a las que llama (F10)">↷ Paso por encima</button><button class="b sm" data-g="out" title="Termina la función actual y para al volver (Mayús+F11)">⤴ Salir de la función</button><button class="b sm" data-g="stop" title="Detiene la simulación y sale del depurador">■ Terminar</button></div><div id="mcdv"></div></div>
    <div id="mcside"><div class="ch">Monitor serie</div><pre id="mcsr" class="serial"></pre><div class="row mcin"><input id="mcsi" type="text" placeholder="Escribe y pulsa Enter" autocomplete="off" spellcheck="false" title="Texto que recibe Serial.read(), Serial.parseInt()…"><select id="mcsl" title="Carácter que se añade al final de lo que envías (como en el monitor serie del IDE de Arduino)"><option value="">Sin ajuste de línea</option><option value="\n">Nueva línea</option><option value="\r">Retorno de carro</option><option value="\r\n">Ambos NL y CR</option></select><button class="b sm" id="mcss">Enviar</button></div><div class="row"><button class="b sm" id="mcsc">Borrar</button><button class="b sm" id="mcse" title="Deja la EEPROM (y las Preferences del ESP32) como recién fabricada: todo a 255">Borrar EEPROM</button></div>
    <div class="ch">Pantalla LCD 16×2 <span class="mut">(virtual, no usa pines)</span></div><div id="mclcd" class="lcd"></div><div class="mut" id="mcpins"></div>
    <div id="mcnet" hidden><div class="ch">WiFi y MQTT <span class="mut">(virtuales, del aula)</span></div>
      <div class="row mcnr"><label>Router<input id="mnss" type="text" spellcheck="false" title="Nombre de la red WiFi (SSID) del router del aula"></label><label>Contraseña<input id="mnpw" type="text" spellcheck="false" title="Contraseña del router (vacía = red abierta)"></label><label>Cobertura<select id="mnrs" title="Señal que recibe la placa (RSSI)"><option value="-58">Buena (−58 dBm)</option><option value="-74">Regular (−74 dBm)</option><option value="-88">Mala (−88 dBm)</option><option value="-120">Router apagado</option></select></label></div>
      <div class="mut sm" id="mnst"></div><pre id="mnlog" class="serial mqlog"></pre>
      <div class="row mcin"><input id="mntp" type="text" placeholder="tema, p. ej. emi/mesa1/led" spellcheck="false" title="Tema (topic) al que publicas"><input id="mnms" type="text" placeholder="mensaje" spellcheck="false"><label class="mut sm" title="El bróker lo guarda y lo entrega a quien se suscriba después"><input type="checkbox" id="mnrt"> retenido</label><button class="b sm" id="mnsd">Publicar</button></div>
      <div class="mut sm">Bróker: <code>broker.emi.local</code>, puerto 1883. Desde aquí publicas como si fuera otro dispositivo o una app del móvil.</div>
      <div class="ch">Navegador <span class="mut">(llega solo a la placa)</span></div><div class="row mcin"><input id="mnurl" type="text" value="http://192.168.1.37/" spellcheck="false" title="Dirección de la placa: la IP que imprime WiFi.localIP() o nombre.local con MDNS"><button class="b sm" id="mngo">Ir</button></div>
      <iframe id="mnweb" class="mnweb" sandbox="allow-scripts allow-forms" title="Página que sirve la placa"></iframe><div class="mut sm" id="mnwst"></div></div></div>
    <p class="mut sm">C++ de Arduino (subconjunto) o bloques: variables, funciones, if/for/while, millis, delay, pinMode/digitalWrite/digitalRead, analogRead/Write, Serial (con entrada), attachInterrupt, EEPROM, char como número, arrays 2D, prototipos, varias pestañas, shiftOut/shiftIn, Keypad, NeoPixel, LCD I²C, RTClib, WiFi, MQTT y servidor web (ESP32), depurador por líneas, sprintf, LiquidCrystal. La división de enteros trunca como en C.</p>`;
  App.mced = new CodeEd.Editor($('#mced'), { onInput: () => { if (App.board.board.mcu) { mcSave(); App.touch(); } } }); App.mced.ta.id = 'mcc';
  App.blk = new Blocks.Editor($('#mcbk'), { onChange: (m) => { const b = App.board.board.mcu; if (!b) return; b.blocks = m; b.code = Blocks.gen(m, b.board); $('#mcc').value = b.code; $('#mcbkc').textContent = b.code; App.touch(); } });
  $('#mctabs').onclick = (e) => { const t = e.target.closest('[data-tab]'), a = e.target.closest('[data-ta]'), md = e.target.closest('[data-md]'); if (md) { mcSetMode(md.dataset.md); return; } if (a) { e.stopPropagation(); mcTabAct(a.dataset.ta); } else if (t) mcTo(t.dataset.tab); };
  { const ed = $('#mced'), rz = $('#mcrz'), setH = (h) => { ed.style.height = Math.round(Math.max(120, Math.min(window.innerHeight * 0.9, h))) + 'px'; };
    rz.onpointerdown = (e) => { const y0 = e.clientY, h0 = ed.offsetHeight; rz.setPointerCapture(e.pointerId); rz.onpointermove = (ev) => setH(h0 + ev.clientY - y0); rz.onpointerup = () => { rz.onpointermove = null; rz.onpointerup = null; }; e.preventDefault(); };
    $('#mcup').onclick = () => setH(ed.offsetHeight + 120); $('#mcdn').onclick = () => setH(ed.offsetHeight - 120);
    const mx = (on) => { m.classList.toggle('mcp-max', on); $('#mcmax').textContent = on ? '⤡ Reducir' : '⤢ Ampliar'; if (App.mced) App.mced.sync(); };
    $('#mchide').onclick = () => { m.classList.remove('mcp-max'); $('#mcmax').textContent = '⤢ Ampliar'; App.board.mcuHide = true; App.board.showProps(); };
    $('#mcmax').onclick = () => mx(!m.classList.contains('mcp-max'));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.classList.contains('mcp-max')) mx(false); }); }
  const save = mcSave;
  $('#mcb').onchange = (e) => { const b = App.board.board.mcu; if (!b) return; save(); b.board = e.target.value; if (b.mode === 'blocks' && b.blocks) b.code = Blocks.gen(b.blocks, b.board); App.boardEd.changed(); refreshMcu(true); };
  $('#mcx').onchange = (e) => { const id = e.target.value, b = App.board.board.mcu; if (!id || !b) return; mcTo(''); const ex = Mcu.EXAMPLE_LIST.find(x => x.id === id); if (ex && (ex.esp || ex.wifi) && b.board !== 'ESP32') { b.board = 'ESP32'; $('#mcb').value = 'ESP32'; App.boardEd.changed(); } if ((b.files && b.files.length && !confirm('El programa tiene más pestañas (' + b.files.map(f => f.n).join(', ') + ') y se borrarán al cargar el ejemplo. ¿Continuar?')) || $('#mcc').value.trim() && !(b.files && b.files.length) && $('#mcc').value.trim() !== MCU_TEMPLATE.trim() && !Mcu.EXAMPLE_LIST.some(x => Object.keys(EXP_BOTH).some(bd => Mcu.exampleCode(x.id, bd) === $('#mcc').value)) && !confirm('Se sustituirá el programa actual por el ejemplo. ¿Continuar?')) { e.target.value = ''; return; }
    const cir = Mcu.exampleCircuit(id, b.board), bd = App.board.board;
    if (cir && bd.items.length && !confirm('El ejemplo también monta su circuito: se sustituirá el montaje actual de la protoboard. ¿Continuar?')) { e.target.value = ''; return; }
    delete b.files; b.mode = 'text'; App.mcBp = new Map(); mcTabs(); mcModeView(); $('#mcc').value = Mcu.exampleCode(id, b.board); save();
    if (cir) { let wc = 0; const PAL = ['#4C6A8C', '#C9A227', '#4F8A57', '#D9822B', '#7B5EA7', '#2AA7A0', '#D96C9A', '#7A4E2D'];
      bd.items = cir.items.map(x => { const o = Object.assign({}, x, { id: 'b' + bd.nid++ }); if (o.type === 'WIRE' && !o.color) o.color = [o.a, o.b].includes('s:GND') ? '#1F2421' : [o.a, o.b].some(k => /^s:(5V|3V3)$/.test(k)) ? '#B8432F' : PAL[wc++ % PAL.length]; return o; }); App.boardEd.sel = null; App.boardEd.changed(); }
    e.target.value = ''; App.touch(); App.toast(cir ? 'Ejemplo y circuito cargados. Pulsa «Compilar y simular».' : 'Ejemplo cargado. Pulsa «Compilar y simular».'); };
  $('#mcr').onclick = () => { const b = App.board.board.mcu; if (!b) return; dbgEnd(); save(); App.boardEd.changed(); if (!App.boardEd.running) { App.boardEd.running = true; const t = $('#pg-board [data-a=run]'); t.textContent = '❚❚ Pausar'; } App.touch(); };
  $('#mcs').onclick = () => { App.boardEd.running = false; const b = $('#pg-board [data-a=run]'); b.textContent = '▶ Simular'; };
  $('#mcsc').onclick = () => { if (App.mcuCtl) App.mcuCtl.serial = ''; };
  /* depurador */
  const runBtn = (on) => { App.boardEd.running = on; const t = $('#pg-board [data-a=run]'); if (t) t.textContent = on ? '❚❚ Pausar' : '▶ Simular'; };
  const dbgEnd = () => { if (!App.mcuDbg) return; App.mcuDbg = null; App.mced.setLine(0); $('#mcdbg').hidden = true; };
  $('#mcdb').onclick = () => { const b = App.board.board.mcu; if (!b) return; if (b.mode === 'blocks') { App.toast('El depurador trabaja sobre el texto: pulsa «⌨ Texto» encima de los bloques para depurar el código generado.'); return; } save();
    App.mcuDbg = { bp: { has: (n) => { const m = mcLoc(n); return mcBpOf(m.f).has(m.l); } }, mode: mcBpN() ? null : 'in', onPause: (n) => { runBtn(false); const m = mcLoc(n); if (m.f !== App.mcTab) mcTo(m.f); App.mced.setLine(m.l, true); dbgView(); } };
    App.mced.setLine(0); $('#mcdbg').hidden = false; App.boardEd.changed(); runBtn(true); dbgView(); App.touch();
    App.toast(mcBpN() ? 'Depurando: el programa se parará al llegar a un punto de ruptura.' : 'Depurando: no hay puntos de ruptura, así que se para en la primera línea. Haz clic en un número de línea para poner uno.'); };
  const go = (g) => { const c = App.mcuCtl, d = c && c.dbg; if (!d) return;
    if (g === 'stop') { runBtn(false); dbgEnd(); return; }
    if (g === 'pause') { if (!d.paused) { d.mode = 'in'; runBtn(true); } return; }
    if (!d.paused) return; App.mced.setLine(0); c.dbgGo(g === 'go' ? null : g); runBtn(true); dbgView(); };
  $('#mcdbg').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) go(b.dataset.g); };
  window.addEventListener('keydown', (e) => { if (!App.mcuDbg || App.page !== 'board') return; const k = e.key === 'F8' ? 'go' : e.key === 'F10' ? 'over' : e.key === 'F11' ? (e.shiftKey ? 'out' : 'in') : null; if (k) { e.preventDefault(); go(k); } });
  { const inp = $('#mcsi'), hist = []; let hi = 0;
    const send = () => { const c = App.mcuCtl, t = inp.value; if (!c || c.err || !c.rxSend) { App.toast('Primero pulsa «Compilar y simular».'); return; }
      if (!App.boardEd.running) { App.toast('La simulación está detenida: pulsa «Compilar y simular».'); return; }
      const d = c.rxSend(t + $('#mcsl').value); if (t) { hist.push(t); hi = hist.length; } inp.value = '';
      if (d) App.toast('El búfer de entrada se llenó (' + c.rxCap + ' bytes): se perdieron ' + d + ' caracteres. Lee con Serial.read() más a menudo.'); };
    $('#mcss').onclick = send;
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } else if (e.key === 'ArrowUp' && hist.length) { hi = Math.max(0, hi - 1); inp.value = hist[hi]; e.preventDefault(); } else if (e.key === 'ArrowDown' && hist.length) { hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; e.preventDefault(); } };
    { const net = () => { const b = App.board.board.mcu; if (!b) return null; b.net = b.net || Object.assign({}, Mcu.NET_DEF); return b.net; };
      $('#mnss').oninput = (e) => { const n = net(); if (n) { n.ssid = e.target.value; App.touch(); } };
      $('#mnpw').oninput = (e) => { const n = net(); if (n) { n.pass = e.target.value; App.touch(); } };
      $('#mnrs').onchange = (e) => { const n = net(); if (n) { n.rssi = +e.target.value; App.touch(); } };
      const pub = () => { const c = App.mcuCtl; if (!c || !c.mqSend || c.err) { App.toast('Primero pulsa «Compilar y simular».'); return; } const r = c.mqSend($('#mntp').value, $('#mnms').value, $('#mnrt').checked); if (r) App.toast(r); else $('#mnms').value = ''; };
      $('#mnsd').onclick = pub; $('#mngo').onclick = () => webGo($('#mnurl').value.trim()); $('#mnurl').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); webGo(e.target.value.trim()); } };
      window.addEventListener('message', (e) => { const f = $('#mnweb'), d = e.data; if (!f || e.source !== f.contentWindow || !d || !d.dsweb) return; let u; try { u = new URL(d.href || '', App.webUrl || 'http://192.168.1.37/'); } catch (er) { return; }
        if (d.dsweb === 'fetch') { const c = App.mcuCtl; const rq = c && c.webReq ? c.webReq(u.href, String(d.m || 'get').toLowerCase()) : { done: true, err: 'Sin simulación' }; App.webF.push({ rq, id: d.id, ctl: c }); return; }
        if (d.dsweb === 'get' && d.q != null) u.search = d.q; webGo(u.href, d.dsweb, d.dsweb === 'post' ? d.q : null); }); App.webF = []; $('#mnms').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); pub(); } }; }
    $('#mcse').onclick = () => { const b = App.board.board.mcu; if (!b) return; delete b.eeprom; delete b.nvs; App.touch(); App.toast('EEPROM borrada. Pulsa «Compilar y simular» para reiniciar el programa.'); }; }
}
const EXP_BOTH = { UNO: 1, NANO: 1, ESP32: 1 };
/* ventana de variables del depurador */
function dbgView() {
  const box = $('#mcdv'), c = App.mcuCtl, d = c && c.dbg; if (!box) return; if (!d) { box.innerHTML = ''; return; }
  document.querySelectorAll('#mcdbg [data-g]').forEach(b => { const g = b.dataset.g; b.disabled = g === 'stop' ? false : g === 'pause' ? d.paused : !d.paused; });
  if (!d.paused) { box.innerHTML = `<div class="mut sm">${c.err ? esc(mcErr(c.err)) : 'En marcha… se parará en el próximo punto de ruptura (los números de línea en rojo). Clic en un número de línea para poner o quitar uno.'}</div>`; return; }
  const rows = (o) => { const r = []; for (const k in o) { const v = Mcu.dbgFmt(o[k]); if (v !== null) r.push(`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`); } return r.join(''); };
  let loc = {}, glo = {}; try { loc = d.vars ? d.vars() : {}; } catch (e) { } try { glo = d.globs ? d.globs() : {}; } catch (e) { }
  const lr = rows(loc), gr = rows(glo), fn = d.stack[d.stack.length - 1];
  box.innerHTML = `<div class="dbst">⏸ Parado en la <b>${esc(mcLocTxt(d.line))}</b>, antes de ejecutarla · llamadas: ${esc(d.stack.map(x => x + '()').join(' › ') || '—')} · millis() = ${Math.floor(c.t * 1000)}</div>
    <div class="dbv"><table><caption>Locales${fn ? ' de ' + esc(fn) + '()' : ''}</caption>${lr || '<tr><td class="mut" colspan="2">ninguna todavía</td></tr>'}</table><table><caption>Globales</caption>${gr || '<tr><td class="mut" colspan="2">ninguna</td></tr>'}</table></div>`;
}
function attachMcu(part) {
  const b = App.board.board.mcu; if (!b) return;
  let src = b.code || MCU_TEMPLATE; App.mcMap = null;
  if (b.mode !== 'blocks' && b.files && b.files.length && Mcu.combine) { const cb = Mcu.combine(src, b.files); src = cb.src; App.mcMap = cb.map; }
  const ctl = new Mcu.McuCtl(b.board, part, src, { onSerial: () => { }, store: b, dbg: App.mcuDbg || null }); part.ctl = ctl; App.mcuCtl = ctl;
  if (App.mcuDbg) { App.mced.setLine(0); setTimeout(dbgView, 0); }
  if (ctl.err) App.toast(mcErr(ctl.err));
}
/* botones de la placa: RESET (y RST del ESP32) reinicia el programa; mientras está pulsado, la placa queda parada con los pines como entradas.
   BOOT del ESP32 está unido al GPIO0: pulsado, digitalRead(0) da 0. */
function mcuButton(k, down) { const c = App.mcuCtl, part = App.boardEd.mcuPart; if (!App.board.board.mcu) return;
  if (k === 'boot') { if (c) c.bootHeld = down; return; }
  if (down) { if (c) { c.running = false; c.rstHeld = true; c.pm = {}; c.pwm = {}; c.out = {}; c.tn = {}; } App.toast('RESET pulsado: la placa está parada. Al soltarlo, el programa empieza de nuevo.'); return; }
  if (!part) return; const old = c ? c.serial : '', sim = App.boardEd.sim; attachMcu(part); const n = App.mcuCtl;
  if (n && n !== c) { n.t0 = sim ? sim.t : 0; n.serial = old + (old && !old.endsWith('\n') ? '\n' : '') + '── RESET ──\n'; }
  App.toast(App.boardEd.running ? 'Placa reiniciada: el programa empieza otra vez desde setup().' : 'Placa reiniciada. Pulsa «Simular» para que arranque.'); }
function refreshMcu(full) {
  const b = App.board.board.mcu; if (!b) return; if (full) { $('#mcb').value = b.board; if (b.code == null || b.code === '') b.code = MCU_TEMPLATE;
    if (App.mcTab && !(b.files || []).some(f => f.n === App.mcTab)) { App.mcBp.set(App.mcTab, App.mced.bp); App.mcTab = ''; App.mced.bp = App.mcBp.get('') || new Set(); App.mcBp.delete(''); }
    if (document.activeElement !== $('#mcc')) $('#mcc').value = mcText(); mcTabs(); mcModeView(); }
}
/* ---------- pestañas del programa (como en el IDE de Arduino) ---------- */
App.mcTab = ''; App.mcBp = new Map(); App.mcMap = null;
function mcFile(n) { const b = App.board.board.mcu; return b && (b.files || []).find(f => f.n === n); }
function mcText() { const b = App.board.board.mcu; if (!b) return ''; if (!App.mcTab) return b.code != null && b.code !== '' ? b.code : MCU_TEMPLATE; const f = mcFile(App.mcTab); return f ? f.c : ''; }
function mcSave() { const b = App.board.board.mcu; if (!b) return; const v = $('#mcc').value; if (!App.mcTab) b.code = v; else { const f = mcFile(App.mcTab); if (f) f.c = v; } }
function mcBpOf(n) { if (n === App.mcTab) return App.mced.bp; if (!App.mcBp.has(n)) App.mcBp.set(n, new Set()); return App.mcBp.get(n); }
function mcBpN() { let k = App.mced.bp.size; App.mcBp.forEach((s, n) => { if (n !== App.mcTab) k += s.size; }); return k; }
function mcLoc(n) { const m = App.mcMap && App.mcMap[n - 1]; return m ? m : { f: '', l: n }; }
function mcLocTxt(n) { const m = mcLoc(n); return 'línea ' + m.l + (m.f ? ' de ' + m.f : ''); }
function mcErr(e) { return App.mcMap ? String(e).replace(/\(línea (\d+)\)/, (a, n) => '(' + mcLocTxt(+n) + ')') : e; }
function mcTabs() { const box = $('#mctabs'), b = App.board.board.mcu; if (!box || !b) return; const fs = b.files || [];
  const tab = (n, lab) => `<button class="mct${n === App.mcTab ? ' on' : ''}" data-tab="${esc(n)}" title="${n ? 'Pestaña ' + esc(n) : 'Programa principal (setup y loop)'}">${esc(lab)}${n && n === App.mcTab ? `<span data-ta="ren" title="Cambiar el nombre de la pestaña">✎</span><span data-ta="del" title="Borrar la pestaña">✕</span>` : ''}</button>`;
  const bl = b.mode === 'blocks', mode = `<span class="mcmd"><button class="mct${bl ? '' : ' on'}" data-md="text" title="Escribir el programa en C++">⌨ Texto</button><button class="mct${bl ? ' on' : ''}" data-md="blocks" title="Programar con bloques: el C++ se genera solo">🧩 Bloques</button></span>`;
  box.innerHTML = (bl ? '' : tab('', 'programa.ino') + fs.map(f => tab(f.n, f.n)).join('') + `<button class="mct add" data-ta="add" title="Nueva pestaña: un .h se copia donde pongas #include &quot;nombre.h&quot;; un .ino o .cpp se añade al final del programa">＋</button>`) + mode; }
/* modo bloques / texto */
function mcModeView() { const b = App.board.board.mcu; if (!b || !App.blk) return; const bl = b.mode === 'blocks';
  $('#mcblk').hidden = !bl; $('#mced').style.display = bl ? 'none' : ''; $('#mcrz').style.display = bl ? 'none' : ''; if (!bl && App.mced) App.mced.sync(); $('#mcdb').disabled = bl;
  if (bl) { if (App.blk.m !== b.blocks || App.blk.board !== b.board) App.blk.set(b.blocks, b.board); $('#mcbkc').textContent = b.code; } }
function mcSetMode(md) { const b = App.board.board.mcu; if (!b) return; mcSave();
  if (md === 'blocks' && b.mode !== 'blocks') {
    const cur = (b.code || '').trim(), fresh = !cur || cur === MCU_TEMPLATE.trim(), same = b.blocks && cur === Blocks.gen(b.blocks, b.board).trim();
    if (!fresh && !same && !confirm('Con bloques, el programa se genera a partir de ellos y el texto que hay ahora se sustituye' + (b.files && b.files.length ? ' (las pestañas no se usan)' : '') + '. Si lo quieres conservar, guarda antes el proyecto. ¿Pasar a bloques?')) return;
    if (App.mcTab) mcTo(''); if (!b.blocks) b.blocks = fresh ? Blocks.starter(b.board) : Blocks.empty();
    b.mode = 'blocks'; b.code = Blocks.gen(b.blocks, b.board); $('#mcc').value = b.code;
    App.toast('Modo bloques: arrastra bloques de la izquierda a «Al arrancar» o «Repetir siempre». Después, «Compilar y simular».'); }
  else if (md === 'text' && b.mode === 'blocks') { b.mode = 'text'; $('#mcc').value = b.code; App.toast('Modo texto: puedes editar el C++ generado. Si vuelves a bloques, el texto se volverá a generar desde los bloques.'); }
  mcTabs(); mcModeView(); App.touch(); }
function mcTo(n) { const b = App.board.board.mcu; if (!b || n === App.mcTab) { mcTabs(); return; } if (n && !mcFile(n)) return; mcSave();
  App.mcBp.set(App.mcTab, App.mced.bp); const nb = App.mcBp.get(n) || new Set(); App.mcBp.delete(n); App.mcTab = n; App.mced.bp = nb; $('#mcc').value = mcText();
  const d = App.mcuCtl && App.mcuCtl.dbg, m = d && d.paused ? mcLoc(d.line) : null; App.mced.setLine(m && m.f === n ? m.l : 0, !!m); mcTabs(); }
function mcName(old) { const b = App.board.board.mcu; let n = prompt('Nombre de la pestaña (por ejemplo «motor.h», «funciones.ino» o «sensor.cpp»). Sin extensión se le pone .ino, como en el IDE de Arduino:', old || ''); if (n == null) return null; n = n.trim(); if (!n) return null;
  if (!/\.[A-Za-z]+$/.test(n)) n += '.ino'; if (!/^[A-Za-z_][\w-]*\.(h|hpp|ino|cpp)$/i.test(n)) { App.toast('Nombre no válido: usa letras, números, «_» o «-» y la extensión .h, .ino o .cpp.'); return null; }
  if (n.toLowerCase() === 'programa.ino' || (b.files || []).some(f => f.n.toLowerCase() === n.toLowerCase() && f.n !== old)) { App.toast('Ya hay una pestaña con ese nombre.'); return null; } return n; }
function mcTabAct(a) { const b = App.board.board.mcu; if (!b) return;
  if (a === 'add') { const n = mcName(''); if (!n) return; mcSave(); (b.files = b.files || []).push({ n, c: /\.h(pp)?$/i.test(n) ? `// ${n}: escribe aquí funciones, constantes o variables.\n// En el programa principal pon:  #include "${n}"\n\n` : `// ${n}: se añade al final del programa principal.\n\n` }); mcTo(n); App.touch(); App.toast(/\.h(pp)?$/i.test(n) ? `Pestaña ${n} creada. Para usarla, escribe #include "${n}" al principio del programa.` : `Pestaña ${n} creada: su código se junta al final del programa al compilar.`); return; }
  const f = mcFile(App.mcTab); if (!f) return;
  if (a === 'ren') { const n = mcName(f.n); if (!n || n === f.n) return; const s = App.mced.bp; f.n = n; App.mcTab = n; App.mced.bp = s; mcTabs(); App.touch(); App.toast('Recuerda cambiar también el #include si lo usabas.'); return; }
  if (a === 'del') { if (!confirm(`¿Borrar la pestaña ${f.n} y todo su código?`)) return; const n = f.n; mcTo(''); b.files = b.files.filter(x => x.n !== n); App.mcBp.delete(n); if (!b.files.length) delete b.files; mcTabs(); App.touch(); } }
function mcuFrame() {
  { const on = App.page === 'board', hs = $('#hsens'), hc = $('#hcode'), bm = on ? App.board.board.mcu : null;
    if (on) App.boardEd.stimStrip(hs); else hs.hidden = true;
    { const hx = $('#hsx'); hx.hidden = hs.hidden; if (hs.hidden && hs.classList.contains('big')) hs.classList.remove('big');
      const big = hs.classList.contains('big'); hx.classList.toggle('on', big); hx.textContent = big ? '⤡ Contraer' : '⤢ Sensores';
      if (big) { const hr = hs.parentElement.getBoundingClientRect(), pr = document.querySelector('.mcp'), vis = pr && pr.offsetParent !== null && !App.board.mcuHide; hs.style.top = Math.round(hr.bottom + 2) + 'px'; hs.style.right = (vis ? Math.max(8, Math.round(innerWidth - pr.getBoundingClientRect().left + 8)) : 8) + 'px'; } else { hs.style.top = hs.style.right = ''; }
      if (!hx._b) { hx._b = 1; hx.onclick = () => { hs.classList.toggle('big'); mcuFrame(); }; document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && hs.classList.contains('big')) { hs.classList.remove('big'); mcuFrame(); } }); window.addEventListener('resize', () => { if (hs.classList.contains('big')) mcuFrame(); }); } }
    hc.hidden = !bm; if (bm) { hc.classList.toggle('on', !App.board.mcuHide); hc.onclick = hc.onclick || (() => { App.board.mcuHide = !App.board.mcuHide; App.board.showProps(); }); } }
  if (App.page !== 'board') return; const c = App.mcuCtl, b = App.board.board.mcu; if (!b || App.board.mcuHide) return;
  $('#mcst').textContent = c ? (c.err ? mcErr(c.err) : c.dbg && c.dbg.paused ? `⏸ Depurando: parado en la ${mcLocTxt(c.dbg.line)}` : (App.boardEd.running ? `En marcha · t = ${Timing.fmtT(App.boardEd.sim.t)}` : 'Detenido (pulsa «Compilar y simular»).')) : '';
  const sr = $('#mcsr'); if (c && sr.dataset.n !== String(c.serial.length)) { sr.textContent = c.serial; sr.dataset.n = c.serial.length; sr.scrollTop = sr.scrollHeight; } else if (!c) sr.textContent = '';
  { const nb = $('#mcnet'), esp = b.board === 'ESP32'; nb.hidden = !esp;
    if (esp) { const n = Object.assign({}, Mcu.NET_DEF, b.net || {}); [['#mnss', n.ssid], ['#mnpw', n.pass], ['#mnrs', String(n.rssi)]].forEach(([s, v]) => { const el = $(s); if (document.activeElement !== el && el.value !== v) el.value = v; });
      const W = c && c.wifi, q = c && c.mq && c.mq.cli, cs = { 0: 'sin empezar', 1: 'no encuentra la red', 3: 'conectado', 4: 'conexión rechazada (¿contraseña?)', 5: 'conexión perdida', 6: 'conectando…' };
      $('#mnst').textContent = !c || c.err ? 'Compila y simula para ver el estado.' : !W || !W.begun ? 'La placa todavía no ha llamado a WiFi.begin().' : `WiFi: ${cs[W.st] || W.st}${W.ok ? ' a ' + W.ssid + ' · IP ' + W.ip : ''} · MQTT: ${q ? (q.ok && W.ok ? 'conectado como ' + (q.id || '?') + (q.subs.length ? ' · suscrito a ' + q.subs.join(', ') : ' · sin suscripciones') : 'desconectado') : 'sin cliente'}`;
      const lg = $('#mnlog'), L = c && c.mq ? c.mq.log : [], key = L.length + ':' + (L.length && L[L.length - 1].t);
      webTick(c);
      if (lg.dataset.k !== key) { lg.dataset.k = key; lg.textContent = L.slice(-120).map(x => `${(x.t).toFixed(1).padStart(6)} s  ${x.d === 'out' ? '⇢ ESP32  ' + x.topic + '  ' + x.m : x.d === 'in' ? '⇠ panel  ' + x.topic + '  ' + x.m : '· ' + x.m}${x.ret ? '  (retenido)' : ''}`).join('\n'); lg.scrollTop = lg.scrollHeight; } } }
  const lcd = $('#mclcd'); if (c && c.lcd) lcd.innerHTML = c.lcd.buf.map(r => `<div>${esc(r).replace(/ /g, '&nbsp;')}</div>`).join(''); else lcd.innerHTML = '<div class="mut">LCD sin inicializar</div>';
}

/* ---------- navegador virtual (WebServer del ESP32) ---------- */
const WEB_INJ = `<script>(function(){var P={},N=0;function go(m,h,q){parent.postMessage({dsweb:m,href:h,q:q},'*');}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href');if(/^#/.test(h))return;e.preventDefault();go('get',h);},true);
document.addEventListener('submit',function(e){e.preventDefault();var f=e.target,q=[];new FormData(f).forEach(function(v,k){q.push(encodeURIComponent(k)+'='+encodeURIComponent(v));});go((f.getAttribute('method')||'get').toLowerCase()==='post'?'post':'get',f.getAttribute('action')||'',q.join('&'));},true);
window.fetch=function(u,o){return new Promise(function(res,rej){var id=++N;P[id]={res:res,rej:rej};parent.postMessage({dsweb:'fetch',href:String(u),id:id,m:(o&&o.method)||'GET'},'*');});};
window.addEventListener('message',function(e){var d=e.data;if(!d||!d.dswebr||!P[d.id])return;var p=P[d.id];delete P[d.id];if(d.err){p.rej(new TypeError('Failed to fetch'));return;}p.res({ok:d.code>=200&&d.code<300,status:d.code,text:function(){return Promise.resolve(d.body)},json:function(){return Promise.resolve(JSON.parse(d.body))}});});})();<\/script>`;
function webShow(html, st) { const f = $('#mnweb'); if (!f) return; f.srcdoc = html; $('#mnwst').textContent = st || ''; }
function webErr(msg) { webShow(`<body style="font:14px sans-serif;color:#5A5852;padding:14px"><h3 style="color:#B8432F;margin:0 0 6px">No se puede mostrar la página</h3><p>${esc(msg)}</p></body>`, msg); }
function webGo(url, method, body, hops) { const c = App.mcuCtl; if (!/^https?:\/\//i.test(url)) url = 'http://' + url; App.webUrl = url; $('#mnurl').value = url;
  if (!c || !c.webReq || c.err) { webErr('Primero pulsa «Compilar y simular».'); return; }
  const rq = c.webReq(url, method || 'get', body); App.webNav = { rq, ctl: c, url, hops: hops || 0 }; $('#mnwst').textContent = rq.done ? '' : 'Esperando a la placa…'; }
function webTick(c) { const n = App.webNav;
  if (n && (n.rq.done || n.ctl !== c || (c && c.t - n.rq.t0 > 4))) { App.webNav = null; const rq = n.rq;
    if (!rq.done) webErr(n.ctl !== c ? 'La placa se ha reiniciado mientras cargaba la página.' : 'La placa no responde: ¿llamas a server.handleClient() en cada vuelta de loop() y sin delay() largos?');
    else if (rq.err) webErr(rq.err);
    else { const r = rq.resp, loc = r.hd && (r.hd.Location || r.hd.location);
      if (r.code >= 300 && r.code < 400 && loc) { if (n.hops > 5) webErr('Demasiadas redirecciones.'); else webGo(new URL(loc, n.url).href, 'get', null, n.hops + 1); }
      else { const html = /html/i.test(r.type) ? r.body : `<pre style="white-space:pre-wrap;font:13px monospace">${esc(r.body)}</pre>`; webShow(html + WEB_INJ, `HTTP ${r.code} · ${r.type} · ${r.body.length} bytes`); } } }
  const f = $('#mnweb'); App.webF = (App.webF || []).filter(x => { const rq = x.rq, late = x.ctl !== c || (c && !rq.done && c.t - rq.t0 > 4); if (!rq.done && !late) return true;
    if (f && f.contentWindow) f.contentWindow.postMessage(rq.done && !rq.err ? { dswebr: 1, id: x.id, code: rq.resp.code, body: rq.resp.body } : { dswebr: 1, id: x.id, err: 1 }, '*'); return false; }); }

/* ---------- informe ---------- */
function buildReport() {
  const r = $('#pg-report'); r.classList.add('rp');
  r.innerHTML = `<div class="rp-tb"><button class="b prim" id="rpp">Imprimir / guardar PDF</button><button class="b" id="rph">Descargar HTML</button><button class="b" id="rpr">Actualizar datos</button><button class="b" id="rps">Guardar proyecto (.json)</button><label class="b filebtn">Abrir proyecto<input type="file" id="rpo" accept=".json"></label><span class="mut" id="rpn">Rellena lo medido en el taller en las celdas con fondo marcado. Las capturas se toman al salir de cada módulo.</span></div><div class="rp-v" id="rpv"></div>`;
  $('#rpr').onclick = refreshReport; $('#rpp').onclick = printReport; $('#rph').onclick = downloadReport; $('#rps').onclick = saveFile;
  $('#rpo').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { try { loadProject(JSON.parse(rd.result)); App.toast('Proyecto cargado.'); } catch (err) { App.toast('Archivo no válido.'); } }; rd.readAsText(f); };
  const v = $('#rpv');
  v.addEventListener('input', (e) => { const t = e.target.closest('[data-f]'); if (t) Report.state.fields[t.dataset.f] = t.innerText; if (e.target.closest('[data-student]')) Report.state.student = e.target.innerText; if (e.target.closest('[data-date]')) Report.state.date = e.target.innerText; App.touch(); });
  v.addEventListener('change', (e) => { const u = e.target.dataset.up; if (!u) return; const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { Report.state.photos[u] = rd.result; refreshReport(); App.touch(); }; rd.readAsDataURL(f); });
}
function refreshReport() {
  if (!App.practice) { $('#rpv').innerHTML = '<div class="rep"><div class="page content"><h2>Aún no hay práctica</h2><p>Abre una práctica en «Prácticas» y trabaja en ella: el informe se rellena con lo que hagas.</p></div></div>'; return; }
  // capturas actuales si estamos en la página (no hay salida previa)
  if (!App.caps.schem) App.caps.schem = App.schemEd.svgToDataURL();
  if (!App.caps.board) { App.caps.board = App.boardEd.svgToImg(); }
  if (!App.caps.la) App.caps.la = laImage(); if (!App.caps.fpga) App.caps.fpga = App.fpgaUI.ed.svgToDataURL();
  $('#rpv').innerHTML = Report.render(App);
}
function reportCSS() { const t = $('style#css').textContent, i = t.indexOf('/*REPORT*/'); return t.slice(i); }
function printReport() { if (!App.practice) return; refreshReport(); const old = $('#printroot'); if (old) old.remove(); const d = document.createElement('div'); d.id = 'printroot'; d.innerHTML = $('#rpv').innerHTML; document.body.appendChild(d); document.body.classList.add('printing'); setTimeout(() => { window.print(); setTimeout(() => { document.body.classList.remove('printing'); d.remove(); }, 400); }, 120); }
function downloadReport() { if (!App.practice) return; refreshReport(); const p = Practicas.get(App.practice); const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${p.free ? 'Modo libre' : 'Práctica ' + p.id}</title><style>${reportCSS()}\nbody{background:#F9F8F6;margin:0;padding:24px}</style></head><body>${$('#rpv').innerHTML}</body></html>`; dl(`Informe_P${p.id}.html`, html, 'text/html'); }
function dl(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
function project() { return { v: 1, practice: App.practice, report: Report.state, kmap: App.kmap.st, schem: App.schemEd.doc.toJSON(), board: App.boardEd.board, fpga: App.fpgaUI.ed.doc.toJSON(), pld: App.fpgaUI.pld.toJSON(), asic: App.fpgaUI.asic.toJSON(), log: App.boardEd.log }; }
function saveFile() { dl(`DIGITAL-SIM_${App.practice === 'LIBRE' ? 'libre' : 'P' + App.practice}.json`, JSON.stringify(project()), 'application/json'); App.fileDirty = false; App.lastFile = Date.now(); autoStatus(); }
function loadProject(j) { App.practice = j.practice; Object.assign(Report.state, j.report); App.kmap.st = j.kmap; App.kmap.recalc(); App.kmap.render(); App.schemEd.load(j.schem); App.fpgaUI.ed.load(j.fpga); App.fpgaUI.pld.load(j.pld); App.fpgaUI.asic.load(j.asic); App.boardEd.load(j.board); App.boardEd.log = j.log || []; refreshReport(); }
function hhmm(t) { return new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); }
function autoStatus() {
  const el = $('#st4'); if (!el) return; const a = App.lastAuto ? 'Autoguardado ' + hhmm(App.lastAuto) : '', f = App.fh ? ' · archivo: ' + App.fh.name : (App.fileDirty ? ' · sin guardar en archivo' : App.lastFile ? ' · archivo guardado ' + hhmm(App.lastFile) : '');
  el.textContent = a + f; el.className = App.fileDirty && !App.fh ? 'warnt' : '';
}
async function autoFile() {
  if (!window.showSaveFilePicker) { App.toast('Tu navegador no permite escribir en un archivo de forma continua. Usa Chrome/Edge o «Guardar proyecto».'); return; }
  try { App.fh = await window.showSaveFilePicker({ suggestedName: `DIGITAL-SIM_P${App.practice || 'X'}.json`, types: [{ description: 'Proyecto DIGITAL-SIM', accept: { 'application/json': ['.json'] } }] }); await writeFH(); App.toast('Autoguardado activado en «' + App.fh.name + '». Se escribe solo tras cada cambio.'); }
  catch (e) { App.fh = null; }
  autoStatus();
}
async function writeFH() { if (!App.fh) return; try { const w = await App.fh.createWritable(); await w.write(JSON.stringify(project())); await w.close(); App.fileDirty = false; App.lastFile = Date.now(); } catch (e) { App.fh = null; App.toast('No se pudo escribir en el archivo de autoguardado: se desactiva.'); } autoStatus(); }
window.addEventListener('beforeunload', (e) => { try { save(); } catch (er) { } if (App.fileDirty && !App.fh) { e.preventDefault(); e.returnValue = ''; } });
setInterval(() => { if (App.fileDirty && !App.fh && Date.now() - (App.lastFile || App.t0) > 10 * 60 * 1000 && Date.now() - (App.lastWarn || 0) > 10 * 60 * 1000) { App.lastWarn = Date.now(); App.toast('Llevas más de 10 min sin guardar en un archivo. Usa Archivo → Guardar proyecto (.json) o activa el autoguardado en archivo.'); } }, 30000);
App.t0 = Date.now();
function save() { App.lastAuto = Date.now(); autoStatus(); try { localStorage.setItem('digitalsim.v2', JSON.stringify(project())); } catch (e) { try { const j = project(); j.report = Object.assign({}, j.report, { photos: {} }); localStorage.setItem('digitalsim.v2', JSON.stringify(j)); } catch (e2) { } } }
function restore() { try { const s = localStorage.getItem('digitalsim.v2'); if (s) { const j = JSON.parse(s); loadProject(j); App.lastAuto = Date.now(); setTimeout(() => App.toast && App.toast('Se ha recuperado tu último trabajo guardado automáticamente en este navegador.'), 800); autoStatus(); } } catch (e) { } }

/* ---------- compartir por enlace: el proyecto (sin el informe) va comprimido dentro del propio enlace, tras #p= ----------
   No se sube a ningún servidor: quien abre el enlace recibe el montaje entero en la dirección. */
const B64 = { enc: (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); } };
async function zipStr(data, inv) { const cs = inv ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'); return new Uint8Array(await new Response(new Blob([inv ? data : new TextEncoder().encode(data)]).stream().pipeThrough(cs)).arrayBuffer()); }
async function shareLink() {
  if (!window.CompressionStream) { App.toast('Este navegador no puede crear enlaces: usa «Guardar proyecto».'); return; }
  const j = project(); delete j.report; j.log = []; const url = location.href.split('#')[0] + '#p=' + B64.enc(await zipStr(JSON.stringify(j))), o = $('#ov-share'), big = url.length > 8000;
  o.innerHTML = `<div class="ovc"><button class="ovx" data-close title="Cerrar (Esc)">×</button><h3>Compartir por enlace</h3><p>El enlace lleva dentro todo el proyecto (esquema, protoboard, código, tabla y FPGA), comprimido. No se sube a ningún servidor. <b>No incluye el informe ni las fotos.</b></p>
    <textarea id="shu" readonly rows="4" style="width:100%;font:12px monospace">${esc(url)}</textarea><p class="mut">${url.length.toLocaleString('es-ES')} caracteres.${big ? ' <b>Es largo</b>: algunos programas de mensajería o el correo pueden cortarlo; si al abrirlo dice que está dañado, comparte el archivo de «Guardar proyecto».' : ''}</p>
    <div class="row"><button class="b prim" id="shc">Copiar el enlace</button></div></div>`;
  openOv('ov-share'); $('#shu').select();
  $('#shc').onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => App.toast('Enlace copiado.'), () => { $('#shu').select(); document.execCommand('copy'); App.toast('Enlace copiado.'); }); };
}
async function openShared() {
  const m = /#p=([\w-]+)/.exec(location.hash); if (!m || !window.DecompressionStream) return false;
  const clear = () => history.replaceState(null, '', location.pathname + location.search);
  try { const j = JSON.parse(new TextDecoder().decode(await zipStr(B64.dec(m[1]), true)));
    if (App.hasWork() && !confirm('Este enlace trae un proyecto compartido y sustituirá lo que tienes ahora en el simulador. Si quieres conservarlo, cancela y guárdalo antes con «Archivo → Guardar proyecto». ¿Abrir el proyecto compartido?')) { clear(); return false; }
    j.report = {}; loadProject(j); clear(); closeOv(); App.go(j.board && j.board.items && j.board.items.length || (j.board && j.board.mcu) ? 'board' : 'schem'); App.touch(); App.toast('Proyecto compartido abierto.'); return true; }
  catch (e) { clear(); App.toast('El enlace está incompleto o dañado: pide que te lo vuelvan a mandar o que te pasen el archivo del proyecto.'); return false; }
}

/* ---------- paneles ---------- */
function buildOverlays() {
  $('#ov-gloss').innerHTML = `<div class="ovc"><button class="ovx" data-close title="Cerrar (Esc)">×</button><h3>Siglas y fórmulas</h3><div class="gls">${SIGLAS.map(s => `<div><b>${esc(s[0])}</b><i>${esc(s[1])}</i><span>${esc(s[2])}</span></div>`).join('')}</div></div>`;
  $('#ov-help').innerHTML = `<div class="ovc"><button class="ovx" data-close title="Cerrar (Esc)">×</button><h3>Atajos y consejos</h3><div class="hl">
    <p><b>Montar:</b> arrastra una pieza del catálogo al lienzo. Arrastra una pieza para moverla y, con la pieza seleccionada, sus extremos (círculos verdes) para recolocarlos. Doble clic = editar valores (resistencia, color, referencia, modo…).</p>
    <p><b>Cables:</b> arrastra desde una patilla (esquema) o un agujero (protoboard) hasta otra. También vale pulsar una y luego la otra.</p>
    <p><b>Vista:</b> rueda = zoom; Alt + arrastrar (o botón central) desplaza la vista. En el esquema, arrastrar sobre el fondo dibuja un recuadro azul que selecciona varios componentes: arrástralos para moverlos en bloque o pulsa Supr para borrarlos; Mayús + clic añade o quita componentes. En la protoboard, pasa el ratón por un agujero para ver su tensión.</p>
    <p><b>Teclas:</b> Supr o Retroceso borra · Esc cancela · Ctrl+Z deshace · Ctrl+Y rehace · F1 guía de uso · Alt+1…5 cambia de pestaña.</p>
    <p><b>Instrumentos:</b> el multímetro mide tensión o, en serie, corriente. La sonda lógica tiene tres indicadores: rojo (nivel alto, ≥ 2 V), verde (nivel bajo, ≤ 0,8 V) y azul (alta impedancia: nada fija el nodo, o tensión indefinida). El analizador usa sus umbrales (VIL 0,6 V, VIH 1,2 V).</p>
    <p><b>Realismo:</b> las entradas al aire, VCC sin conectar, un LED sin resistencia o un electrolítico invertido dan avisos y averías como en el taller. Puedes seguir simulando para ver las consecuencias.</p>
    <p><b>Límites:</b> simulación de paso fijo (10 µs–1 ms), sin retardos de propagación reales; el LCD no pasa por los pines.</p></div></div>`;
  document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === o) closeOv(); }));
}
function statusFrame() {
  const ed = App.page === 'schem' ? App.schemEd : App.page === 'board' ? App.boardEd : App.page === 'fpga' ? App.fpgaUI.ed : null;
  const p = Practicas.get(App.practice); $('#pcur').textContent = p ? (p.free ? 'Modo libre' : `Práctica ${p.id} · ${p.title}`) : 'Sin práctica abierta';
  if (!ed || !ed.sim) { $('#st1').textContent = 'Listo'; $('#st2').textContent = ''; return; }
  const n = App.page === 'board' ? (ed.warns || []).length + (ed.sim.alerts || []).length + (ed.extraAlerts || []).length : (ed.warns || []).length + (ed.sim.alerts || []).length;
  $('#st1').textContent = (ed.running ? '● Simulando' : '○ Pausado') + ' · t = ' + Timing.fmtT(ed.sim.t);
  $('#st2').textContent = n ? `⚠ ${n} aviso${n > 1 ? 's' : ''}` : 'Sin avisos';
  $('#st2').className = n ? 'warnt' : '';
}
function tick() { requestAnimationFrame(tick); mcuFrame(); statusFrame(); if (window.VT && VT.panelFrame) VT.panelFrame(App); }
window.addEventListener('DOMContentLoaded', App.init);
})();
