#!/usr/bin/env node
/*
 * Regression suite for the Military Take-Home Pay Estimator.
 *
 *   node test.js
 *
 * No dependencies. Loads bah-data.js + the inline script from index.html into a
 * stubbed DOM, then asserts behaviour. Run this after ANY change to index.html
 * or bah-data.js — especially the yearly rate update (see NOTES.md).
 *
 * Exit code 0 = all passed, 1 = failures.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const bahSrc = fs.readFileSync(path.join(DIR, 'bah-data.js'), 'utf8');

// ---------------------------------------------------------------- harness ---
const IDS = ['grade','yos','filing','tsp','tsptype','sgli','other','deps','combat','addlFed',
  'bahA','bahB','stateA','stateB','labelA','labelB','compareOn','stationA','stationB',
  'exemptA','exemptB','stateNoteA','stateNoteB','results','diffBox','specials',
  'sources','printBtn','shareBtn','scnB','srStatus'];
const SPKEYS = ['seapay','flight','hfp','hdip','jump','halo','dive','sub','hardship',
  'sdap','fsa','custom'];
const CHECKBOXES = ['combat','compareOn','exemptA','exemptB'];

function appScript() {
  const start = html.indexOf('<script>', html.indexOf('bah-data.js')) + 8;
  return html.slice(start, html.lastIndexOf('</script>'));
}

/** Boot the app in a stubbed DOM. dataSrc defaults to the real bah-data.js. */
function boot(opts) {
  opts = opts || {};
  const dataSrc = opts.dataSrc !== undefined ? opts.dataSrc : bahSrc;
  const store = {}, writes = {}, opted = {}, handlers = {};
  let replaceThrew = false;

  function mk(id) {
    if (!store[id]) store[id] = {
      id, value: '', checked: false, disabled: false,
      type: (id.startsWith('sp_') || CHECKBOXES.includes(id)) ? 'checkbox' : 'text',
      options: [{ textContent: 'Choose a duty station to auto-fill BAH' }],
      style: {}, classList: { toggle() {} }, hidden: false,
      addEventListener(ev, cb) { (handlers[id] = handlers[id] || []).push(cb); },
      appendChild(o) { (opted[id] = opted[id] || []).push(o.value); },
      // This stub ignores selectors — querySelectorAll hands back every element
      // — so anything the page calls on a queried node has to exist here or the
      // whole file dies at load. getAttribute arrived with the OHA lookup mode.
      getAttribute() { return null; },
      setAttribute() {}, select() {}, setSelectionRange() {},
      set innerHTML(v) { writes[id] = v; }, get innerHTML() { return writes[id] || ''; },
      set textContent(v) { this._t = v; }, get textContent() { return this._t || ''; }
    };
    return store[id];
  }

  global.location = opts.location ||
    { search: opts.query || '', protocol: 'https:', origin: 'https://x.io',
      pathname: '/p/', href: 'https://x.io/p/' };
  global.history = { replaceState() { if (opts.replaceThrows) { replaceThrew = true; throw new Error('SecurityError'); } } };
  // Node >= 21 exposes a getter-only global `navigator`; redefine it.
  Object.defineProperty(global, 'navigator',
    { value: opts.navigator || {}, configurable: true, writable: true });
  global.window = { isSecureContext: opts.secure !== false };
  global.setTimeout = (fn) => { try { fn(); } catch (e) {} return 1; };
  global.clearTimeout = () => {};
  const everything = () => {
    const l = IDS.map(mk);
    SPKEYS.forEach(k => { l.push(mk('sp_' + k)); l.push(mk('spamt_' + k)); });
    return l;
  };
  global.document = {
    getElementById: mk,
    createElement: () => ({ style: {}, value: '', setAttribute() {}, select() {},
      setSelectionRange() {}, set innerHTML(v) {}, appendChild() {} }),
    body: { appendChild() {}, removeChild() {} },
    execCommand: () => opts.execOk !== false,
    querySelectorAll: () => ({ forEach: f => everything().forEach(f) })
  };

  IDS.forEach(mk);
  SPKEYS.forEach(k => { mk('sp_' + k); mk('spamt_' + k).value = '0'; });
  // sensible defaults matching the HTML
  const d = { grade: 'E-5', yos: '4', filing: 'single', tsp: '5', tsptype: 'trad',
    sgli: '31', other: '0', deps: 'yes', bahA: '1800', bahB: '3300',
    stateA: 'NC', stateB: 'CA' };
  Object.keys(d).forEach(k => { mk(k).value = d[k]; });
  mk('compareOn').checked = true;

  let error = null, api = null;
  // Data globals may not exist at all when testing a missing/blank data file,
  // so export them defensively.
  const exports_ = '\n;return {calculate,calcScenario,basicPay,bahLookup,num,esc,' +
    'collectState,applyState,stateNote,stateTaxAnnual,fedTaxOnAnnual,money,money2,BAH_MAX,' +
    'STATES,SPECIALS,PAY,BRACKETS,STD_DED,BAH_COL,' +
    'PAY_CAP,CZTE_CAP,BAS_ENL,BAS_OFF,SS_WAGE_BASE,YOS_LABELS,' +
    'ADDL_MEDI_THRESHOLD,ADDL_MEDI_RATE,' +
    'BAH_W:(typeof BAH_W!=="undefined"?BAH_W:null),' +
    'BAH_WO:(typeof BAH_WO!=="undefined"?BAH_WO:null),' +
    'MHA_NAMES:(typeof MHA_NAMES!=="undefined"?MHA_NAMES:null)};';
  try { api = new Function(dataSrc + '\n' + appScript() + exports_)(); }
  catch (e) { error = e.message; }

  return { api, error, el: mk, store, writes, opted, handlers,
    fire: id => (handlers[id] || []).forEach(cb => cb()),
    replaceThrew: () => replaceThrew };
}

// ------------------------------------------------------------- assertions ---
let passed = 0, failed = 0, group = '';
const G = g => { group = g; console.log('\n' + g); };
function ok(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.log('  FAIL  ' + name); }
}
function eq(name, got, want, tol) {
  tol = tol === undefined ? 0.6 : tol;
  const good = Number.isFinite(got) && Math.abs(got - want) <= tol;
  if (good) { passed++; }
  else { failed++; console.log('  FAIL  ' + name + '  got ' + got + '  want ' + want); }
}

// ------------------------------------------------------------------ tests ---
const app = boot();
if (app.error) { console.error('FATAL: app failed to boot -> ' + app.error); process.exit(1); }
const A = app.api;
const { calcScenario, basicPay, bahLookup, STATES, SPECIALS, BAH_W, BAH_WO,
        BAH_COL, MHA_NAMES, PAY, BRACKETS, STD_DED, PAY_CAP, CZTE_CAP,
        BAS_ENL, BAS_OFF, SS_WAGE_BASE, YOS_LABELS,
        ADDL_MEDI_THRESHOLD, ADDL_MEDI_RATE } = A;

const set = (id, v) => { app.el(id).value = String(v); };
const chk = (id, b) => { app.el(id).checked = b; };
function baseline() {
  set('grade','E-5'); set('yos','4'); set('filing','single');
  set('tsp','5'); set('tspRoth','0');        // traditional / roth are separate now
  set('sgli','26'); set('other','0'); set('deps','yes');   // $500k at the 2025 VA rate
  set('addlFed','0'); set('kids','0'); set('otherDeps','0'); set('payDebt','0');
  chk('combat', false);
  SPECIALS.forEach(s => {
    chk('sp_' + s[0], false); set('spamt_' + s[0], '0');
    if (s[4]) set('spamtB_' + s[0], '0');     // per-scenario pays (COLA)
  });
}
const exemptDefault = c => !!(STATES[c].none || STATES[c].exemptDefault);

G('Golden case (E-5, 6yr, single, NC, BAH 1800, 5% traditional TSP, SGLI $26)');
baseline();
let r = calcScenario(1800, 'NC', false);
eq('gross', r.gross, 6386.95);
eq('federal tax', r.fedTax, 286.87);
eq('social security', r.ss, 254.82);
eq('medicare', r.medi, 59.60);
eq('NC state tax', r.stateTax, 113.40);
eq('TSP', r.tspAmt, 205.50);
eq('take-home', r.takeHome, 5440.76, 1);   // +$5.00: SGLI corrected from $31 to $26
ok('take-home identity', Math.abs(r.takeHome -
  (r.gross - (r.fedTax + r.ss + r.medi + r.stateTax + r.tspAmt + r.sgli + r.other))) < 0.01);
ok('effective-rate identity', Math.abs(r.effRate -
  (r.fedTax + r.ss + r.medi + r.stateTax) / r.gross) < 1e-9);

G('2026 constants');
eq('BAS enlisted', BAS_ENL, 476.95, 0);
eq('BAS officer', BAS_OFF, 328.48, 0);
eq('SS wage base', SS_WAGE_BASE, 184500, 0);
eq('standard deduction single', STD_DED.single, 16100, 0);
eq('standard deduction MFJ', STD_DED.mfj, 32200, 0);
eq('standard deduction HoH', STD_DED.hoh, 24150, 0);
// OPM Salary Table 2026-EX: Level II $228,000, Level V $184,900, monthly = /12.
// These were 2025 figures ($225,700 / $183,100) and were clipping correct 2026
// pay — an O-6 past 30 years lost about $150 a month to a stale ceiling.
eq('Exec Schedule Level II cap (DFAS 2026: $18,999.90/mo)', PAY_CAP['O-10'], 18999.90, 0.001);
eq('Exec Schedule Level V cap (DFAS 2026: $15,408.30/mo)', PAY_CAP['O-6'], 15408.30, 0.001);
ok('Level II cap is above the 2025 figure', PAY_CAP['O-10'] > 18808.20);
ok('Level V cap is above the 2025 figure', PAY_CAP['O-6'] > 15258.30);
// Derived, not transcribed: the highest enlisted basic pay. The HFP/IDP the
// officer actually receives is added per scenario (IRS Pub. 3).
(() => {
  const maxEnlisted = Math.max(...Object.keys(PAY)
    .filter(g => g.startsWith('E-'))
    .flatMap(g => PAY[g].filter(v => v != null)));
  eq('CZTE officer cap base = highest enlisted pay (DFAS E-9 over 38: 10,729.20)', CZTE_CAP, maxEnlisted, 0.001);
  eq('which is 10,729.20 in 2026', CZTE_CAP, 10729.20, 0.001);
})();
ok('7 federal brackets per status',
  ['single','mfj','hoh'].every(f => BRACKETS[f].length === 7));
ok('brackets strictly increasing', Object.values(BRACKETS).every(br => {
  for (let i = 1; i < br.length; i++) if (br[i][0] <= br[i-1][0] || br[i][1] <= br[i-1][1]) return false;
  return true;
}));
/* Bracket floors transcribed from IRS Rev. Proc. 2025-32 sec. 3.01, Tables 1-3
   (tax year 2026). Checked here rather than left to "looks plausible": the HoH
   row had 201775 copied across from single, where the published figure is
   201750. A shape check cannot see that; only the source can. */
(() => {
  const IRS_2026 = {
    single: [0, 12400,  50400, 105700, 201775, 256225, 640600],
    mfj:    [0, 24800, 100800, 211400, 403550, 512450, 768700],
    hoh:    [0, 17700,  67450, 105700, 201750, 256200, 640600]
  };
  const RATES = [.10, .12, .22, .24, .32, .35, .37];
  Object.keys(IRS_2026).forEach(f => {
    IRS_2026[f].forEach((floor, i) => {
      eq(`${f} bracket ${i} floor (Rev. Proc. 2025-32)`, BRACKETS[f][i][0], floor, 0);
      eq(`${f} bracket ${i} rate`, BRACKETS[f][i][1], RATES[i], 1e-12);
    });
  });
  // The two figures most likely to be "corrected" into a bug by a future editor.
  ok('HoH 32% floor is NOT single\'s 32% floor',
     BRACKETS.hoh[4][0] === 201750 && BRACKETS.single[4][0] === 201775);
  ok('HoH 35% floor is NOT single\'s 35% floor',
     BRACKETS.hoh[5][0] === 256200 && BRACKETS.single[5][0] === 256225);
})();
// Additional Medicare Tax thresholds are statutory (IRC 3101(b)(2)), not indexed.
eq('Addl Medicare threshold single', ADDL_MEDI_THRESHOLD.single, 200000, 0);
eq('Addl Medicare threshold HoH',    ADDL_MEDI_THRESHOLD.hoh,    200000, 0);
// Withholding (IRC 3102(f)): $200,000 for every filer; the LES shows withholding.
eq('Addl Medicare withheld over $200,000 for MFJ too', ADDL_MEDI_THRESHOLD.mfj, 200000, 0);
eq('Addl Medicare rate',             ADDL_MEDI_RATE,             0.009,  1e-12);

G('Basic pay table');
eq('E-1 <2yr', basicPay('E-1', 0), 2407.20, 0.001);
eq('E-5 6yr', basicPay('E-5', 4), 4110.00, 0.001);
eq('O-3 6yr', basicPay('O-3', 4), 7737.00, 0.001);
eq('E-8 below minimum YOS falls back', basicPay('E-8', 0), 5656.50, 0.001);
eq('W-5 below minimum YOS falls back', basicPay('W-5', 0), 10169.70, 0.001);
// At the 2026 ceiling the published O-9/O-10 rate sits just under Level II, so
// the cap no longer binds for them — it still binds for a senior O-6.
eq('O-10 pays the published rate', basicPay('O-10', 10), 18999.90, 0.001);
ok('O-10 is at or under the Level II ceiling', basicPay('O-10', 10) <= PAY_CAP['O-10'] + 0.01);
eq('O-6 at the top of the table is paid exactly the Level V cap', basicPay('O-6', 17), 15408.30, 0.001);
eq('O-6 uncapped at low YOS', basicPay('O-6', 0), 8751.30, 0.001);
// Literals from DFAS's 2026 tables (read Nov 25 2026). These five cells were
// wrong in the hand-keyed whole-dollar table; O-8 over 18 held the over-20 rate.
eq('O-8 over 18 (DFAS 17,911.80; was 18,598)', basicPay('O-8', 10), 17911.80, 0.001);
eq('W-3 over 4 (DFAS 5,736.90)', basicPay('W-3', 3), 5736.90, 0.001);
eq('W-2 over 8 (DFAS 6,051.00)', basicPay('W-2', 5), 6051.00, 0.001);
eq('O-5 over 14 (DFAS 10,715.10)', basicPay('O-5', 8), 10715.10, 0.001);
eq('O-4 over 10 (DFAS 9,420.00)', basicPay('O-4', 6), 9420.00, 0.001);
eq('O-3 over 14 matches a real LES (9,004.20)', basicPay('O-3', 8), 9004.20, 0.001);
eq('E-1 under 4 months (DFAS note 5: $2,225.70)', basicPay('E-1 <4mo', 0), 2225.70, 0.001);
eq('O-5 over 22 matches the CTC tester LES (12,394.80)', basicPay('O-5', 12), 12394.80, 0.001);
(() => {
  const expected = ['E-1 <4mo','E-1','E-2','E-3','E-4','E-5','E-6','E-7','E-8','E-9',
    'W-1','W-2','W-3','W-4','W-5','O-1','O-2','O-3','O-4','O-5','O-6','O-7','O-8','O-9','O-10',
    'O-1E','O-2E','O-3E'];
  const have = Object.keys(PAY);
  ok('every expected pay grade present', expected.every(g => have.includes(g)));
  ok('no unexpected pay grades', have.every(g => expected.includes(g)));
  ok('every pay grade has a BAH column', have.every(g => BAH_COL[g] != null));
  ok('every pay grade is selectable', expected.every(g => A.YOS_LABELS && PAY[g]));
})();
ok('all rows have 18 YOS columns', Object.values(PAY).every(a => a.length === 18));
ok('YOS labels match columns', YOS_LABELS.length === 18);
(() => {
  let zero = 0, backwards = 0;
  Object.keys(PAY).forEach(g => {
    let prev = 0;
    for (let i = 0; i < 18; i++) { const p = basicPay(g, i);
      if (!(p > 0)) zero++; if (p < prev - 0.001) backwards++; prev = p; }
  });
  ok('no zero/negative pay cells', zero === 0);
  ok('pay never decreases with service', backwards === 0);
})();

G('External benchmark: DoD "Selected Military Compensation Tables" via CRS IF10532 (Jan 1 2026)');
// Independent published figures. Annual. Source: CRS Defense Primer: Regular
// Military Compensation, Table 1, citing DOD Selected Military Compensation
// Tables, January 1, 2026, "Detailed RMC Tables for All Personnel," p. B-3.
(() => {
  const CRS = {
    'E-1': { basic: 27965, bas: 5723 }, 'E-5': { basic: 49965, bas: 5723 },
    'E-8': { basic: 83807, bas: 5723 }, 'O-1': { basic: 51289, bas: 3942 },
    'O-4': { basic: 118273, bas: 3942 }, 'O-6': { basic: 174534, bas: 3942 }
  };
  eq('enlisted BAS matches DoD annual figure', BAS_ENL * 12, 5723, 1);
  eq('officer BAS matches DoD annual figure', BAS_OFF * 12, 3942, 1);
  // DoD grade averages must sit inside the min..max of that grade's pay row.
  // (E-1 average blends the under-4-months and over-4-months rates.)
  Object.keys(CRS).forEach(g => {
    const cells = PAY[g].filter(v => v != null);
    const lo = Math.min(...cells), hi = Math.max(...cells);
    const perMonth = CRS[g].basic / 12;
    const inRange = g === 'E-1'
      ? perMonth >= basicPay('E-1 <4mo', 0) - 1 && perMonth <= hi + 1
      : perMonth >= lo - 1 && perMonth <= hi + 1;
    ok('DoD ' + g + ' average pay is within our table range', inRange);
  });
  // The under-4-months E-1 rate is what makes the DoD E-1 average reachable.
  eq('E-1 under 4 months rate', basicPay('E-1 <4mo', 0), 2225.70, 0.001);
  ok('E-1 under 4 months is lower than standard E-1',
     basicPay('E-1 <4mo', 0) < basicPay('E-1', 0));
  ok('DoD E-1 average falls between the two E-1 rates',
     27965 / 12 > basicPay('E-1 <4mo', 0) && 27965 / 12 < basicPay('E-1', 0));
})();

G('BAH data integrity and lookup');
ok('MHA names present', Object.keys(MHA_NAMES).length > 300);
ok('with-dependent table present', Object.keys(BAH_W).length > 300);
ok('rate tables same size', Object.keys(BAH_W).length === Object.keys(BAH_WO).length);
ok('every row has 27 grade columns',
  Object.values(BAH_W).every(a => Array.isArray(a) && a.length === 27) &&
  Object.values(BAH_WO).every(a => Array.isArray(a) && a.length === 27));
ok('all rates positive and finite',
  Object.values(BAH_W).every(a => a.every(v => Number.isFinite(v) && v > 0)));
ok('with-dependents >= without-dependents everywhere',
  Object.keys(BAH_W).every(m => !BAH_WO[m] || BAH_W[m].every((v, i) => v >= BAH_WO[m][i])));
(() => {
  let wrong = 0;
  Object.keys(BAH_W).forEach(m => {
    Object.keys(BAH_COL).forEach(g => {
      set('grade', g);
      set('deps', 'yes'); if (bahLookup(m) !== BAH_W[m][BAH_COL[g]]) wrong++;
      set('deps', 'no');  if (bahLookup(m) !== BAH_WO[m][BAH_COL[g]]) wrong++;
    });
  });
  ok('lookup exact for every area x grade x dependent state', wrong === 0);
})();
ok('unknown area returns null', bahLookup('ZZZZZ') === null);
ok('empty area returns null', bahLookup('') === null);
ok('unmapped placeholder excluded from dropdown', !(app.opted['stationA'] || []).includes('XX499'));

G('Taxes: FICA, combat zone, TSP');
baseline(); set('grade','O-10'); set('yos','20'); set('filing','single');
ok('social security capped at wage base',
  calcScenario(3000,'TX',true).ss <= (SS_WAGE_BASE/12)*0.062 + 0.01);
ok('Additional Medicare applies over threshold (single)',
  calcScenario(3000,'TX',true).medi > basicPay('O-10',20)*0.0145 + 0.01);
baseline(); set('grade','O-10'); set('yos','20'); set('filing','mfj');
// Withheld over $200,000 for married filers too (IRC 3102(f)) — the LES figure.
ok('Additional Medicare withheld over $200,000 for MFJ as well',
  calcScenario(3000,'TX',true).medi > basicPay('O-10',20)*0.0145 + 0.01);
baseline(); chk('combat', true);
ok('combat zone: enlisted federal tax = 0', calcScenario(1800,'VA',false).fedTax === 0);
ok('combat zone: FICA still charged', calcScenario(1800,'VA',false).ss > 0);
baseline(); set('grade','W-4'); set('yos','12'); chk('combat', true);
ok('combat zone: warrant officer federal tax = 0', calcScenario(1800,'VA',false).fedTax === 0);
(() => {
  baseline(); set('grade','O-8'); set('yos','17'); chk('combat', true);
  const inZone = calcScenario(2000,'VA',false).fedTax;
  baseline(); set('grade','O-8'); set('yos','17');
  const home = calcScenario(2000,'VA',false).fedTax;
  ok('combat zone: senior officer capped, still owes some', inZone > 0);
  ok('combat zone: senior officer pays less than at home', inZone < home);
})();
(() => {
  // Traditional and Roth are separate elections that can run together.
  baseline(); set('tsp','5');  set('tspRoth','0'); const trad = calcScenario(2000,'VA',false);
  baseline(); set('tsp','0');  set('tspRoth','5'); const roth = calcScenario(2000,'VA',false);
  ok('traditional TSP lowers taxable income', trad.fedTax < roth.fedTax);
  ok('both TSP types deduct the same from take-home',
     Math.abs(trad.tspAmt - roth.tspAmt) < 0.01);
  ok('traditional is reported separately', trad.tspTrad > 0 && trad.tspRoth === 0);
  ok('roth is reported separately', roth.tspRoth > 0 && roth.tspTrad === 0);

  // Both at once — the case that was impossible before.
  baseline(); set('tsp','5'); set('tspRoth','5'); const both = calcScenario(2000,'VA',false);
  ok('both can be contributed together', both.tspTrad > 0 && both.tspRoth > 0);
  ok('combined deduction is the sum', Math.abs(both.tspAmt - (trad.tspAmt + roth.tspAmt)) < 0.01);
  // Adding Roth on top does not change tax: the traditional share is identical,
  // and Roth is deducted after tax.
  ok('adding roth does not change tax', Math.abs(both.fedTax - trad.fedTax) < 0.01);
  ok('roth-only is taxed more than traditional-only', roth.fedTax > both.fedTax);

  // Over-election must be scaled, not allowed to exceed basic pay.
  baseline(); set('tsp','80'); set('tspRoth','80'); const over = calcScenario(2000,'VA',false);
  ok('combined contribution cannot exceed basic pay', over.tspAmt <= over.base + 0.01);
  ok('the split is preserved when scaled', Math.abs(over.tspTrad - over.tspRoth) < 0.01);
  baseline();   // leave no state for the next group
})();

G('COLA is per scenario, every other special pay is not');
(() => {
  // Reported by a tester comparing a move out of a high-COLA area: her current
  // CONUS COLA followed her to the new station. COLA is paid for where you are,
  // so carrying it across is the one error the compare view cannot afford.
  // eq() compares numerically — use ok() for strings. This exact slip has now
  // cost two debugging rounds on this project.
  const perScn = SPECIALS.filter(s => s[4]).map(s => s[0]);
  ok('exactly the two COLA rows are per-scenario (' + perScn.join(',') + ')',
     perScn.join(',') === 'conuscola,oconuscola');

  baseline(); chk('sp_conuscola', true);
  set('spamt_conuscola', '400'); set('spamtB_conuscola', '0');
  const a = calcScenario(1800, 'TX', false, 'A');
  const b = calcScenario(1800, 'TX', false, 'B');
  eq('scenario A uses the current-station amount', a.gross - b.gross, 400, 0.01);
  ok('scenario B drops a COLA that does not exist there',
     !b.spList.some(([l]) => /COLA/i.test(l)));

  // Zero in B must mean zero, not "fall back to A" — that was the bug.
  set('spamtB_conuscola', '150');
  const b2 = calcScenario(1800, 'TX', false, 'B');
  eq('scenario B uses its own amount when given one', b2.gross - a.gross, -250, 0.01);

  // Defaulting matters: an omitted scenario argument must behave like A, or
  // every existing caller silently switches meaning.
  const noArg = calcScenario(1800, 'TX', false);
  eq('an omitted scenario argument behaves as A', noArg.gross, a.gross, 0.01);

  // Non-COLA pays must still follow the member across the move.
  baseline(); chk('sp_seapay', true); set('spamt_seapay', '500');
  const sa = calcScenario(1800, 'TX', false, 'A');
  const sb = calcScenario(1800, 'TX', false, 'B');
  eq('sea pay follows the member into scenario B', sb.gross, sa.gross, 0.01);

  // Taxability must survive the split: CONUS COLA taxable, OCONUS not.
  baseline(); chk('sp_oconuscola', true);
  set('spamt_oconuscola', '0'); set('spamtB_oconuscola', '600');
  const ob = calcScenario(1800, 'TX', false, 'B');
  const obNone = calcScenario(1800, 'TX', false, 'A');
  eq('OCONUS COLA reaches scenario B gross', ob.gross - obNone.gross, 600, 0.01);
  eq('and is still untaxed there', ob.fedTax, obNone.fedTax, 0.01);
  baseline();
})();

G('Extra federal withholding (W-4 Step 4c)');
(() => {
  // Reported by a tester with $300/mo of extra withholding: the estimate read
  // high by about that much and there was no field to put it in. It hides
  // inside the single FEDERAL TAXES line on the LES.
  baseline();
  const none = calcScenario(1800, 'TX', false);
  baseline(); set('addlFed','300');
  const extra = calcScenario(1800, 'TX', false);
  eq('extra withholding lands on federal tax', extra.fedTax - none.fedTax, 300, 0.01);
  eq('and comes straight off take-home', none.takeHome - extra.takeHome, 300, 0.01);
  // It is withholding, not liability: gross and FICA must not move.
  eq('gross is unchanged', extra.gross, none.gross, 0.01);
  eq('Social Security is unchanged', extra.ss, none.ss, 0.01);
  eq('Medicare is unchanged', extra.medi, none.medi, 0.01);
  eq('state tax is unchanged', extra.stateTax, none.stateTax, 0.01);
  // Texas has no income tax, so the line above cannot see this. Alabama and
  // Oregon deduct federal tax OWED; extra withholding must not reach them.
  ['AL','OR'].forEach(c => {
    baseline(); const a0 = calcScenario(1800, c, false);
    baseline(); set('addlFed','300'); const a3 = calcScenario(1800, c, false);
    eq(c + ': extra withholding does not change state tax', a3.stateTax, a0.stateTax, 0.01);
  });
  // Must not reduce taxable income — that would be modelling it as a deduction.
  baseline(); set('addlFed','300'); set('filing','mfj');
  const mfj = calcScenario(1800, 'TX', false);
  baseline(); set('filing','mfj');
  const mfjNone = calcScenario(1800, 'TX', false);
  eq('the bracket calculation is untouched by it', mfj.fedTax - mfjNone.fedTax, 300, 0.01);
  // Junk and negatives are clamped like every other money field.
  baseline(); set('addlFed','-500');
  eq('negative extra withholding clamps to 0', calcScenario(1800,'TX',false).fedTax, none.fedTax, 0.01);
  baseline(); set('addlFed','abc');
  eq('junk extra withholding clamps to 0', calcScenario(1800,'TX',false).fedTax, none.fedTax, 0.01);
  baseline();
})();

G('Child Tax Credit and other dependents (W-4 Step 3)');
(() => {
  // Literals, not CTC_PER_CHILD: 2026 Form W-4 Step 3(a) "$2,200" per child
  // under 17 (Rev. Proc. 2025-32 s.4.05) and Step 3(b) "$500" per other dependent.
  // Reported by a tester (O-5, head of household, Florida, two children under
  // 17): the estimate read high by exactly $367/mo.
  baseline(); set('grade','O-5'); set('yos','10'); set('filing','hoh');
  const none = calcScenario(2500, 'FL', false);
  set('kids','2');
  const two = calcScenario(2500, 'FL', false);
  eq('two children lower federal tax by $4,400/12', none.fedTax - two.fedTax, 4400/12, 0.01);
  eq('that is the $367/mo the tester found', Math.round(none.fedTax - two.fedTax), 367, 0);
  eq('and raise take-home by the same', two.takeHome - none.takeHome, 4400/12, 0.01);
  eq('gross is unchanged', two.gross, none.gross, 0.01);
  eq('Social Security is unchanged', two.ss, none.ss, 0.01);
  eq('Medicare is unchanged', two.medi, none.medi, 0.01);
  set('kids','0'); set('otherDeps','1');
  eq('one other dependent lowers it by $500/12', none.fedTax - calcScenario(2500,'FL',false).fedTax, 500/12, 0.01);

  // Withholding stops at zero: the refundable part comes with the tax return.
  baseline(); set('grade','E-1'); set('yos','0'); set('kids','10');
  eq('credit cannot push withholding below $0', calcScenario(1500,'TX',false).fedTax, 0, 0.001);
  set('addlFed','50');
  eq('extra W-4 withholding still applies on top', calcScenario(1500,'TX',false).fedTax, 50, 0.001);

  // Combat zone: pay already excluded, nothing for the credit to reduce.
  baseline(); set('kids','2'); chk('combat', true);
  eq('enlisted in a combat zone: still $0', calcScenario(1800,'TX',false).fedTax, 0, 0.001);

  // Phase-out: $50 per $1,000 or part over $200,000 single, $400,000 joint.
  baseline(); set('grade','O-10'); set('yos','20'); set('tsp','5');
  const hiNone = calcScenario(3000, 'TX', false);
  set('kids','2');
  const hiTwo = calcScenario(3000, 'TX', false);
  const income = hiTwo.base*12*0.95;
  ok('O-10 single is over the $200,000 line', income > 200000);
  const cut = Math.ceil((income-200000)/1000)*50;
  eq('single O-10: credit reduced by the phase-out', hiNone.fedTax - hiTwo.fedTax, (4400-cut)/12, 0.01);
  set('filing','mfj');
  const jNone = (set('kids','0'), calcScenario(3000,'TX',false));
  set('kids','2');
  eq('same pay filing jointly: full credit', jNone.fedTax - calcScenario(3000,'TX',false).fedTax, 4400/12, 0.01);

  // Junk input clamps like every other field; fractions round to whole people.
  baseline();
  const base0 = calcScenario(1800,'TX',false).fedTax;
  set('kids','-3'); eq('negative children clamp to 0', calcScenario(1800,'TX',false).fedTax, base0, 0.001);
  set('kids','abc'); eq('junk children clamp to 0', calcScenario(1800,'TX',false).fedTax, base0, 0.001);
  set('kids','0'); set('filing','single');
  baseline();
})();

G('Pre-tax pay debt');
(() => {
  // From a real O-3 LES: federal taxable wages = basic pay minus a 120.53 debt
  // for pay overpaid that year; Social Security was still on full basic pay.
  baseline(); set('grade','O-3'); set('yos','8'); set('tsp','0');
  const none = calcScenario(2500, 'VA', false);
  set('payDebt','120.53');
  const debt = calcScenario(2500, 'VA', false);
  eq('federal tax falls by the debt at the 22% rate', none.fedTax - debt.fedTax, 120.53*0.22, 0.01);
  eq('Social Security unchanged', debt.ss, none.ss, 0.001);
  eq('Medicare unchanged', debt.medi, none.medi, 0.001);
  ok('state tax falls too (VA taxes this pay)', debt.stateTax < none.stateTax);
  eq('take-home falls by the debt less the tax it saves',
     none.takeHome - debt.takeHome, 120.53 - (none.fedTax - debt.fedTax) - (none.stateTax - debt.stateTax), 0.01);
  eq('gross is unchanged', debt.gross, none.gross, 0.001);
  set('payDebt','-50'); eq('negative clamps to 0', calcScenario(2500,'VA',false).takeHome, none.takeHome, 0.001);
  baseline();
})();

G('Hostile fire and imminent danger pay (raised Oct 1, 2026)');
(() => {
  const sp = Object.fromEntries(SPECIALS.map(r => [r[0], r]));
  eq('HFP default $450 (war.gov, Oct 1 2026)', sp.hfp[2], 450, 0);
  eq('IDP default $275', sp.idp[2], 275, 0);
  // Never both: a crafted link with both checked counts HFP only.
  baseline(); chk('sp_hfp', true); set('spamt_hfp','450');
  const hfp = calcScenario(1800,'TX',false);
  chk('sp_idp', true); set('spamt_idp','275');
  const both = calcScenario(1800,'TX',false);
  eq('both checked: gross counts HFP only', both.gross, hfp.gross, 0.001);
  // Officer combat-zone cap = highest enlisted pay + HFP/IDP received.
  baseline(); set('grade','O-5'); set('yos','12'); chk('combat', true);
  const noHaz = calcScenario(2500,'TX',false);
  chk('sp_hfp', true); set('spamt_hfp','450');
  const withHfp = calcScenario(2500,'TX',false);
  eq('officer: HFP raises the excluded amount by exactly HFP (federal unchanged)', withHfp.fedTax, noHaz.fedTax, 0.01);
  baseline();
})();

G('Additional Medicare Tax is withheld over $200,000 for every filer');
(() => {
  baseline(); set('grade','O-10'); set('yos','17'); set('filing','mfj'); set('tsp','0');
  chk('sp_flight', true); set('spamt_flight','1000');
  const r = calcScenario(3000,'TX',false);
  const wages = (r.base + 1000)*12;
  ok('this case is over $200,000 of wages', wages > 200000);
  eq('married: 0.9% over $200,000 is withheld, as on the LES', r.medi, (r.base+1000)*0.0145 + (wages-200000)*0.009/12, 0.01);
  baseline();
})();

G('State tax engine (all 51 jurisdictions)');
(() => {
  const issues = [];
  Object.keys(STATES).forEach(c => {
    const s = STATES[c];
    if (!s.name) issues.push(c + ' has no name');
    if (s.none) { if (s.b || s.flat != null) issues.push(c + ' no-tax state has rates'); return; }
    if (!s.b && s.flat == null) issues.push(c + ' has neither brackets nor a flat rate');
    if (s.b) ['single','mfj'].forEach(f => {
      const br = s.b[f];
      if (!br || !br.length) return issues.push(c + ' missing ' + f + ' brackets');
      if (br[0][0] !== 0) issues.push(c + ' ' + f + ' first threshold is not 0');
      for (let i = 1; i < br.length; i++) {
        if (br[i][0] <= br[i-1][0]) issues.push(c + ' ' + f + ' thresholds not increasing');
        if (br[i][1] < br[i-1][1]) issues.push(c + ' ' + f + ' rates decrease');
      }
      br.forEach(b => { if (b[1] < 0 || b[1] > 0.15) issues.push(c + ' implausible rate ' + b[1]); });
    });
    if (s.flat != null && (s.flat <= 0 || s.flat > 0.15)) issues.push(c + ' implausible flat rate');
  });
  ok('state table structurally sound', issues.length === 0);
  if (issues.length) issues.slice(0, 8).forEach(i => console.log('        - ' + i));
})();
(() => {
  let bad = 0;
  Object.keys(STATES).forEach(c => ['single','mfj'].forEach(f => {
    let prev = -1;
    for (let inc = 0; inc <= 400000; inc += 5000) {
      const t = A.stateTaxAnnual(c, inc, f, 0);
      if (!Number.isFinite(t) || t < 0 || t < prev - 0.01) { bad++; break; }
      prev = t;
    }
  }));
  ok('state tax never decreases as income rises', bad === 0);
})();
ok('zero income -> zero state tax',
  Object.keys(STATES).every(c => A.stateTaxAnnual(c, 0, 'single', 0) === 0));
['AZ','AR','IL','IN','IA','KY','MI','MN','MO','MT','NM','ND','OK'].forEach(c => {
  baseline(); ok('exempt state ' + c + ' -> $0', calcScenario(2000, c, exemptDefault(c)).stateTax === 0);
});
['AK','FL','NV','NH','SD','TN','TX','WA','WY'].forEach(c => {
  baseline(); ok('no-income-tax state ' + c + ' -> $0', calcScenario(2000, c, exemptDefault(c)).stateTax === 0);
});
['AL','KS','LA','NE','NJ','WV','WI','CA','CT','ID','ME','NY','OH','OR','PA','VT','VA','MD','DC'].forEach(c => {
  baseline(); set('grade','O-3'); set('yos','6');
  ok('taxing state ' + c + ' -> > $0', calcScenario(2500, c, false).stateTax > 0);
});
baseline(); ok('exempt checkbox overrides to $0', calcScenario(2500,'CA',true).stateTax === 0);

G('State engine: dependents and head of household keys');
(() => {
  // A made-up state exercising every optional key, so the mechanics are
  // tested apart from any one state's figures.
  A.STATES.ZZ = { name:'Test', sd:[1000,2000], sdHoh:1500, persExempt:[100,200], persExemptHoh:150,
    depExempt:500, depCredit:(agi,fi,hoh)=> hoh ? 30 : 20,
    b:{ single:[[0,.10]], mfj:[[0,.05]], hoh:[[0,.08]] } };
  const t = (inc, f, d) => A.stateTaxAnnual('ZZ', inc, f, 0, d);
  eq('single, no dependents', t(10000,'single'), (10000-1100)*0.10, 0.001);
  eq('head of household uses its own deduction, exemption and brackets', t(10000,'hoh'), (10000-1650)*0.08, 0.001);
  eq('two dependents: exemption each, credit each', t(10000,'single',2), (10000-1100-1000)*0.10 - 40, 0.001);
  eq('per-dependent credit can depend on filing status', t(10000,'hoh',1), (10000-1650-500)*0.08 - 30, 0.001);
  eq('credits never push state tax below zero', t(1200,'single',5), 0, 0.001);
  eq('junk dependent count reads as none', t(10000,'single','abc'), t(10000,'single'), 0.001);
  // A state with no HoH keys treats HoH as single, as before.
  eq('no HoH keys: HoH equals single (VA)', A.stateTaxAnnual('VA',60000,'hoh',0), A.stateTaxAnnual('VA',60000,'single',0), 0.001);
  delete A.STATES.ZZ;
})();

G('State dependants and head of household: golden values (literals from each source)');
(() => {
  const T = (c, inc, f, d) => A.stateTaxAnnual(c, inc, f, 0, d);
  // KS 79-32,121: exemption 9,160 single / 18,320 joint, +2,320 each dependant
  // and +2,320 for head of household; HoH deduction 6,180 (79-32,119).
  eq('KS single $60,000', T('KS',60000,'single'), 23000*.052 + (60000-3605-9160-23000)*.0558, 0.01);
  eq('KS joint $90,000, 2 dependants', T('KS',90000,'mfj',2), 46000*.052 + (90000-8240-18320-4640-46000)*.0558, 0.01);
  eq('KS head of household $60,000, 1 dependant', T('KS',60000,'hoh',1), 23000*.052 + (60000-6180-11480-2320-23000)*.0558, 0.01);
  // MD 2026 MW507: $3,200 per exemption, single cut to 1,600 over $100,000.
  // single $60,000: taxable 60,000 - 3,350 - 3,200 = 53,450; state 2/3/4% on
  // the first 3,000 then 4.75%, plus the 3.2% local rate on the same base.
  eq('MD single $60,000 takes a $3,200 exemption', T('MD',60000,'single'),
     20+30+40 + (53450-3000)*.0475 + 53450*.032, 0.01);
  eq('MD exemption: single $110,000 is worth 1,600',
     T('MD',110000,'single') - T('MD',110000,'single',1), 1600*0.05 + 1600*0.032, 0.01);
  eq('MD exemption: head of household $110,000 keeps 3,200 per exemption',
     T('MD',110000,'hoh') - T('MD',110000,'hoh',1), 3200*0.0475 + 3200*0.032, 0.01);
  // GA HB 463: $5,000 per dependant at 4.99%.
  eq('GA: each dependant is $5,000 at 4.99%', T('GA',60000,'single') - T('GA',60000,'single',1), 5000*.0499, 0.01);
  // DE: $110 credit per dependant.
  eq('DE: $110 per dependant', T('DE',60000,'single') - T('DE',60000,'single',2), 220, 0.01);
  // AL: dependant exemption 1,000 / 500 / 300 by AGI, at 5%.
  eq('AL dependant at $45,000 AGI', T('AL',45000,'single') - T('AL',45000,'single',1), 1000*.05, 0.01);
  eq('AL dependant at $75,000 AGI', T('AL',75000,'single') - T('AL',75000,'single',1), 500*.05, 0.01);
  eq('AL dependant at $120,000 AGI', T('AL',120000,'single') - T('AL',120000,'single',1), 300*.05, 0.01);
  eq('AL head of family at $30,000: chart 3,985 + exemption 3,000',
     T('AL',30000,'hoh'), 500*.02 + 2500*.04 + (30000-3985-3000-3000)*.05, 0.01);
  // HI head of household: Schedule III, deduction 12,000, exemption 1,144.
  eq('HI head of household $60,000 (Schedule III: 1,289 + 6.8% over 36,000)',
     T('HI',60000,'hoh'), 1289 + (60000-12000-1144-36000)*.068, 1);
  // DC, LA, MA head-of-household deductions / exemption.
  eq('DC head of household deduction 24,150', T('DC',60000,'hoh'), T('DC',60000-24150+16100,'single'), 0.01);
  eq('LA head of household deduction 25,676', T('LA',60000,'hoh'), (60000-25676)*.03, 0.01);
  eq('MA head of household exemption 6,800, +1,000 a dependant', T('MA',60000,'hoh',1), (60000-6800-1000)*.05, 0.01);
})();

G('State dependants and head of household: second batch (literals from each source)');
(() => {
  const T = (c, inc, f, d, k) => A.stateTaxAnnual(c, inc, f, 0, d, k);
  // VA: $930 per exemption (was missing). Single $60,000: 60,000-8,750-930.
  eq('VA single $60,000 with the $930 exemption', T('VA',60000,'single'), 60+60+600 + (60000-8750-930-17000)*.0575, 0.01);
  eq('VA: each dependant is $930 at 5.75%', T('VA',60000,'single') - T('VA',60000,'single',1), 930*.0575, 0.01);
  eq('VA has no HoH status: HoH = single', T('VA',60000,'hoh'), T('VA',60000,'single'), 0.001);
  // WV: $2,000 per exemption (was missing).
  eq('WV single $60,000: 211+421.50+474 + 4.22% to 58,000', T('WV',60000,'single'), 211+421.5+474 + (58000-40000)*.0422, 0.01);
  // NE: $176 credit per exemption (2026 draft), was missing.
  eq('NE: each dependant is a $176 credit', T('NE',60000,'single') - T('NE',60000,'single',1), 176, 0.01);
  eq('NE head of household $60,000 (12,950 deduction; 189.42 + 3.51% over 7,700)',
     T('NE',60000,'hoh'), 189.42 + (39620-7700)*.0351 + (60000-12950-39620)*.0455 - 176, 0.05);
  // SC: SCIAD phase-out. Single $60,000: 15,000 x (1 - 20,000/55,000) = 9,545.45.
  eq('SC single $60,000 with the SCIAD phase-out', T('SC',60000,'single'), (60000-15000*(1-20000/55000))*.0521 - 966, 0.01);
  eq('SC single at $95,000 has no deduction left', T('SC',95000,'single'), 95000*.0521 - 966, 0.01);
  eq('SC head of household $60,000 keeps the full 22,500', T('SC',60000,'hoh'), (60000-22500)*.0521 - 966, 0.01);
  eq('SC: dependant $4,930', T('SC',60000,'single') - T('SC',60000,'single',1), 4930*.0521, 0.01);
  // NC child deduction: single $25,000 -> 2,500 a child; HoH $50,000 -> 2,000; joint $50,000 -> 2,500.
  eq('NC single $25,000, one child: $2,500', T('NC',25000,'single') - T('NC',25000,'single',1,1), 2500*.0399, 0.001);
  eq('NC HoH $50,000, two children: $2,000 each', T('NC',50000,'hoh') - T('NC',50000,'hoh',2,2), 4000*.0399, 0.001);
  eq('NC joint $50,000, one child: $2,500', T('NC',50000,'mfj') - T('NC',50000,'mfj',1,1), 2500*.0399, 0.001);
  eq('NC: an older dependant gets no child deduction', T('NC',50000,'single',1,0), T('NC',50000,'single'), 0.001);
  eq('NC single over $70,000: none', T('NC',80000,'single') - T('NC',80000,'single',1,1), 0, 0.001);
  eq('NC HoH deduction 19,125', T('NC',60000,'hoh'), (60000-19125)*.0399, 0.001);
  // CA: $491 dependant credit; HoH Schedule Z: 1,485.13 + 6% over 70,018.
  eq('CA: each dependant is a $491 credit', T('CA',60000,'single') - T('CA',60000,'single',1), 491, 0.01);
  eq('CA head of household $90,000 (deduction 11,800; Schedule Z)', T('CA',90000,'hoh'), 1485.13 + (90000-11800-70018)*.06 - 158, 0.05);
  // MS: HoH 3,400 + 8,000; dependants 1,500.
  eq('MS head of household $60,000, one dependant', T('MS',60000,'hoh',1), (60000-11400-1500-10000)*.04, 0.01);
  // NJ: dependants $1,500; HoH on Table B (joint rates).
  eq('NJ: HoH uses the joint table', T('NJ',60000,'hoh'), T('NJ',60000,'mfj') + 1000*.0245, 0.01);
  eq('NJ: each dependant $1,500', T('NJ',60000,'single') - T('NJ',60000,'single',1), 1500*.05525, 0.01);
  // RI: dependency exemption 5,250; HoH 16,800.
  eq('RI head of household $60,000, one dependant', T('RI',60000,'hoh',1), (60000-16800-5250-5250)*.0375, 0.01);
  // WI: HoH deduction at $40,000 = 18,030 - 22.515% x 19,880 = 13,554.02.
  eq('WI head of household $40,000 deduction (18,030 less 22.515%)', T('WI',40000,'hoh'),
     15110*.035 + (40000-(18030-.22515*19880)-700-15110)*.044, 0.01);
  eq('WI head of household above $58,827 follows the single scale', T('WI',80000,'hoh'), T('WI',80000,'single'), 0.01);
  eq('WI: each dependant $700', T('WI',40000,'single') - T('WI',40000,'single',1), 700*.044, 0.01);
})();

G('State dependants and head of household: third batch (literals from each source)');
(() => {
  const T = (c, inc, f, d, k) => A.stateTaxAnnual(c, inc, f, 0, d, k);
  // CT head of household $50,000: exemption 19,000 - 12,000 = 7,000 (over 38,000);
  // tax 320 + 4.5% x (43,000-16,000) = 1,535; Table E Code B .10 (46,000-74,000).
  eq('CT head of household $50,000 (TPG-211 Code B)', T('CT',50000,'hoh'), (320 + (43000-16000)*.045)*(1-.10), 0.01);
  // CT HoH $100,000: no exemption; 3,200 + 5.5% x 20,000 = 4,300; add-back 6 x 40 = 240; credit 0.
  eq('CT head of household $100,000 (Table C 2% add-back $240)', T('CT',100000,'hoh'), 3200 + 20000*.055 + 240, 0.01);
  eq('CT head of household $200,000 (Table D: 192,000-200,000 is $160)', T('CT',200000,'hoh'), 7600 + 40000*.06 + 400 + 160, 0.01);
  // ID head of household: joint zero band 9,622, federal HoH deduction 24,150.
  eq('ID head of household $60,000', T('ID',60000,'hoh'), (60000-24150-9622)*.053 - 155, 0.01);
  // NY head of household $60,000: deduction 11,200, one dependant 1,000; schedule 879 + 5.40% over 20,900.
  eq('NY head of household $60,000, one dependant', T('NY',60000,'hoh',1), 879 + (60000-11200-1000-20900)*.054, 1.5);  // NY prints base tax to the dollar
  // OH: exemptions per person incl. dependants; $60,000 -> 2,150 each.
  eq('OH: each dependant is a $2,150 exemption at $60,000', T('OH',60000,'single') - T('OH',60000,'single',1), 2150*.0275, 0.01);
  // OR: $260 credit per dependant; HoH keeps it to $200,000; Chart J brackets.
  eq('OR: each dependant is a $260 credit', T('OR',60000,'single') - T('OR',60000,'single',1), 260, 0.01);
  eq('OR head of household above $100,000 keeps the $260 credit', T('OR',150000,'hoh') - T('OR',150000,'hoh',1), 260, 0.01);
  eq('OR single above $100,000 loses it', T('OR',150000,'single') - T('OR',150000,'single',1), 0, 0.01);
  // VT: dependant exemption 5,300; HoH 11,450 and Schedule Z.
  eq('VT head of household $60,000, one dependant', T('VT',60000,'hoh',1), (60000-11450-5300-5300)*.0335, 0.01);
  // ME head of household $60,000: 23,550 + 5,300 -> 31,150 taxable at 5.8%.
  eq('ME head of household $60,000', T('ME',60000,'hoh'), (60000-23550-5300)*.058, 0.01);
  eq('CO head of household takes the federal 24,150', T('CO',60000,'hoh'), (60000-24150)*.044, 0.01);
  // UT: credit .06 x (16,100 + 2,167 per dependant), phased 1.3% over 18,696.
  eq('UT single $30,000, two dependants', T('UT',30000,'single',2),
     30000*.0445 - Math.max(0, .06*(16100+2*2167) - .013*(30000-18696)), 0.01);
  eq('UT head of household $60,000', T('UT',60000,'hoh'),
     60000*.0445 - Math.max(0, .06*24150 - .013*(60000-28045)), 0.01);
})();

G('State tax: hand-computed golden values');
// Verified by hand against each state's published 2026 brackets and standard
// deduction, then cross-checked against the state's official published rates.
// Virginia: 2% to $3k, 3% to $5k, 5% to $17k, 5.75% above; SD $8,750 / $17,500;
// identical brackets for every filing status.
(() => {
  const vaSingle = 3000*0.02 + 2000*0.03 + 12000*0.05 + (60000-8750-930-17000)*0.0575;   // + $930 exemption
  eq('VA single $60,000', A.stateTaxAnnual('VA',60000,'single',0), vaSingle, 0.01);
  const vaJoint = 3000*0.02 + 2000*0.03 + 12000*0.05 + (90000-17500-1860-17000)*0.0575;  // + 2 x $930
  eq('VA married $90,000', A.stateTaxAnnual('VA',90000,'mfj',0), vaJoint, 0.01);
  ok('VA brackets identical across filing statuses',
     JSON.stringify(STATES.VA.b.single) === JSON.stringify(STATES.VA.b.mfj));
  eq('NC single $60,000 (flat 3.99%, SD 12,750)',
     A.stateTaxAnnual('NC',60000,'single',0), (60000-12750)*0.0399, 0.01);
  /* GA: literals, not references. Writing this as (60000-SD)*rate reading from
     STATES would have passed with the stale 5.19% / 12,000 it previously held —
     which is exactly what happened until the Georgia DOR page was read in
     October 2026. Source: GA DOR "Important Tax Updates", HB 463. */
  eq('GA single $60,000 (flat 4.99%, SD 15,000 — GA DOR, HB 463)',
     A.stateTaxAnnual('GA',60000,'single',0), (60000-15000)*0.0499, 0.01);
  // MI: literal 5,900 per person, Treasury Form 446 (2026) — was 5,800.
  eq('MI single $60,000 (4.25%, exemption 5,900 — Form 446 2026)',
     A.stateTaxAnnual('MI',60000,'single',0), (60000-5900)*0.0425, 0.01);
  eq('GA married $90,000 (SD 30,000)',
     A.stateTaxAnnual('GA',90000,'mfj',0), (90000-30000)*0.0499, 0.01);
  ok('GA is not still on the 2025 rate', A.STATES.GA.flat === 0.0499);
  ok('GA is not still on the 2025 standard deduction',
     A.STATES.GA.sd[0] === 15000 && A.STATES.GA.sd[1] === 30000);

  /* SC 2026 (Act 110, signed 30 Mar 2026): two brackets replace three, and the
     federal-linked standard deduction becomes the SC Income Adjusted Deduction.
     SCDOR expresses the top band as "5.21% minus $966"; this checks that our
     bracket form reproduces that exactly rather than approximately. */
  // Brackets alone: the SCIAD now phases out with income, so test the rate
  // arithmetic on a copy with no deduction.
  A.STATES.SCB = Object.assign({}, A.STATES.SC, { sd:[0,0], sdPhase:null, depExempt:0 });
  eq('SC $30,000 taxable — SCDOR 1.99% band tops out at $597',
     A.stateTaxAnnual('SCB',30000,'single',0), 597, 0.01);
  eq('SC $80,000 taxable matches SCDOR "5.21% minus $966"',
     A.stateTaxAnnual('SCB',80000,'single',0), 80000*0.0521-966, 0.01);
  delete A.STATES.SCB;
  ok('SC is off the pre-2026 three-bracket table', A.STATES.SC.b.single.length === 2);

  /* WV 2026 (SB 392, Code 11-21-4j, retroactive to 1 Jan 2026). The Tax
     Division publishes tax at $60,000 as $1,950.50. That single figure pins all
     four lower rates at once — if any one is wrong, the total moves. */
  eq('WV $60,000 = $1,950.50 exactly (WV Tax Division)',
     A.stateTaxAnnual('WV',60000+2000,'single',0), 1950.50, 0.01);   // + the $2,000 exemption
  eq('WV $100,000 = 1,950.50 + 4.58% of the excess',
     A.stateTaxAnnual('WV',100000+2000,'single',0), 1950.50 + 40000*0.0458, 0.01);
  ok('WV is off the 2025 4.82% top rate', A.STATES.WV.b.single[4][1] === 0.0458);

  /* HI 2026: Act 46 steps the standard deduction every two years. We shipped
     4,400 / 8,800 — which DOTAX lists verbatim as the 2025 amounts — against an
     actual 8,000 / 16,000. Asserted as literals, and with an explicit check
     that we are not back on last year's figures. Source: tax.hawaii.gov/faq. */
  ok('HI standard deduction is the 2026 step, not 2025',
     A.STATES.HI.sd[0] === 8000 && A.STATES.HI.sd[1] === 16000);
  ok('HI is not still on the 2025 deduction',
     A.STATES.HI.sd[0] !== 4400 && A.STATES.HI.sd[1] !== 8800);
  // The deduction change alone must move a realistic Hawaii bill.
  ok('the HI deduction materially reduces tax vs the 2025 figure',
     A.stateTaxAnnual('HI',50000,'single',0) < (50000-4400)*0.076);

  // MD: the local add-on is the highest county rate, not an average. The state
  // note must not claim otherwise — that wording was wrong for a year.
  ok('MD note does not call the local rate an average',
     !/avg\./i.test(A.stateNote('MD')) && /highest county rate/i.test(A.stateNote('MD')));

  // CO verified Oct 2026: flat 4.40%, and because Colorado starts from federal
  // taxable income its deduction must track STD_DED rather than drift from it.
  ok('CO is on the verified 4.40% flat rate', A.STATES.CO.flat === 0.044);
  ok('CO deduction tracks the federal standard deduction',
     A.STATES.CO.sd[0] === STD_DED.single && A.STATES.CO.sd[1] === STD_DED.mfj);

  // LA verified Oct 2026: graduated brackets repealed, flat 3%.
  ok('LA is flat 3% with no surviving brackets',
     A.STATES.LA.flat === 0.03 && !A.STATES.LA.b);

  // AL brackets verified against ALDOR; the deduction is knowingly unresolved
  // (AGI-based chart), so this pins only what was actually confirmed.
  (() => {
    const s = A.STATES.AL.b.single, j = A.STATES.AL.b.mfj;
    ok('AL single brackets are 2% / 4% over 500 / 5% over 3,000 (ALDOR)',
       s[0][1] === 0.02 && s[1][0] === 500 && s[1][1] === 0.04 &&
       s[2][0] === 3000 && s[2][1] === 0.05);
    ok('AL joint brackets are 2% / 4% over 1,000 / 5% over 6,000 (ALDOR)',
       j[1][0] === 1000 && j[2][0] === 6000 && j[2][1] === 0.05);
    ok('AL still deducts federal income tax paid', A.STATES.AL.fedDeduct === true);
  })();

  /* KS verified Oct 2026. KDOR writes the joint upper band as "5.58% minus
     $175". That $175 is a continuity constant, not a deduction — this asserts
     our marginal form lands on KDOR's figure, so anyone tempted to also
     subtract 175 will see the test fail. */
  eq('KS joint at $46,000 matches KDOR both ways (5.58% minus $175)',
     A.stateTaxAnnual('KS',46000+8240+18320,'mfj',0), 46000*0.0558-175, 1);  // + the 18,320 joint exemption
  eq('KS joint at $46,000 equals the lower band exactly',
     A.stateTaxAnnual('KS',46000+8240+18320,'mfj',0), 46000*0.052, 1);
  ok('KS deduction is the enacted 2025/26 figure, not the unenacted HB 2629',
     A.STATES.KS.sd[0] === 3605 && A.STATES.KS.sd[1] === 8240);

  /* MS verified Oct 2026: 0% on the first 10,000, 4% above (MSDOR General
     Information). Note MSDOR's own FAQ page still shows the 2025 rate of 4.4%. */
  ok('MS taxes the first $10,000 at zero',
     A.stateTaxAnnual('MS',10000+8300,'single',0) === 0);
  eq('MS excess over $10,000 is taxed at 4%',
     A.stateTaxAnnual('MS',50000+8300,'single',0), (50000-10000)*0.04, 0.01);
  ok('MS is off the 2025 rate of 4.4%', A.STATES.MS.b.single[1][1] === 0.04);
  // The sd here is exemption + standard deduction combined; guard the combination.
  ok('MS sd combines the $6,000/$12,000 exemption with the $2,300/$4,600 deduction',
     A.STATES.MS.sd[0] === 6000+2300 && A.STATES.MS.sd[1] === 12000+4600);

  // NC verified Oct 2026: S.L. 2023-134 rate, G.S. 105-153.5 deduction. Literals.
  ok('NC is flat 3.99% for 2026, not the 2025 4.25%', A.STATES.NC.flat === 0.0399);
  ok('NC deduction is 12,750 / 25,500 (G.S. 105-153.5)',
     A.STATES.NC.sd[0] === 12750 && A.STATES.NC.sd[1] === 25500);

  /* NE verified Oct 2026 against NDOR's own 2026 Nebraska Tax Table. These are
     NDOR's printed figures, not ours recomputed — the table rounds to the
     dollar, so tolerance is $1. stateTaxAnnual subtracts the deduction itself,
     so each call adds it back to land on the stated taxable income. The tax
     table "calculates tax to the midpoint of the bracket", hence 4,310 and 8,310.
     The table is tax BEFORE the personal exemption credit, so these use a copy
     of NE without it. */
  A.STATES.NEB = Object.assign({}, A.STATES.NE, { credit:null, depCredit:0 });
  eq('NE single, $79,860 taxable = NDOR worksheet $3,333',
     A.stateTaxAnnual('NEB', 79860+8850, 'single', 0), 3333, 1);
  eq('NE joint, $79,860 taxable = NDOR worksheet $3,032',
     A.stateTaxAnnual('NEB', 79860+17700, 'mfj', 0), 3032, 1);
  eq('NE single row 4,260-4,360 = NDOR $108 (crosses the 2.46/3.51 break)',
     A.stateTaxAnnual('NEB', 4310+8850, 'single', 0), 108, 1);
  eq('NE joint row 8,260-8,360 = NDOR $205 (crosses the joint break)',
     A.stateTaxAnnual('NEB', 8310+17700, 'mfj', 0), 205, 1);
  delete A.STATES.NEB;
  // Guard against applying NDOR's *2027* figures, which appear on a form dated
  // Sept 2026 and were once presented as 2026 by a search summary.
  ok('NE is not carrying the 2027 deduction (9,100 / 18,200)',
     A.STATES.NE.sd[0] !== 9100 && A.STATES.NE.sd[1] !== 18200);
  ok('NE is not carrying the 2027 top rate (3.99%)',
     A.STATES.NE.b.single[A.STATES.NE.b.single.length-1][1] === 0.0455);

  /* WI verified Oct 2026 against WI DOR 2026 Form 1-ES Instructions.
     The deduction is a sliding scale; until now the app gave everyone the
     maximum, under-taxing more as grade rose. Every number below is a DOR
     schedule value typed in as a literal — 528.85 and 2,149.81 and 2,866.09 are
     DOR's own printed cumulative tax, not something recomputed from STATES. */
  (() => {
    // Below the phase-out threshold: full 13,960 plus the $700 exemption.
    eq('WI single $18,000 — full deduction + $700 exemption',
       A.stateTaxAnnual('WI', 18000, 'single', 0), (18000 - 13960 - 700) * 0.035, 0.01);

    // Inside the phase-out: 13,960 less 12% of income over 20,120.
    const sdS50 = 13960 - 0.12 * (50000 - 20120) + 700;
    eq('WI single $50,000 — deduction phases down 12% over $20,120',
       A.stateTaxAnnual('WI', 50000, 'single', 0),
       528.85 + (50000 - sdS50 - 15110) * 0.044, 0.01);

    // Past the zero point (136,453): only the exemption is left. Uses DOR's
    // printed 2,149.81 at 51,950, so this also pins the lower two brackets.
    eq('WI single $150,000 — deduction fully phased out, DOR anchor 2,149.81',
       A.stateTaxAnnual('WI', 150000, 'single', 0),
       2149.81 + (150000 - 700 - 51950) * 0.053, 0.01);

    // Joint: 25,840 less 19.778% over 29,040; $1,400 exemptions; DOR 2,866.09.
    const sdJ90 = 25840 - 0.19778 * (90000 - 29040) + 1400;
    eq('WI joint $90,000 — 19.778% phase-out, DOR anchor 2,866.09',
       A.stateTaxAnnual('WI', 90000, 'mfj', 0),
       2866.09 + (90000 - sdJ90 - 69260) * 0.053, 0.01);

    // The regression this replaces: applying the maximum deduction to everyone.
    const flatMaxOld = 528.85 + 1620.96 + (100000 - 13960 - 51950) * 0.053;
    ok('WI $100,000 single is taxed MORE than the old flat-maximum model',
       A.stateTaxAnnual('WI', 100000, 'single', 0) > flatMaxOld + 300);

    // Phase-out must stop at zero, not go negative and *add* taxable income.
    // At $400,000 the deduction is gone and only the $700 exemption remains;
    // anchored on DOR's printed 17,030.62 at 332,720. A negative deduction
    // would push this figure up, so the equality fails if the clamp breaks.
    eq('WI single $400,000 — deduction floors at zero, DOR anchor 17,030.62',
       A.stateTaxAnnual('WI', 400000, 'single', 0),
       17030.62 + (400000 - 700 - 332720) * 0.0765, 0.01);
  })();

  /* UT — had no test at all until Oct 2026, and was a year stale. SB 60 (2026
     Ch. 250) set 4.45%, retrospective to 1 Jan; confirmed by Utah Code 59-10-104
     and Tax Commission Pub 14 (Rev. 4/26). Literals, not STATES lookups. */
  ok('UT is on the 2026 rate of 4.45%, not 4.5%', A.STATES.UT.flat === 0.0445);
  eq('UT single $50,000 — 4.45% less the phased taxpayer credit',
     A.stateTaxAnnual('UT', 50000, 'single', 0),
     50000 * 0.0445 - (966 - 0.013 * (50000 - 18696)), 0.01);
  // 2026 TC-40 instructions line 15 (draft 10/20/26): 18,696 / 37,392.
  ok('UT credit phase-out starts at the 2026 thresholds',
     A.STATES.UT.creditPhase.threshold[0] === 18696 && A.STATES.UT.creditPhase.threshold[1] === 37392);
  // The taxpayer credit is 6% of the federal standard deduction (no dependants),
  // so it must move with STD_DED rather than being maintained by hand.
  ok('UT credit tracks 6% of the federal standard deduction',
     A.STATES.UT.credit[0] === Math.round(0.06 * STD_DED.single) &&
     A.STATES.UT.credit[1] === Math.round(0.06 * STD_DED.mfj));

  /* NJ verified Oct 2026. NJ prints each band as "rate minus a constant"; using
     those printed constants as literals checks every lower bracket at once,
     because the constant only holds if everything beneath it is right. The
     fifth band is 5.525% — we held 5.53%, which these would have caught. +1,000
     / +2,000 adds back the personal exemption that stateTaxAnnual subtracts. */
  eq('NJ single $50,000 taxable = .05525 x 50,000 - 1,492.50 (NJ schedule)',
     A.stateTaxAnnual('NJ', 50000+1000, 'single', 0), 0.05525*50000 - 1492.50, 0.01);
  eq('NJ joint $100,000 taxable = .05525 x 100,000 - 2,775 (NJ schedule)',
     A.stateTaxAnnual('NJ', 100000+2000, 'mfj', 0), 0.05525*100000 - 2775, 0.01);

  /* RI verified Oct 2026 against Division of Taxation ADV 2025-22. Income is
     chosen so taxable income lands exactly on DOR's bracket edges, then checked
     against DOR's own printed base tax. Each call adds back the deduction AND the
     $5,250-per-person exemption that was missing — so these fail if either one
     is dropped again. */
  eq('RI single, taxable exactly $82,050 = DOR base tax $3,076.88',
     A.stateTaxAnnual('RI', 82050 + 11200 + 5250, 'single', 0), 3076.88, 0.01);
  eq('RI joint, taxable exactly $186,450 = DOR base tax $8,035.88',
     A.stateTaxAnnual('RI', 186450 + 22400 + 10500, 'mfj', 0), 8035.88, 0.01);
  ok('RI carries the 2026 $5,250 personal exemption',
     A.STATES.RI.persExempt && A.STATES.RI.persExempt[0] === 5250 &&
     A.STATES.RI.persExempt[1] === 10500);

  /* DE verified Oct 2026: brackets per DOR PIT FAQ, $110-per-person credit per
     PIT-RES instructions ("MFJ ... no dependents, enter $220"). Bracket sums are
     written out band by band so the arithmetic is visible, then the credit is
     taken off — these fail if the credit is dropped again. */
  eq('DE single $50,000 — brackets less the $110 personal credit',
     A.stateTaxAnnual('DE', 50000, 'single', 0),
     (3000*0.022 + 5000*0.039 + 10000*0.048 + 5000*0.052 + (46750-25000)*0.0555) - 110, 0.01);
  eq('DE joint $90,000 — brackets less the $220 personal credit',
     A.stateTaxAnnual('DE', 90000, 'mfj', 0),
     (3000*0.022 + 5000*0.039 + 10000*0.048 + 5000*0.052 + 35000*0.0555 + (83500-60000)*0.066) - 220, 0.01);
  ok('DE credit is non-refundable — cannot push tax below zero',
     A.stateTaxAnnual('DE', 4000, 'single', 0) === 0);

  /* DC brackets verified Oct 2026 against OTR's printed base taxes. Income is
     chosen to land taxable income exactly on each bracket edge. Only the
     BRACKETS are asserted here — DC's deduction is knowingly unverified (it
     assumes federal conformity) and these adds-back would need to change with it. */
  eq('DC taxable exactly $60,000 = OTR base tax $3,500',
     A.stateTaxAnnual('DC', 60000 + 16100, 'single', 0), 3500, 0.01);
  eq('DC taxable exactly $250,000 = OTR base tax $19,650',
     A.stateTaxAnnual('DC', 250000 + 16100, 'single', 0), 19650, 0.01);

  /* CA verified Nov 2026 against FTB "2026 Indexing" (13 Oct 2026). Income
     lands taxable income exactly on a Schedule X / Y edge, so the expected
     value is FTB's own printed base tax, less the 2026 personal exemption
     credit — these fail if the brackets go stale or the credit is dropped. */
  eq('CA single, taxable exactly $75,197 = FTB base $3,310.88 less $158 credit',
     A.stateTaxAnnual('CA', 75197 + 5900, 'single', 0), 3310.88 - 158, 0.01);
  eq('CA joint, taxable exactly $150,394 = FTB base $6,621.76 less $316 credit',
     A.stateTaxAnnual('CA', 150394 + 11800, 'mfj', 0), 6621.76 - 316, 0.01);

  /* NY verified Nov 2026 against IT-2105-I (2026). Below $107,650 NYAGI the
     rate table applies as printed ($1 tolerance: NY rounds its cumulative
     amounts to the dollar). Above it, the worksheet recaptures the lower
     brackets: line 3 = taxable x 5.40%, line 4 = table tax, the difference is
     phased in by (NYAGI - 107,650) / 50,000. */
  eq('NY single, taxable exactly $80,650 = IT-2105-I base $4,191',
     A.stateTaxAnnual('NY', 80650 + 8000, 'single', 0), 4191, 1);
  eq('NY joint, taxable $161,550 with NYAGI over $157,650 = flat 5.40% (fully recaptured)',
     A.stateTaxAnnual('NY', 161550 + 16050, 'mfj', 0), 161550 * 0.054, 0.01);
  (() => {
    const agi = 140000, ti = agi - 16050;
    const table = 1174 + (ti - 27900) * 0.054;
    const worksheet = table + (ti * 0.054 - table) * ((agi - 107650) / 50000);
    eq('NY joint, NYAGI $140,000 — partly recaptured per the worksheet',
       A.stateTaxAnnual('NY', agi, 'mfj', 0), worksheet, 1);
  })();
  ok('NY is graduated, not the old flat 5.5%', !A.STATES.NY.flat && A.STATES.NY.b);

  /* CT verified Nov 2026 against DRS TPG-211 (2026, "unchanged from 2025"),
     Tables A-E. Each case is worked by hand from the printed tables:
     exemption (A) -> bracket tax (B) + add-back (C) + recapture (D), then
     reduced by the personal credit decimal (E). */
  eq('CT single $35,000 — exemption 10,000 (A), $875 tax, less 10% credit (E)',
     A.stateTaxAnnual('CT', 35000, 'single', 0), (200 + 0.045*15000) * 0.90, 0.01);
  eq('CT single $50,000 — no exemption left, $2,000 tax, less 10% credit',
     A.stateTaxAnnual('CT', 50000, 'single', 0), 2000 * 0.90, 0.01);
  eq('CT joint $90,000 — $3,550 tax, less 10% credit',
     A.stateTaxAnnual('CT', 90000, 'mfj', 0), (400 + 0.045*70000) * 0.90, 0.01);
  eq('CT single $120,000 — $5,950 + $250 add-back (C) + $75 recapture (D), no credit',
     A.stateTaxAnnual('CT', 120000, 'single', 0), 4750 + 0.06*20000 + 250 + 75, 0.01);

  /* OH verified Nov 2026 against ORC 5747.02(A)(3)(c): $332 plus 2.75% over
     $26,050, after the per-person exemption (TY2025 amounts until 2026's are
     published) and the $20 credit below $30,000. */
  eq('OH single $50,000 — exemption 2,150, then $332 + 2.75% over $26,050',
     A.stateTaxAnnual('OH', 50000, 'single', 0), 332 + 0.0275*(50000-2150-26050), 0.01);
  eq('OH single $28,000 — under $26,050 after the exemption: no tax',
     A.stateTaxAnnual('OH', 28000, 'single', 0), 0, 0.01);
  eq('OH single $30,000 — just over: $332 step, less the $20 credit',
     A.stateTaxAnnual('OH', 30000, 'single', 0), 332 + 0.0275*(30000-2400-26050) - 20, 0.01);
  eq('OH joint $90,000 — two exemptions of 1,900',
     A.stateTaxAnnual('OH', 90000, 'mfj', 0), 332 + 0.0275*(90000-3800-26050), 0.01);

  /* OR verified Nov 2026 (2026 OR-Estimate). Base $678 + 8.75% over $11,400
     is DOR's printed Chart S row ($1 tolerance — DOR rounds the base). */
  eq('OR single $60,000, $5,000 federal tax — both subtractions, less $260 credit',
     A.stateTaxAnnual('OR', 60000, 'single', 5000),
     678 + 0.0875*(60000 - 2900 - 5000 - 6000 - 11400) - 260, 1);
  eq('OR single $132,000, $20,000 federal tax — subtraction cut to 60% of $8,750, no credit',
     A.stateTaxAnnual('OR', 132000, 'single', 20000),
     678 + 0.0875*(132000 - 2900 - 8750*0.6 - 6000 - 11400), 1);
  ok('OR federal tax subtraction is gone at $145,000',
     A.stateTaxAnnual('OR', 145000, 'single', 20000) === A.stateTaxAnnual('OR', 145000, 'single', 0));

  /* ID verified Nov 2026: 5.3% over the zero band (TY2025 4,811 until 2026 is
     published), federal deduction, less the $155 grocery credit. */
  eq('ID single $60,000', A.stateTaxAnnual('ID', 60000, 'single', 0),
     (60000 - 16100 - 4811) * 0.053 - 155, 0.01);

  /* ME verified Nov 2026: deduction 15,700 (36 MRSA 5124-C), exemption 5,300,
     MRS base tax $1,589 at $27,400 ($1 tolerance). */
  eq('ME single $60,000 — $15,700 deduction and $5,300 exemption',
     A.stateTaxAnnual('ME', 60000, 'single', 0), 1589 + 0.0675*(60000-15700-5300-27400), 1);
  eq('ME single $120,000 — deduction phased down above $102,250',
     A.stateTaxAnnual('ME', 120000, 'single', 0),
     4117 + 0.0715*(120000 - (15700 - 15700*(120000-102250)/75000) - 5300 - 64850), 1);

  /* VT verified Nov 2026: 2026 preliminary brackets, TY2025 deduction and the
     $5,300 personal exemption that was missing. */
  eq('VT single $60,000 — deduction and exemption, all at 3.35%',
     A.stateTaxAnnual('VT', 60000, 'single', 0), (60000 - 7650 - 5300) * 0.0335, 0.01);

  /* HI brackets confirmed Nov 2026 against HRS 235-51(c): taxable income lands
     exactly on 48,000, where the statute prints a base of $2,539 ($1 tolerance,
     printed to the dollar). The add-back includes the $1,144 exemption, so this
     fails if it is dropped again. */
  eq('HI single, taxable exactly $48,000 = HRS 235-51 base $2,539',
     A.stateTaxAnnual('HI', 48000 + 8000 + 1144, 'single', 0), 2539, 1);
  /* AL Nov 2026: Standard Deduction Chart (40-18-15(b)(4)) plus the personal
     exemption (40-18-19), worked by hand. */
  eq('AL single $60,000, $6,000 federal tax — chart floor 2,500 + exemption 1,500',
     A.stateTaxAnnual('AL', 60000, 'single', 6000), 500*0.02 + 2500*0.04 + (50000-3000)*0.05, 0.01);
  eq('AL joint $25,000 — full chart 8,500 + exemption 3,000',
     A.stateTaxAnnual('AL', 25000, 'mfj', 0), 1000*0.02 + 5000*0.04 + (13500-6000)*0.05, 0.01);
  /* LA Nov 2026: RIB 26-019, deduction 12,838 / 25,676. */
  eq('LA single $60,000 — 3% after the 2026 indexed deduction',
     A.stateTaxAnnual('LA', 60000, 'single', 0), (60000-12838)*0.03, 0.01);
  /* LA's exclusion for service outside the state is capped at $50,000
     (R.S. 47:293(9)(e)): the box must lower the tax, not erase it, for a
     member paid more than the cap. */
  (() => {
    baseline(); set('grade','O-5'); set('yos','14');
    const taxed = calcScenario(2500, 'LA', false).stateTax;
    const excluded = calcScenario(2500, 'LA', true).stateTax;
    ok('LA box applies a capped exclusion, not a full exemption (O-5)',
       excluded > 0 && excluded < taxed);
    eq('LA exclusion removes exactly $50,000 of pay at 3%',
       (taxed - excluded) * 12, 50000 * 0.03, 0.01);
  })();

  /* Exempt-by-default states, Nov 2026 — rates used only when the box is
     unchecked. Worked by hand from each state's 2026 schedule. */
  eq('MN single $60,000 — 5.35% / 6.8% after the 15,300 deduction',
     A.stateTaxAnnual('MN', 60000, 'single', 0), 33310*0.0535 + (60000-15300-33310)*0.068, 0.01);
  eq('OK single $60,000 — 2026 brackets to 4.5%, deduction and $1,000 exemption',
     A.stateTaxAnnual('OK', 60000, 'single', 0), 1150*0.025 + 2300*0.035 + (60000-6350-1000-7200)*0.045, 0.01);
  eq('ND single $80,000 — 0% to 49,575, then 1.95%',
     A.stateTaxAnnual('ND', 80000, 'single', 0), (80000-16100-49575)*0.0195, 0.01);
  ok('IA is 3.8% for 2026', A.STATES.IA.flat === 0.038);
  ok('all twelve military-exempt states stay pre-checked',
     ['AZ','AR','IL','IN','IA','KY','MI','MN','MO','NM','ND','OK','MT'].every(c => A.STATES[c].exemptDefault));

  /* MT confirmed Nov 2026 against MCA 15-30-2103: 4.7% / 5.65% at 47,500. */
  eq('MT single $80,000 — 4.7% to $47,500, 5.65% above (was flat 5.9%)',
     A.stateTaxAnnual('MT', 80000, 'single', 0), 47500*0.047 + (80000-16100-47500)*0.0565, 0.01);

  // MA verified Oct 2026: flat 5.00%, $4,400 / $8,800 personal exemption.
  ok('MA is flat 5.00%', A.STATES.MA.flat === 0.05);
  eq('MA single $50,000 = 5% of income less the $4,400 exemption',
     A.stateTaxAnnual('MA', 50000, 'single', 0), (50000 - 4400) * 0.05, 0.01);
  // Maryland must exceed a same-rate state because it adds average local tax.
  ok('MD exceeds a comparable state (local tax applied)',
     A.stateTaxAnnual('MD',60000,'single',0) > A.stateTaxAnnual('NC',60000,'single',0));
  // Effective rates must stay in a believable band for real military incomes.
  let implausible = 0;
  Object.keys(STATES).forEach(c => {
    const rate = A.stateTaxAnnual(c, 60000, 'single', 6000) / 60000;
    if (rate < 0 || rate > 0.09) implausible++;
  });
  ok('all state effective rates plausible at $60k', implausible === 0);
})();

G('COLA, with the two kinds taxed differently');
(() => {
  const byKey = Object.fromEntries(SPECIALS.map(s => [s[0], s]));
  ok('CONUS COLA is offered', !!byKey.conuscola);
  ok('overseas COLA is offered', !!byKey.oconuscola);
  ok('CONUS COLA is taxable', byKey.conuscola[3] === true);
  ok('overseas COLA is not taxable', byKey.oconuscola[3] === false);
  ok('both default to zero — the rate varies by location and grade',
     byKey.conuscola[2] === 0 && byKey.oconuscola[2] === 0);

  // The tax treatment has to show up in the actual numbers, not just the flag.
  const amount = 400;
  baseline(); chk('sp_conuscola', true); set('spamt_conuscola', String(amount));
  const conus = calcScenario(1800, 'NC', false);
  baseline(); chk('sp_oconuscola', true); set('spamt_oconuscola', String(amount));
  const oconus = calcScenario(1800, 'NC', false);
  baseline();
  const plain = calcScenario(1800, 'NC', false);

  eq('CONUS COLA raises gross', conus.gross, plain.gross + amount, 0.01);
  eq('overseas COLA raises gross too', oconus.gross, plain.gross + amount, 0.01);
  ok('CONUS COLA is taxed', conus.fedTax > plain.fedTax);
  eq('overseas COLA is not taxed', oconus.fedTax, plain.fedTax, 0.01);
  ok('so the same amount overseas keeps more', oconus.takeHome > conus.takeHome);
  // FICA follows the same taxable/non-taxable split
  ok('CONUS COLA is subject to FICA', conus.ss > plain.ss);
  eq('overseas COLA is not', oconus.ss, plain.ss, 0.01);
  baseline();
})();

G('SGLI premiums follow the published VA formula');
(() => {
  // VA rate from 1 Jul 2025: $0.05 per $1,000 of cover, plus $1.00 TSGLI.
  // Both halves were wrong before: the old $0.06 rate, and a TSGLI add-on that
  // was $1.00 on the top tier and $2.50 on every other one.
  const RATE = 0.05, TSGLI = 1.00;
  const block = html.match(/<select id="sgli">([\s\S]*?)<\/select>/);
  ok('SGLI options are present', !!block);
  const opts = [...block[1].matchAll(/<option value="([\d.]+)">\$?([\d,]+)/g)]
    .map(m => ({ premium: parseFloat(m[1]), cover: parseInt(m[2].replace(/,/g, ''), 10) }));
  ok('all cover tiers listed', opts.length >= 5);
  let wrong = 0;
  opts.forEach(o => {
    if (!o.cover) return;                       // the "Declined" row
    const expect = +(o.cover / 1000 * RATE + TSGLI).toFixed(2);
    if (Math.abs(o.premium - expect) > 0.005) {
      wrong++;
      console.log('        $' + o.cover.toLocaleString() + ' listed at $' +
                  o.premium.toFixed(2) + ', formula gives $' + expect.toFixed(2));
    }
  });
  ok('every premium matches rate x cover + TSGLI', wrong === 0);
  ok('max cover is $26.00', opts.some(o => o.cover === 500000 && Math.abs(o.premium - 26) < 0.005));
  ok('declining SGLI costs nothing', /value="0">\s*Declined/.test(block[1]));
  ok('the rate and its source are stated in the UI',
     /0\.05 per \$1,000/.test(html) && /TSGLI/.test(html));
  ok('tells the member where to find it on the LES', /on your LES/i.test(html));
})();

G('Currency formatting and BAH ceiling');
(() => {
  // Take-home can legitimately go negative when deductions exceed pay; it must
  // read as −$1,234 rather than the malformed $-1,234.
  // note: this suite's eq() compares numbers with a tolerance, so string
  // assertions have to go through ok()
  ok('negative amounts use a leading minus', A.money(-1234) === '−$1,234');
  ok('positive amounts are unchanged', A.money(1234) === '$1,234');
  ok('zero has no sign', A.money(0) === '$0');
  ok('cents formatter signs negatives too', /^−\$/.test(A.money2(-31)));
  // A mistyped BAH must not produce a billion-dollar paycheck.
  ok('BAH ceiling is defined and generous', A.BAH_MAX >= 20000);
  const highest = Math.max(...Object.keys(BAH_W).map(m => Math.max(...BAH_W[m])));
  ok('ceiling sits well above the highest published rate', A.BAH_MAX > highest * 2);
})();

G('Special and incentive pays');
(() => {
  let bad = 0;
  SPECIALS.forEach(s => {
    const key = s[0], taxable = s[3];
    baseline(); const before = calcScenario(1800,'TX',true);
    baseline(); chk('sp_' + key, true); set('spamt_' + key, '500');
    const after = calcScenario(1800,'TX',true);
    if (Math.abs((after.gross - before.gross) - 500) > 0.01) bad++;
    if (taxable && !(after.fedTax > before.fedTax)) bad++;
    if (!taxable && Math.abs(after.fedTax - before.fedTax) > 0.01) bad++;
  });
  ok('all ' + SPECIALS.length + ' special pays behave correctly', bad === 0);
})();
/* Every default is now checked against DoD FMR Vol 7A and asserted here with
   its citation. Three of the eleven were wrong when audited: career sea pay was
   805 (above the statutory ceiling), submarine duty was 175 (a near-bottom
   cell), and SDAP was 450 (the pre-2017 ceiling). The first two each appear in
   the other pay's published table, which looks like cross-contamination. */
(() => {
  const CITED = {
    seapay:   [750,  'FMR 7A Ch 18 para 4.1 — statutory ceiling and Navy table max'],
    flight:   [1000, 'FMR 7A Ch 22 Tables 22-6/22-8/22-9 — AvIP ceiling'],
    hfp:      [450,  'ASW(M&RA) memo eff. Oct 1 2026 (war.gov): HFP "full monthly rate of $450"'],
    idp:      [275,  'same memo: IDP "$275 from $225 monthly"'],
    hdip:     [150,  'FMR 7A Ch 24 paras 4.3, 5.2, 6.2, 7.3'],
    jump:     [150,  'FMR 7A Ch 24 para 3.3.1 static line'],
    halo:     [225,  'FMR 7A Ch 24 para 3.3.2 military freefall'],
    dive:     [340,  'FMR 7A Ch 11 Tables 11-2/11-4 Master Diver — NOT the $240 plain HDIP cap'],
    sub:      [950,  'FMR 7A Ch 23 Table 23-1 — O-5/O-6 over 18, top cell'],
    hardship: [150,  'FMR 7A Ch 17 para 2.2.3 and Table 17-1 — HDP-L / HDP-M'],
    sdap:     [750,  'FMR 7A Ch 8 para 2.4.2'],
    fsa:      [250,  'FMR 7A Ch 27 para 2.3.2']
  };
  // Every non-COLA, non-custom row must be cited. This is what stops a new pay
  // being added with an uncited default, which is how the first three got in.
  const uncited = SPECIALS
    .filter(s => s[2] > 0 && !CITED[s[0]])
    .map(s => s[0]);
  ok('no special pay carries an uncited non-zero default (' + (uncited.join(',') || 'none') + ')',
     uncited.length === 0);
  Object.keys(CITED).forEach(key => {
    const row = SPECIALS.find(s => s[0] === key);
    ok('special pay "' + key + '" exists', !!row);
    if (row) eq(key + ' default (' + CITED[key][1] + ')', row[2], CITED[key][0], 0);
  });
  // Career sea pay cannot legally exceed its ceiling, whatever a later edit says.
  ok('career sea pay is at or under the $750 statutory ceiling',
     SPECIALS.find(s => s[0] === 'seapay')[2] <= 750);
  // Submarine duty pay cannot legally exceed $1,000 (FMR 7A Ch 23 para 2.3).
  ok('submarine duty pay is at or under the $1,000 statutory ceiling',
     SPECIALS.find(s => s[0] === 'sub')[2] <= 1000);
})();

G('Input hardening');
baseline(); set('other','1,500');   eq('"1,500" parses to 1500', calcScenario(1800,'NC',false).other, 1500);
baseline(); set('other','$200');    eq('"$200" parses to 200',   calcScenario(1800,'NC',false).other, 200);
baseline(); set('other','1,234,567'); eq('"1,234,567" parses',   calcScenario(1800,'NC',false).other, 1234567);
baseline(); set('other','1500,50'); eq('European "1500,50"',     calcScenario(1800,'NC',false).other, 1500.5);
baseline(); set('other','abc');     eq('junk text -> 0',         calcScenario(1800,'NC',false).other, 0);
baseline(); set('other','-999');    eq('negative deduction clamped to 0', calcScenario(1800,'NC',false).other, 0);
baseline(); set('tsp','-50');       eq('negative TSP clamped',   calcScenario(1800,'NC',false).tspAmt, 0);
baseline(); set('tsp','99999');
(() => { const x = calcScenario(1800,'NC',false); eq('TSP clamped to 100%', x.tspAmt, x.base); })();
baseline(); ok('negative BAH clamped', calcScenario(-5000,'NC',false).bah === 0);
baseline(); ok('NaN BAH clamped', calcScenario(NaN,'NC',false).bah === 0);
baseline(); set('filing','bogus');
ok('unknown filing status does not crash', Number.isFinite(calcScenario(1800,'NC',false).takeHome));
baseline(); set('yos','999');
ok('out-of-range YOS does not crash', Number.isFinite(calcScenario(1800,'NC',false).takeHome));
baseline(); set('grade','ZZ-9');
ok('unknown grade does not crash', Number.isFinite(calcScenario(1800,'NC',false).takeHome));

G('Cross-product sweep');
(() => {
  let invalid = 0, n = 0;
  ['E-1','E-5','E-9','W-5','O-1','O-6','O-10'].forEach(g =>
    Object.keys(STATES).forEach(c =>
      ['single','mfj','hoh'].forEach(f => {
        baseline(); set('grade', g); set('yos','12'); set('filing', f);
        const x = calcScenario(2200, c, exemptDefault(c)); n++;
        if (!Number.isFinite(x.takeHome) || x.stateTax < 0 || x.fedTax < 0 ||
            x.medi < 0 || x.ss < 0 || x.effRate < 0 || x.effRate >= 1) invalid++;
      })));
  ok(n + ' grade x state x filing combinations all valid', invalid === 0);
})();

G('Security: output escaping');
ok('esc neutralises angle brackets', A.esc('<b>') === '&lt;b&gt;');
ok('esc neutralises quotes', !/["']/.test(A.esc('"\'')));
(() => {
  const b = boot();
  b.el('labelA').value = '<img src=x onerror=alert(1)>';
  b.api.calculate();
  const out = b.writes['results'] || '';
  ok('injected tag not rendered raw', out.indexOf('<img') === -1);
  ok('injected payload is escaped', out.indexOf('&lt;img') !== -1);
})();
(() => {
  const b = boot();
  b.el('labelB').value = '"><script>alert(1)</script>';
  b.api.calculate();
  const out = b.writes['results'] || '';
  ok('no script tag injected', out.indexOf('<script>') === -1);
})();

G('Share link');
(() => {
  const a = boot();
  a.el('stationA').value = 'CA038'; a.el('bahA').value = '3975';
  a.el('grade').value = 'O-3'; a.el('deps').value = 'no';
  a.el('tsp').value = '12'; a.el('labelA').value = 'San Diego';
  const qs = a.api.collectState();
  const b = boot({ query: '?' + qs });
  ok('station restored', b.el('stationA').value === 'CA038');
  ok('BAH restored', b.el('bahA').value === '3975');
  ok('grade restored', b.el('grade').value === 'O-3');
  ok('dependents restored', b.el('deps').value === 'no');
  ok('TSP restored', b.el('tsp').value === '12');
  ok('label restored', b.el('labelA').value === 'San Diego');
  ok('results render from a shared link', (b.writes['results'] || '').length > 200);
})();
(() => {
  const b = boot({ query: '?filing=evil&tsp=-99&yos=abc&grade=ZZ&other=-500&bahA=-1' });
  ok('tampered link does not crash', !b.error);
  ok('tampered link still renders', (b.writes['results'] || '').length > 150);
})();
(() => {
  const good = boot({ navigator: { clipboard: { writeText: () => Promise.resolve() } } });
  good.fire('shareBtn');
  const bad = boot({ navigator: {}, secure: false, execOk: false,
    location: { protocol: 'file:', origin: 'null', pathname: '/a/index.html',
                href: 'file:///a/index.html', search: '' }, replaceThrows: true });
  bad.fire('shareBtn');
  ok('file:// share does not crash', !bad.error);
  ok('file:// skips history.replaceState', bad.replaceThrew() === false);
  ok('file:// gives guidance, not a false success', bad.el('shareBtn').textContent !== 'Link copied!');
})();

G('Resilience: missing or corrupted bah-data.js');
// `usable` = whether at least one area still has a valid rate row. When none do,
// the dropdown must disable itself rather than sit there empty.
[['no data file', '', false],
 ['null tables', 'const MHA_NAMES={"CA038":"SAN DIEGO, CA"};const BAH_W=null;const BAH_WO=null;', false],
 ['wrong types', 'const MHA_NAMES="oops";const BAH_W={};const BAH_WO={};', false],
 ['empty tables', 'const MHA_NAMES={};const BAH_W={};const BAH_WO={};', false],
 ['rows not arrays', 'const MHA_NAMES={"CA038":"X"};const BAH_W={"CA038":"nope"};const BAH_WO={};', false],
 ['truncated rows', 'const MHA_NAMES={"CA038":"X"};const BAH_W={"CA038":[3975,3975]};const BAH_WO={};', true]
].forEach(([label, src, usable]) => {
  const b = boot({ dataSrc: src });
  ok('boots with ' + label, !b.error);
  if (b.error) { console.log('        -> ' + b.error); return; }
  let threw = null; try { b.api.calculate(); } catch (e) { threw = e.message; }
  ok('calculates with ' + label, !threw);
  ok('renders with ' + label, (b.writes['results'] || '').length > 150);
  let lv = null, le = null;
  try { lv = b.api.bahLookup('CA038'); } catch (e) { le = e.message; }
  ok('lookup safe with ' + label, !le && (lv === null || Number.isFinite(lv)));
  if (usable) {
    ok('dropdown usable with ' + label, b.el('stationA').disabled === false);
  } else {
    ok('dropdown disabled (not silently empty) with ' + label, b.el('stationA').disabled === true);
    ok('placeholder explains why with ' + label,
       /unavailable/i.test(b.el('stationA').options[0].textContent));
  }
});

G('Accessibility');
(() => {
  const b = boot(); b.api.calculate();
  ok('screen-reader status is populated', (b.el('srStatus').textContent || '').length > 10);
  ok('status names both scenarios', /Scenario A[\s\S]*Scenario B[\s\S]*Difference/.test(b.el('srStatus').textContent));
  const c = boot(); c.el('compareOn').checked = false; c.api.calculate();
  ok('single-scenario status', /Estimated take-home/.test(c.el('srStatus').textContent));
})();
(() => {
  const head = html.slice(0, html.indexOf('<script src'));
  // hidden inputs carry state, not user-facing controls, so they need no label
  const inputs = [...head.matchAll(/<(?:input|select)[^>]*id="([^"]+)"[^>]*>/g)]
    .filter(m => !/type="hidden"/.test(m[0])).map(m => m[1]);
  const labels = new Set([...head.matchAll(/for="([^"]+)"/g)].map(m => m[1]));
  ok('every static control has a label', inputs.every(i => labels.has(i)));
  ok('generated amount inputs have aria-label', /aria-label="'\+esc\(label\)/.test(html));
  ok('live region present', /aria-live="polite"/.test(html));
  ok('page declares a language', /<html[^>]*lang=/.test(html));
  ok('viewport meta present', /name="viewport"/.test(html));
})();

G('Direct embed is built from this page');
(() => {
  // embed.js is generated; a stale copy would ship last week's calculator to
  // bluestarfam.org while github.io shows this one.
  const { buildEmbed } = require('./build-embed.js');
  const built = fs.readFileSync(path.join(DIR, 'embed.js'), 'utf8');
  ok('embed.js is current (run: node build-embed.js)', built === buildEmbed(html));
  ok('embed.js looks up elements in its shadow root, not the document',
     /const ROOT = __shadow;/.test(built) && !/const ROOT = document;/.test(built));
})();

G('Deployment metadata');
ok('social preview tags present', /og:image/.test(html) && /twitter:card/.test(html));
ok('canonical URL present', /rel="canonical"/.test(html));
ok('favicon present', /rel="icon"/.test(html));
ok('print stylesheet present', /@media print/.test(html));

// ----------------------------------------------------------------- report ---
const total = passed + failed;
console.log('\n' + '-'.repeat(52));
console.log(failed === 0
  ? 'PASS  ' + passed + '/' + total + ' checks'
  : 'FAIL  ' + failed + ' of ' + total + ' checks failed');
process.exit(failed === 0 ? 0 : 1);
