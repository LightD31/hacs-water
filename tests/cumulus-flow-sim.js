// Harnais de simulation du flow « Cumulus Solaire » (flows.json).
//
//   node tests/cumulus-flow-sim.js
//
// Exécute les corps réels des nœuds function extraits de flows.json sur une
// horloge simulée, un registre d'états HA factice et un modèle physique simple :
// production solaire en cloche, consommation de fond, ballon qui chauffe à la
// puissance de la résistance et refroidit (pertes + puisages). Le compteur réseau
// se recalcule à chaque tick, comme sur l'installation.
process.env.TZ = 'Europe/Paris';
const fs = require('fs');
const path = require('path');
const flows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'flows.json'), 'utf8'));

const tab = flows.find(n => n.type === 'tab');
const ENV = {};
for (const e of tab.env) ENV[e.name] = e.value;
const byName = {};
for (const n of flows.filter(n => n.type === 'function')) byName[n.name] = n;

const PIPELINE = ['Lire capteurs', 'Douches & occupation', 'Apprentissage', 'Planifier', 'Décider', 'Action & historique'];
const EXTRA = ['Build sensor payload', 'Alertes ?', 'Gestion erreur'];
for (const n of PIPELINE.concat(EXTRA)) if (!byName[n]) throw new Error('nœud function absent : ' + n);
const compile = (name) => {
    const fn = new Function('msg', 'flow', 'global', 'env', 'node', byName[name].func);
    return (msg, ctx) => fn(msg, ctx.flow, ctx.global, ctx.env, ctx.node);
};
const F = {};
for (const n of PIPELINE.concat(EXTRA)) F[n] = compile(n);

// --- Horloge simulée --------------------------------------------------------
let NOW = 0;
const RealDate = Date;
global.Date = class extends RealDate {
    constructor(...a) { return a.length ? new RealDate(...a) : new RealDate(NOW); }
    static now() { return NOW; }
};
const at = (day, hhmm) => {   // jour 0 = 2026-10-14, heure locale
    const [h, m] = hhmm.split(':').map(Number);
    return new RealDate(2026, 9, 14 + day, h, m || 0).getTime();
};

// --- Modèle solaire ---------------------------------------------------------
// Cloche entre 8 h 30 et 18 h 30, pic à 13 h 30, crête `peak` W.
const bell = (t, peak) => {
    const d = new RealDate(t);
    const h = d.getHours() + d.getMinutes() / 60;
    if (h <= 8.5 || h >= 18.5) return 0;
    return peak * Math.sin(Math.PI * (h - 8.5) / 10);
};
function forecastFor(day, peak) {
    const out = [];
    for (let i = 0; i < 48; i++) {
        const t = new RealDate(2026, 9, 14 + day, 0, i * 30).getTime();
        const mid = t + 15 * 60000;
        const w = bell(mid, peak);
        out.push({
            period_start: new RealDate(t).toISOString(),
            pv_estimate: w / 1000, pv_estimate10: w * 0.6 / 1000, pv_estimate90: w * 1.1 / 1000,
        });
    }
    return out;
}

const SWITCH = ENV.CUMULUS_SWITCH;
const KWH_PER_DEG = 200 * 4.186 / 3600;

function makeWorld(o = {}) {
    const w = Object.assign({
        temp: 50, target: 55, minT: 46, enabled: 'on', eff: 0.9, effTrue: 0.9,
        peakToday: 1600, peakTomorrow: 1600, solarFactor: 1,   // réel / prévu
        base: 250, decay: 0.25, switch: 'off', upstream: 20, tempAvailable: true,
        solcastAgeH: 0.5, climRecoverable: 0, climDraw: 0, thermostatAt: 75,
        loadW: 1200, startDay: 0,
    }, o);
    if (o.layers === true) w.layers = new Array(LAYERS).fill(w.temp);
    const store = new Map(Object.entries(o.context || {}));
    const ctx = {
        w, warnings: [], commands: [], notifications: [],
        flow: { get: (k) => store.get(k), set: (k, v) => store.set(k, v) },
        env: { get: (k) => ENV[k] },
        node: { warn: (m) => ctx.warnings.push(m) },
        stats: { heatKwh: 0, gridKwh: 0, onMinutes: 0, switches: 0, maxTemp: w.temp, minTemp: w.temp },
        store,
    };
    ctx.global = { get: () => ({ homeAssistant: { states: ctx.states } }) };
    return ctx;
}

// --- Ballon stratifié (option `layers`) ---------------------------------------
// 20 couches de 10 L. La résistance chauffe le fond, la convection mélange vers
// le haut ; une douche prend l'eau chaude en haut et l'eau froide entre en bas.
// La sonde, aux deux tiers de la hauteur, ne voit rien tant que le front froid n'y est pas.
const LAYERS = 20, PROBE = 13, LAYER_KWH = KWH_PER_DEG / LAYERS;
function mixUp(T) {
    for (let i = 0; i < T.length - 1; i++) {
        if (T[i] <= T[i + 1]) continue;
        // Une couche plus chaude que celle du dessus : mélange jusqu'à l'équilibre
        let j = i + 1, sum = T[i], n = 1;
        while (j < T.length && sum / n > T[j]) { sum += T[j]; n++; j++; }
        let k = i;
        for (; k < j; k++) T[k] = sum / n;
        i = -1;
    }
}
function drawShower(ctx, litres40) {
    const w = ctx.w, T = w.layers;
    let need = litres40;
    while (need > 1e-9) {
        const top = T[LAYERS - 1];
        ctx.stats.coldest = Math.min(ctx.stats.coldest == null ? 99 : ctx.stats.coldest, top);
        const perL = Math.max(0.05, (top - w.upstream) / Math.max(1, 40 - w.upstream));
        const v = Math.min(1, need / perL, 10);       // par litre de ballon
        for (let i = LAYERS - 1; i > 0; i--) T[i] += (T[i - 1] - T[i]) * v / 10;
        T[0] += (w.upstream - T[0]) * v / 10;
        need -= v * perL;
    }
}

// Sonde du ballon. Option `report` : publication Zigbee réaliste, au
// changement de `step` °C ou toutes les `maxMin` minutes (Z2M par défaut sur
// la sonde d'origine : 1 °C / 60 min), horodatée comme dans HA.
function sondeState(w) {
    if (!w.tempAvailable) return { state: 'unavailable' };
    const r1 = (v) => Math.round(v * 10) / 10;
    if (!w.report) return { state: String(r1(w.temp)) };
    const rp = w._rep;
    if (!rp || Math.abs(w.temp - rp.temp) >= w.report.step || NOW - rp.t >= w.report.maxMin * 60000)
        w._rep = { temp: r1(w.temp), t: NOW };
    const iso = new RealDate(w._rep.t).toISOString();
    return { state: String(w._rep.temp), last_changed: iso, last_reported: iso };
}

// Intégration Sun : lever 8 h 30, coucher 18 h 30, comme la cloche solaire.
// Option `noSunEntity` : entité absente (repli sur la production Solcast).
function sunState() {
    const d = new RealDate(NOW);
    const ev = (dd, h, m) => new RealDate(d.getFullYear(), d.getMonth(), d.getDate() + dd, h, m).getTime();
    const rise = ev(0, 8, 30), set = ev(0, 18, 30);
    return {
        state: NOW >= rise && NOW < set ? 'above_horizon' : 'below_horizon',
        attributes: {
            next_rising: new RealDate(NOW < rise ? rise : ev(1, 8, 30)).toISOString(),
            next_setting: new RealDate(NOW < set ? set : ev(1, 18, 30)).toISOString(),
        },
    };
}

// Registre HA dérivé de l'état du monde
function buildStates(ctx) {
    const w = ctx.w;
    const day = new RealDate(NOW).getDate() - 14;
    const solar = bell(NOW, (day === 0 ? w.peakToday : w.peakTomorrow) * w.solarFactor);
    const thermostatOpen = w.temp >= w.thermostatAt;
    const cumulus = w.switch === 'on' && !thermostatOpen ? w.loadW : 0;
    const house = w.base + cumulus + w.climDraw;
    const grid = house - solar;
    ctx.phys = { solar, cumulus, house, grid };
    const solcastLU = new RealDate(NOW - w.solcastAgeH * 3600000).toISOString();
    const st = {
        'input_boolean.cumulus_automation_enabled': { state: w.enabled },
        'input_number.cumulus_target_temp': { state: String(w.target) },
        'input_number.cumulus_min_temp': { state: String(w.minT) },
        'input_number.cumulus_efficiency': { state: String(w.eff) },
        'input_number.cumulus_tank_volume': { state: '200' },
        [ENV.WATER_TEMP_SENSOR]: sondeState(w),
        [ENV.SOLAR_TANK_SENSOR]: { state: String(w.upstream) },
        [ENV.SOLAR_SENSOR]: { state: String(solar) },
        [ENV.GRID_SENSOR]: { state: String(grid) },
        [ENV.HOUSE_SENSOR]: { state: String(house) },
        [ENV.CUMULUS_POWER]: { state: String(cumulus) },
        [SWITCH]: { state: w.switch },
        'select.solcast_pv_forecast_utiliser_le_champ_de_prevision': { state: 'estimate' },
        'sensor.solcast_pv_forecast_previsions_pour_aujourd_hui': {
            state: '9.6', last_updated: solcastLU,
            attributes: { detailedForecast: w.noForecast ? [] : forecastFor(day, w.peakToday) } },
        'sensor.solcast_pv_forecast_previsions_pour_demain': {
            state: '10', last_updated: solcastLU,
            attributes: { detailedForecast: w.noForecast ? [] : forecastFor(day + 1, w.peakTomorrow),
                estimate10: 6, estimate90: 11 } },
        'sensor.solcast_pv_forecast_previsions_de_production_restantes_aujourd_hui': { state: '4' },
        [ENV.CLIM_SENSOR]: { state: 'x', attributes: {
            recoverable_w: w.climRecoverable, clim_power_total_w: w.climDraw } },
    };
    if (!w.noSunEntity) st[ENV.SUN_ENTITY] = sunState();
    if (w.humidity != null) st[ENV.SHOWER_HUMIDITY_SENSOR] = { state: w.humidity === 'off' ? 'unavailable' : w.humidity.toFixed(2) };
    if (w.people != null) st[ENV.OCCUPANCY_ENTITY] = { state: String(w.people) };
    if (w.vacation != null) st[ENV.VACATION_SWITCH] = { state: w.vacation };
    if (w.vacationReturn != null) st[ENV.VACATION_RETURN] = { state: 'x', attributes: { timestamp: w.vacationReturn / 1000 } };
    // Le sensor publié par le flow, tel que HA le conserve
    if (ctx.haSensor) st['sensor.cumulus_automation'] = ctx.haSensor;
    Object.assign(st, ctx.haExtra || {});
    ctx.states = st;
}

// Physique sur une minute
function physics(ctx) {
    const w = ctx.w, p = ctx.phys;
    const minH = 1 / 60;
    // Douches : [{ t, litres }], 8 min, humidité +12 points puis retour lent
    for (const s of w.showers || []) {
        if (NOW < s.t || NOW >= s.t + 8 * 60000) continue;
        if (w.layers) drawShower(ctx, s.litres / 8);
        if (typeof w.humidity === 'number') w.humidity += 1.5 + (w.humidity - 55) * 0.05;
    }
    if (typeof w.humidity === 'number') w.humidity += (55 - w.humidity) * 0.05;
    if (w.layers) {
        if (p.cumulus > 0) {
            w.layers[0] += p.cumulus / 1000 * minH * w.effTrue / LAYER_KWH;
            mixUp(w.layers);
            ctx.stats.heatKwh += p.cumulus / 1000 * minH;
            ctx.stats.onMinutes++;
        }
        for (let i = 0; i < LAYERS; i++) w.layers[i] -= w.decay * minH;
        w.temp = w.layers[PROBE];
    } else if (p.cumulus > 0) {
        w.temp += p.cumulus / 1000 * minH * w.effTrue / KWH_PER_DEG;
        ctx.stats.heatKwh += p.cumulus / 1000 * minH;
        ctx.stats.onMinutes++;
    }
    if (!w.layers) w.temp -= w.decay * minH;
    // Puisages : [{ from, to, rate °C/h }]
    for (const d of w.draws || []) if (NOW >= d.from && NOW < d.to) w.temp -= d.rate * minH;
    // Import imputable au cumulus : avec lui moins sans lui
    ctx.stats.gridKwh += (Math.max(0, p.grid) - Math.max(0, p.grid - p.cumulus)) / 1000 * minH;
    ctx.stats.maxTemp = Math.max(ctx.stats.maxTemp, w.temp);
    ctx.stats.minTemp = Math.min(ctx.stats.minTemp, w.temp);
}

let last;
function tick(ctx) {
    buildStates(ctx);
    let msg = { payload: NOW };
    for (const step of PIPELINE.slice(0, 5)) {
        msg = F[step](msg, ctx);
        if (!msg) return null;
    }
    const [cmd, summary] = F['Action & historique'](msg, ctx);
    if (cmd) {
        ctx.commands.push({ t: NOW, action: cmd.action, reason: cmd.reason,
            target: cmd.payload.target.entity_id });
        ctx.w.switch = cmd.action === 'turn_on' ? 'on' : 'off';
        ctx.stats.switches++;
    }
    const s = F['Build sensor payload']({ ...summary }, ctx);
    summary.sensor = s.payload;
    ctx.haSensor = JSON.parse(JSON.stringify(s.payload));
    const al = F['Alertes ?']({ ...summary }, ctx);
    if (al) for (const x of al[0]) ctx.notifications.push(x.payload.notification_id);
    last = summary;
    return summary;
}
function run(ctx, minutes, each) {
    let m;
    for (let i = 0; i < minutes; i++) {
        m = tick(ctx);
        if (each) each(m, ctx);
        physics(ctx);
        NOW += 60000;
    }
    return m;
}
const runUntil = (ctx, t, each) => run(ctx, Math.round((t - NOW) / 60000), each);

// --- Assertions -------------------------------------------------------------
let pass = 0, fail = 0;
function check(label, cond, extra = '') {
    if (cond) { pass++; console.log('  ✓ ' + label + (extra !== '' && process.env.VERBOSE ? '  (' + extra + ')' : '')); }
    else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
}
function scenario(name, fn) {
    if (process.env.ONLY && name.indexOf(process.env.ONLY) !== 0) return;
    console.log('\n### ' + name);
    fn();
}
const hh = (t) => new RealDate(t).toTimeString().slice(0, 5);
const firstOn = (ctx) => ctx.commands.find(c => c.action === 'turn_on');
const solarShare = (ctx) => ctx.stats.heatKwh > 0
    ? 1 - Math.min(ctx.stats.gridKwh, ctx.stats.heatKwh) / ctx.stats.heatKwh : 1;

// ===========================================================================
scenario('1. Journée ensoleillée, petit besoin : chauffe au pic, pas le matin', () => {
    NOW = at(0, '07:00');
    const ctx = makeWorld({ temp: 52, decay: 0.1 });
    const onAt = [];
    runUntil(ctx, at(0, '19:00'), (m) => { if (m && m.desired === 'on') onAt.push(NOW); });
    const first = firstOn(ctx);
    check('chauffe lancée dans la journée', !!first);
    check('pas avant 11 h (attente des meilleurs créneaux)', first && first.t >= at(0, '11:00'),
        first && hh(first.t));
    check('cible atteinte le soir', ctx.w.temp >= 54.5, ctx.w.temp.toFixed(1));
    check('chauffe à plus de 90 % solaire', solarShare(ctx) > 0.9, (solarShare(ctx) * 100).toFixed(0) + ' %');
});

scenario('2. Semaine du 10 octobre : 800 W d\'export, eau à 48 °C → chauffe', () => {
    // Le flow précédent attendait 1250 W pendant 5 min et laissait l'eau
    // descendre trois jours durant en exportant 400 à 950 W.
    NOW = at(0, '08:00');
    const ctx = makeWorld({ temp: 48, peakToday: 1050, peakTomorrow: 1050, base: 250, decay: 0.2 });
    runUntil(ctx, at(0, '18:30'));
    check('chauffe engagée', ctx.stats.onMinutes > 60, ctx.stats.onMinutes + ' min');
    check('eau remontée d\'au moins 5 °C', ctx.w.temp >= 53, ctx.w.temp.toFixed(1));
    check('part solaire > 55 %', solarShare(ctx) > 0.55, (solarShare(ctx) * 100).toFixed(0) + ' %');
    check('jamais sous le minimum', ctx.stats.minTemp >= 46, ctx.stats.minTemp.toFixed(1));
});

scenario('3. Eau sous le minimum la nuit : chauffe immédiate', () => {
    NOW = at(0, '23:00');
    const ctx = makeWorld({ temp: 44 });
    run(ctx, 3);
    check('turn_on émis', firstOn(ctx) && firstOn(ctx).t <= at(0, '23:01'));
    check('règle : minimum garanti', last.rule === 'plan_floor', last.rule);
    check('cible de la commande = interrupteur de l\'onglet Env',
        firstOn(ctx) && firstOn(ctx).target === SWITCH);
    run(ctx, 200);
    check('arrêt une fois le filet atteint (≈ 48 °C)', ctx.w.switch === 'off' && ctx.w.temp < 50,
        ctx.w.temp.toFixed(1));
});

scenario('4. Ciel gris aujourd\'hui, grand soleil demain, eau confortable : attente', () => {
    NOW = at(0, '09:00');
    const ctx = makeWorld({ temp: 53, peakToday: 500, peakTomorrow: 1800, decay: 0.15 });
    runUntil(ctx, at(0, '18:00'));
    check('aucune chauffe aujourd\'hui', ctx.stats.onMinutes === 0, ctx.stats.onMinutes + ' min');
    check('raison : attente soleil', /attente soleil/i.test(last.state), last.state);
    runUntil(ctx, at(1, '17:00'));
    check('chauffe demain', ctx.stats.onMinutes > 0);
    check('demain, chauffe ≥ 90 % solaire', solarShare(ctx) > 0.9, (solarShare(ctx) * 100).toFixed(0) + ' %');
});

scenario('5. Gros besoin, ciel bouché : chauffe avec part de réseau plutôt qu\'attendre', () => {
    NOW = at(0, '09:00');
    const ctx = makeWorld({ temp: 47, peakToday: 700, peakTomorrow: 700, decay: 0.3 });
    runUntil(ctx, at(0, '18:00'));
    check('chauffe engagée malgré un surplus < tirage', ctx.stats.onMinutes > 30, ctx.stats.onMinutes + ' min');
    check('minimum jamais franchi', ctx.stats.minTemp >= 45.8, ctx.stats.minTemp.toFixed(1));
});

scenario('6. Anti-légionelle : due → planifiée au soleil, échue → immédiate', () => {
    NOW = at(0, '07:00');
    const ctxDue = makeWorld({ temp: 55, context: { lastHighTempAt: at(0, '07:00') - 8 * 86400000 } });
    runUntil(ctxDue, at(0, '19:00'));
    const f = firstOn(ctxDue);
    check('cycle dû : chauffe en journée, pas à 7 h', f && f.t >= at(0, '10:00'), f && hh(f.t));
    check('60 °C atteints', ctxDue.stats.maxTemp >= 60, ctxDue.stats.maxTemp.toFixed(1));
    check('compteur remis à zéro', last.daysSinceHighTemp < 1, last.daysSinceHighTemp);

    NOW = at(0, '22:00');
    const ctxOver = makeWorld({ temp: 52, context: { lastHighTempAt: at(0, '22:00') - 10.5 * 86400000 } });
    run(ctxOver, 2);
    check('échue : chauffe immédiate même de nuit', ctxOver.w.switch === 'on');
    check('règle : légionelle échue', last.rule === 'legionella_overdue', last.rule);
    check('attribut legionella_critical', last.sensor.attributes.legionella_critical === true);
});

scenario('7. Commande manuelle : pause de 45 min', () => {
    NOW = at(0, '21:00');
    const ctx = makeWorld({ temp: 52 });
    run(ctx, 2);
    ctx.w.switch = 'on';   // allumé à la main
    run(ctx, 5);
    check('pause détectée', last.manualHoldActive === true);
    check('aucune commande pendant la pause', ctx.commands.length === 0, JSON.stringify(ctx.commands));
    run(ctx, 45);
    check('reprise après 45 min : arrêt', ctx.commands.length >= 1 && ctx.w.switch === 'off');
});

scenario('8. Ballon solaire amont chaud : pas d\'appoint, stockage gratuit conservé', () => {
    NOW = at(0, '09:00');
    const ctx = makeWorld({ temp: 47, upstream: 62, peakToday: 900 });
    runUntil(ctx, at(0, '17:00'));
    check('aucune chauffe à surplus partiel', ctx.stats.onMinutes === 0, ctx.stats.onMinutes + ' min');
    NOW = at(0, '12:00');
    const ctx2 = makeWorld({ temp: 47, upstream: 62, peakToday: 2000, base: 200 });
    runUntil(ctx2, at(0, '15:00'));
    check('stockage gratuit au fort surplus', ctx2.stats.onMinutes > 0);
    check('à plus de 85 % solaire', solarShare(ctx2) > 0.85, (solarShare(ctx2) * 100).toFixed(0) + ' %');
});

scenario('9. Thermostat mécanique ouvert : pas de battement du relais', () => {
    NOW = at(0, '11:00');
    const ctx = makeWorld({ temp: 63, thermostatAt: 63, peakToday: 2200, base: 200 });
    runUntil(ctx, at(0, '15:00'));
    check('relais fermé une seule fois', ctx.stats.switches <= 1, ctx.stats.switches + ' commandes');
    check('thermostat_tripped publié', last.sensor.attributes.thermostat_tripped === true);
});

scenario('10. Sonde HS : seul le surplus quasi gratuit chauffe', () => {
    NOW = at(0, '08:00');
    const ctx = makeWorld({ tempAvailable: false, peakToday: 1000 });
    runUntil(ctx, at(0, '17:00'));
    check('aucune chauffe à 1000 W de crête', ctx.stats.onMinutes === 0);
    NOW = at(0, '08:00');
    const ctx2 = makeWorld({ tempAvailable: false, peakToday: 2200, base: 200 });
    runUntil(ctx2, at(0, '17:00'));
    check('chauffe au fort surplus', ctx2.stats.onMinutes > 0);
    check('notification sonde HS', ctx2.notifications.includes('cumulus_sonde_hs'));
    check('état préfixé', /sonde HS/i.test(last.sensor.state), last.sensor.state);
});

scenario('11. Automatisation désactivée : aucune commande', () => {
    NOW = at(0, '12:00');
    const ctx = makeWorld({ enabled: 'off', temp: 40 });
    run(ctx, 30);
    check('aucune commande', ctx.commands.length === 0);
    check('état Désactivé', last.sensor.state === 'Désactivé');
});

scenario('12. Solcast inexploitable : repli à 50 % de part solaire', () => {
    NOW = at(0, '09:00');
    const ctx = makeWorld({ temp: 50, noForecast: true, peakToday: 1500 });
    runUntil(ctx, at(0, '16:00'));
    const comfort = last.plans.find(p => p.id === 'comfort');
    check('chauffe engagée', ctx.stats.onMinutes > 0);
    check('plan de confort en repli', !comfort || comfort.fallback === true);
    NOW = at(0, '09:00');
    const ctx2 = makeWorld({ temp: 50, solcastAgeH: 13 });
    run(ctx2, 2);
    check('notification Solcast', ctx2.notifications.includes('cumulus_solcast'));
});

scenario('13. Eau chaude avant le confort : le cumulus voit à travers la clim', () => {
    NOW = at(0, '13:00');
    // Export réel faible car la clim pilotée tire 700 W qu'elle rendrait.
    const ctx = makeWorld({ temp: 47, peakToday: 1300, base: 250, climDraw: 700, climRecoverable: 700 });
    run(ctx, 10);
    check('surplus lissé inclut la clim', last.surplusAvgClim > last.surplusAvgOwn + 500,
        last.surplusAvgClim + ' / ' + last.surplusAvgOwn);
    check('chauffe engagée', ctx.w.switch === 'on');
    // Au-delà de la cible, le stockage ne prend pas le surplus de la clim
    NOW = at(0, '13:00');
    const ctx2 = makeWorld({ temp: 58, peakToday: 1600, base: 200, climDraw: 700, climRecoverable: 700 });
    run(ctx2, 20);
    check('stockage : pas de chauffe en volant la clim', ctx2.stats.onMinutes === 0);
});

scenario('14. Apprentissage : profil de fond, refroidissement, rendement', () => {
    NOW = at(0, '00:00');
    const ctx = makeWorld({ temp: 47, base: 420, decay: 0.4, effTrue: 0.7, eff: 0.9 });
    runUntil(ctx, at(3, '00:00'));
    const a = last.sensor.attributes;
    check('fond de 14 h appris (≈ 420 W)', Math.abs(a.base_profile[14] - 420) < 40, a.base_profile[14]);
    check('refroidissement appris (≈ 0,4 °C/h)', Math.abs(a.decay_c_per_h - 0.4) < 0.12, a.decay_c_per_h);
    check('rendement appris (≈ 0,7)', a.efficiency_learned != null
        && Math.abs(a.efficiency_learned - 0.7) < 0.12, a.efficiency_learned + ' (' + a.efficiency_samples + ' sessions)');
    check('bilan du jour publié', typeof a.heat_kwh_today === 'number');
});

scenario('15. Biais Solcast : production réelle à 70 % de la prévision', () => {
    NOW = at(0, '08:00');
    const ctx = makeWorld({ solarFactor: 0.7, temp: 50 });
    runUntil(ctx, at(0, '14:00'));
    check('biais du jour ≈ 0,7', Math.abs(last.biasToday - 0.7) < 0.08, last.biasToday);
});

scenario('16. Payload du sensor : aucun null au premier niveau, chemin de décision', () => {
    NOW = at(0, '12:00');
    const ctx = makeWorld({ tempAvailable: false });
    run(ctx, 3);
    const a = last.sensor.attributes;
    const nulls = Object.keys(a).filter(k => a[k] === null || a[k] === undefined);
    check('aucun attribut nul (sonde HS)', nulls.length === 0, nulls.join(', '));
    check('decision_path non vide', Array.isArray(a.decision_path) && a.decision_path.length >= 4);
    check('une seule règle décisive', a.decision_path.filter(s => s.status === 'hit').length === 1);
    const size = JSON.stringify(last.sensor).length;
    check('payload < 16 ko', size < 16000, size + ' o');
});

scenario('17. Anti court-cycle : surplus en dents de scie', () => {
    NOW = at(0, '12:00');
    const ctx = makeWorld({ temp: 58, peakToday: 1600, base: 200 });
    let k = 0;
    run(ctx, 120, () => { ctx.w.base = (k++ % 4 < 2) ? 100 : 900; });
    check('au plus une commande toutes les 3 min', ctx.stats.switches <= 40 / 1, ctx.stats.switches + ' commandes');
});

scenario('18. Erreur de commande : historique purgé', () => {
    NOW = at(0, '12:00');
    const ctx = makeWorld();
    ctx.store.set('lastAction', 'turn_on');
    ctx.store.set('lastActionAt', NOW);
    ctx.store.set('expectedSwitch', 'on');
    F['Gestion erreur']({ error: { message: 'boom', source: { name: 'switch.turn_on', id: 'x' } } }, ctx);
    check('lastAction purgé', ctx.store.get('lastAction') === null);
    check('expectedSwitch purgé', ctx.store.get('expectedSwitch') === null);
});

// ===========================================================================
scenario('19. Nuit, sonde à 1 °C / 60 min : une seule chauffe du minimum, pas d\'impulsions', () => {
    // 15 novembre 2026 : 47,4 °C à 19 h 43, sonde figée, minimum 46 °C.
    // L'échéance reculait avec l'horloge, puis chaque mesure la ramenait :
    // impulsions de 5 min aux :00 / :30 (9, 10 et 14 novembre).
    NOW = at(0, '20:30');
    const ctx = makeWorld({ temp: 47.4, decay: 0.3, peakToday: 0, peakTomorrow: 900,
        report: { step: 1, maxMin: 60 }, eff: 0.6, effTrue: 0.6 });
    runUntil(ctx, at(1, '07:00'));
    const ons = ctx.commands.filter(c => c.action === 'turn_on');
    check('au plus une mise en marche dans la nuit', ons.length <= 1,
        ons.map(c => hh(c.t)).join(', '));
    check('minimum tenu', ctx.stats.minTemp >= 45.7, ctx.stats.minTemp.toFixed(1));
});

scenario('20. Puisage du soir sans soleil : le minimum suit la pente du moment', () => {
    // 15 novembre 2026 : 51,5 °C à 15 h 35, 47,7 °C à 18 h 43 (≈ 1,3 °C/h).
    // Avec le refroidissement appris (0,3 °C/h), l'échéance du minimum était
    // placée cinq heures trop tard.
    NOW = at(0, '17:00');
    const ctx = makeWorld({ temp: 49.6, decay: 0.3, peakToday: 0, peakTomorrow: 900,
        report: { step: 1, maxMin: 60 }, eff: 0.6, effTrue: 0.6,
        draws: [{ from: at(0, '17:00'), to: at(0, '21:30'), rate: 1.4 }] });
    runUntil(ctx, at(1, '01:00'));
    check('minimum tenu pendant le puisage', ctx.stats.minTemp >= 45.7, ctx.stats.minTemp.toFixed(1));
});

scenario('21. Redémarrage HA : sonde indisponible quelques secondes, chauffe maintenue', () => {
    NOW = at(0, '23:00');
    const ctx = makeWorld({ temp: 44 });
    run(ctx, 15);   // au-delà de l'anti court-cycle
    check('chauffe engagée', ctx.w.switch === 'on');
    ctx.w.tempAvailable = false;
    run(ctx, 2);
    check('pas de coupure pendant 2 min sans sonde', ctx.w.switch === 'on', last.state);
    run(ctx, 10);
    check('repli sonde HS au-delà de la grâce', /sonde HS/i.test(last.state), last.state);
});

scenario('22. Anti-légionelle au dernier jour, aucun soleil : de jour et d\'un seul tenant', () => {
    // 14 novembre : échéance à 8 h 53, cycle entier au réseau de 2 h à 7 h 42.
    // Désormais : échéance au coucher du 10e jour, créneaux de jour seulement.
    NOW = at(0, '00:30');
    const lastHigh = at(0, '07:30') - 10 * 86400000;
    const ctx = makeWorld({ temp: 50, decay: 0.29, effTrue: 0.6, eff: 0.6,
        peakToday: 0, peakTomorrow: 0, report: { step: 1, maxMin: 60 },
        context: { lastHighTempAt: lastHigh, decayRate: 0.29 } });
    runUntil(ctx, at(0, '22:00'));
    const ons = ctx.commands.filter(c => c.action === 'turn_on');
    const log = ctx.commands.map(c => hh(c.t) + ' ' + c.action.slice(5)).join(', ');
    check('rien avant le lever du soleil', ons.every(c => c.t >= at(0, '08:30')), log);
    check('60 °C atteints', ctx.stats.maxTemp >= 60, ctx.stats.maxTemp.toFixed(1));
    check('une seule chauffe', ons.length === 1, log);
});

scenario('23. Bon soleil l\'après-midi, nuit qui ferait passer sous le filet : appoint au soleil', () => {
    // 8 novembre : export l'après-midi, puis minimum tenu au réseau de 1 h 30
    // à 5 h. Demain est plus beau : le confort attend demain, l'anticipation
    // prend aujourd'hui de quoi passer la nuit.
    for (const noSun of [false, true]) {
        NOW = at(0, '11:00');
        const ctx = makeWorld({ temp: 50.5, decay: 0.3, peakToday: 1300, peakTomorrow: 2000,
            noSunEntity: noSun, context: { decayRate: 0.3 } });
        let night = 0, day0 = 0;
        runUntil(ctx, at(1, '10:00'), () => {
            if (ctx.w.switch !== 'on') return;
            if (NOW >= at(0, '18:30') && NOW < at(1, '08:30')) night++;
            else if (NOW < at(0, '18:30')) day0++;
        });
        const tag = noSun ? ' (sans intégration Sun)' : '';
        check('appoint pris au soleil aujourd\'hui' + tag, day0 >= 30, day0 + ' min');
        check('aucune chauffe la nuit' + tag, night === 0, night + ' min');
        check('minimum tenu' + tag, ctx.stats.minTemp >= 46, ctx.stats.minTemp.toFixed(1));
        check('à plus de 60 % solaire' + tag, solarShare(ctx) > 0.6, (solarShare(ctx) * 100).toFixed(0) + ' %');
    }
});

scenario('24. Anti-légionelle : échéance du matin reportée au coucher, le soleil du 10e jour sert', () => {
    NOW = at(0, '09:00');
    const lastHigh = at(1, '08:53') - 10 * 86400000;
    const ctx = makeWorld({ temp: 50, decay: 0.1, peakToday: 700, peakTomorrow: 1900,
        context: { lastHighTempAt: lastHigh, decayRate: 0.1 } });
    let night = 0, reachedAt = null;
    run(ctx, 1);
    check('échéance (8 h 53) reportée au coucher du 10e jour', last.legionellaDeadline === at(1, '18:30'),
        new RealDate(last.legionellaDeadline).toString().slice(4, 21));
    runUntil(ctx, at(1, '20:00'), () => {
        if (ctx.w.switch === 'on' && NOW >= at(0, '18:30') && NOW < at(1, '08:30')) night++;
        if (reachedAt === null && ctx.w.temp >= 60) reachedAt = NOW;
    });
    check('60 °C atteints le 10e jour, de jour', reachedAt !== null && reachedAt >= at(1, '08:30')
        && reachedAt <= at(1, '18:30'), reachedAt && hh(reachedAt));
    check('aucune chauffe la nuit', night === 0, night + ' min');
    check('cycle à plus de 80 % solaire', solarShare(ctx) > 0.8, (solarShare(ctx) * 100).toFixed(0) + ' %');
});

scenario('25. Anti-légionelle engagée au coucher du soleil, échéance demain : arrêt, reprise de jour', () => {
    // Le verrou des chauffes à seuil nul tient jusqu'à la cible ; pour un plan de
    // jour seulement, il tombe au coucher du soleil.
    NOW = at(0, '14:00');
    const lastHigh = at(1, '12:00') - 10 * 86400000;   // échéance demain 18 h 30
    const ctx = makeWorld({ temp: 30, minT: 25, decay: 0.2, eff: 0.3, effTrue: 0.3,
        peakToday: 0, peakTomorrow: 0, context: { lastHighTempAt: lastHigh, decayRate: 0.2 } });
    let night = 0;
    run(ctx, 5);
    check('chauffe engagée l\'après-midi', ctx.w.switch === 'on', last.state);
    runUntil(ctx, at(1, '09:30'), () => {
        if (ctx.w.switch === 'on' && NOW >= at(0, '18:40') && NOW < at(1, '08:30')) night++;
    });
    check('arrêt au coucher, rien la nuit', night === 0, night + ' min');
    check('reprise au lever', ctx.w.switch === 'on', last.state);
});

scenario('26. Minimum puis anti-légionelle, sans soleil : passage de relais sans coupure', () => {
    // Le verrou ne tient que le plan qui a démarré : à 48 °C le minimum
    // s'arrêtait, l'eau refroidissait, le minimum repartait la nuit et le cycle
    // se faisait le lendemain (4 démarrages). La chauffe en cours garde
    // désormais son créneau pour le besoin suivant.
    NOW = at(0, '09:00');
    const lastHigh = at(1, '12:00') - 10 * 86400000;   // due, échéance demain au coucher
    const ctx = makeWorld({ temp: 46.3, minT: 46, decay: 0.2, eff: 0.6, effTrue: 0.6,
        peakToday: 0, peakTomorrow: 0, report: { step: 1, maxMin: 60 },
        context: { lastHighTempAt: lastHigh, decayRate: 0.2 } });
    let night = 0;
    runUntil(ctx, at(1, '19:00'), () => {
        const h = new RealDate(NOW).getHours() + new RealDate(NOW).getMinutes() / 60;
        if (ctx.w.switch === 'on' && (h >= 18.5 || h < 8.5)) night++;
    });
    const ons = ctx.commands.filter(c => c.action === 'turn_on');
    const log = ctx.commands.map(c => hh(c.t) + ' ' + c.action.slice(5)).join(', ');
    check('60 °C atteints', ctx.stats.maxTemp >= 60, ctx.stats.maxTemp.toFixed(1));
    check('un seul démarrage', ons.length === 1, log);
    check('aucune chauffe la nuit', night === 0, night + ' min');
});

scenario('27. Biais Solcast long terme : production à 60 % de la prévision pendant 4 jours', () => {
    // Novembre 2026 : solcast_bias_long publié à 1,000 tous les jours alors que
    // la production réelle variait de 0,33 à 0,93 fois la prévision. Arrondi
    // à 0,001 à chaque minute, le biais long terme ne pouvait pas bouger.
    NOW = at(0, '00:00');
    const ctx = makeWorld({ solarFactor: 0.6, temp: 56, decay: 0.1, peakToday: 1600, peakTomorrow: 1600 });
    runUntil(ctx, at(4, '00:00'));
    const a = last.sensor.attributes;
    check('biais long terme appris (< 0,8)', a.solcast_bias_long < 0.8, a.solcast_bias_long);
    check('biais long terme pas en dessous de la réalité', a.solcast_bias_long > 0.5, a.solcast_bias_long);
    // Profil de fond : 250 W de départ, 180 W réels (écart sous les 30 W
    // de la zone morte qu'imposait l'arrondi au watt)
    NOW = at(0, '00:00');
    const ctx2 = makeWorld({ temp: 56, decay: 0.1, base: 230 });
    runUntil(ctx2, at(2, '00:00'));
    const p = last.sensor.attributes.base_profile;
    check('profil de fond converge sous 30 W d\'écart (≈ 230 W)', Math.abs(p[3] - 230) < 8, p[3]);
});

scenario('28. Contexte du flow perdu (onglet supprimé) : valeurs apprises reprises du sensor HA', () => {
    NOW = at(0, '00:00');
    const lastHigh = at(0, '00:00') - 5 * 86400000;
    const ctx = makeWorld({ temp: 47, base: 420, decay: 0.4, effTrue: 0.6, eff: 0.9, solarFactor: 0.6,
        context: { lastHighTempAt: lastHigh } });
    runUntil(ctx, at(3, '00:00'));
    const before = last.sensor.attributes;
    check('rendement appris avant la perte', before.efficiency_source === 'appris', before.efficiency_learned);
    // Ré-import : contexte vide, HA garde le dernier sensor publié, plus un
    // doublon figé d'une version antérieure (sensor.cumulus_automation_2)
    const ctx2 = makeWorld({ temp: ctx.w.temp, base: 420, decay: 0.4, effTrue: 0.6, eff: 0.9 });
    ctx2.haSensor = ctx.haSensor;
    ctx2.haExtra = { 'sensor.cumulus_automation_2': { state: 'Cible atteinte', attributes: {
        last_update: new RealDate(NOW - 10 * 86400000).toISOString(), days_since_high_temp: 0.5,
        efficiency_learned: 0.95, efficiency_samples: 40, decay_c_per_h: 1.5, solcast_bias_long: 1.4 } } };
    run(ctx2, 1);
    const a = last.sensor.attributes;
    check('rendement repris, sans repasser par le réglage', a.efficiency_source === 'appris'
        && Math.abs(a.efficiency_learned - before.efficiency_learned) < 0.02,
        a.efficiency_learned + ' / ' + a.efficiency_source);
    check('nombre de sessions repris', a.efficiency_samples === before.efficiency_samples, a.efficiency_samples);
    check('refroidissement repris', Math.abs(a.decay_c_per_h - before.decay_c_per_h) < 0.02, a.decay_c_per_h);
    check('biais long terme repris', Math.abs(a.solcast_bias_long - before.solcast_bias_long) < 0.01,
        a.solcast_bias_long + ' / ' + before.solcast_bias_long);
    check('profil de fond repris', Math.abs(a.base_profile[14] - before.base_profile[14]) <= 2, a.base_profile[14]);
    check('jours sans 60 °C repris (pas remis à zéro)',
        Math.abs(a.days_since_high_temp - before.days_since_high_temp) <= 0.2,
        a.days_since_high_temp + ' / ' + before.days_since_high_temp);
    check('doublon figé ignoré (publication la plus récente retenue)', a.efficiency_learned < 0.9
        && a.decay_c_per_h < 1, a.efficiency_learned + ' / ' + a.decay_c_per_h);
    check('reprise signalée dans le journal', ctx2.warnings.some(m => /reprises du sensor/.test(m)));
    // Sans sensor HA : départ des défauts, pas de cycle « dû » fantôme
    NOW = at(3, '00:00');
    const ctx3 = makeWorld({ temp: 50 });
    run(ctx3, 1);
    check('sans sensor : légionelle repart de maintenant', last.daysSinceHighTemp === 0, last.daysSinceHighTemp);
});

// ===========================================================================
// Douches, occupation, vacances
// ===========================================================================
const daily = (days, times, litres = 40) => {
    const out = [];
    for (let d = 0; d < days; d++) for (const h of times) out.push({ t: at(d, h), litres });
    return out;
};
const winter = (o) => makeWorld(Object.assign({ temp: 55, layers: true, upstream: 12, decay: 0.16, eff: 0.69,
    effTrue: 0.85, base: 250, report: { step: 0.2, maxMin: 60 }, people: 1,
    context: { decayRate: 0.16 } }, o));
const nightMin = () => {
    const h = new RealDate(NOW).getHours() + new RealDate(NOW).getMinutes() / 60;
    return h >= 18.5 || h < 8.5;
};

scenario('29. Détection des douches : humidité qui bondit, pas la météo ni un lavabo', () => {
    NOW = at(0, '05:00');
    const ctx = winter({ humidity: 55, showers: daily(1, ['07:00', '08:30', '20:00']) });
    runUntil(ctx, at(0, '23:00'));
    check('trois douches comptées', last.showersToday === 3, last.showersToday);
    NOW = at(0, '05:00');
    const ctx2 = winter({ humidity: 55 });
    runUntil(ctx2, at(0, '23:00'), () => {
        const m = (NOW - at(0, '05:00')) / 60000;
        ctx2.w.humidity = 50 + m * 0.015 + (m % 180 < 15 ? 2.5 : 0);   // +16 points en 18 h, petits bonds
    });
    check('dérive lente et petits bonds ignorés', last.showersToday === 0, last.showersToday);
    // Capteur absent 15 min puis revenu au même niveau
    NOW = at(0, '05:00');
    const ctx3 = winter({ humidity: 55 });
    run(ctx3, 30); ctx3.w.humidity = 'off'; run(ctx3, 15); ctx3.w.humidity = 55.5; run(ctx3, 30);
    check('coupure du capteur : pas de douche fantôme', last.showersToday === 0 && last.showerAware === true);
});

scenario('30. La sonde ne voit pas les douches, le bilan si', () => {
    NOW = at(0, '05:00');
    const ctx = winter({ humidity: 55, showers: daily(1, ['06:30', '07:30']) });
    runUntil(ctx, at(0, '08:15'));
    const real = ctx.w.layers.reduce((a, b) => a + b, 0) / LAYERS;
    check('sonde loin au-dessus de la moyenne réelle', ctx.w.temp > real + 6, ctx.w.temp.toFixed(1) + ' / moyenne ' + real.toFixed(1));
    check('température moyenne suivie à 2 °C près', Math.abs(last.tankMean - real) < 2,
        last.tankMean + ' / ' + real.toFixed(1));
    const comfort = last.plans.find(p => p.id === 'comfort');
    check('besoin de confort : celui des deux douches (> 2,5 kWh)', comfort && comfort.needKwh > 2.5,
        comfort && comfort.needKwh);
    // Même matin sans capteur d'humidité : comportement antérieur
    NOW = at(0, '05:00');
    const blind = winter({ showers: daily(1, ['06:30', '07:30']) });
    runUntil(blind, at(0, '08:15'));
    check('sans capteur : moyenne = sonde, rendement par session', last.tankMean === last.temp
        && last.effBasis === 'session' && last.showersLeft === null);
});

scenario('31. Une semaine à trois douches par jour : jamais froides, moins de réseau la nuit', () => {
    const times = ['07:00', '08:30', '20:00'];
    const res = {};
    for (const mode of ['blind', 'aware']) {
        NOW = at(0, '00:00');
        const ctx = winter({ humidity: mode === 'aware' ? 55 : null, people: 2,
            peakToday: 1300, peakTomorrow: 1300, showers: daily(7, times) });
        let night = 0;
        runUntil(ctx, at(7, '00:00'), () => { if (ctx.w.switch === 'on' && nightMin()) night++; });
        res[mode] = { cold: ctx.stats.coldest, night, share: solarShare(ctx), grid: ctx.stats.gridKwh,
            heat: ctx.stats.heatKwh, a: last.sensor.attributes };
        if (process.env.VERBOSE) console.log('   ', mode, 'eau la plus froide', ctx.stats.coldest.toFixed(1),
            '°C, nuit', night, 'min, réseau', ctx.stats.gridKwh.toFixed(1), '/', ctx.stats.heatKwh.toFixed(1), 'kWh');
    }
    check('eau des douches ≥ 42 °C', res.aware.cold >= 42, res.aware.cold.toFixed(1));
    check('pas plus froide que sans capteur', res.aware.cold >= res.blind.cold - 0.5,
        res.aware.cold.toFixed(1) + ' / ' + res.blind.cold.toFixed(1));
    check('pas plus de chauffe de nuit que sans capteur', res.aware.night <= res.blind.night,
        res.aware.night + ' / ' + res.blind.night + ' min');
    const a = res.aware.a;
    check('rendement vrai appris (≈ 0,85)', a.efficiency_basis === 'mixed' && a.efficiency_source === 'appris'
        && Math.abs(a.efficiency - 0.85) < 0.08, a.efficiency);
    check('eau par douche apprise (≈ 40 L)', Math.abs(a.shower_litres - 40) < 10, a.shower_litres);
});

scenario('32. Occupation : arrivée immédiate, départ après 2 h', () => {
    NOW = at(0, '00:00');
    const ctx = winter({ humidity: 55, people: 2 });
    run(ctx, 30);
    const seen = new Set();
    run(ctx, 240, () => { const m = Math.floor((NOW - at(0, '00:30')) / 60000);
        ctx.w.people = m % 12 < 6 ? 1 : 2; seen.add(last.people); });
    check('téléphone qui clignote : toujours deux', seen.size === 1 && seen.has(2), [...seen].join(','));
    ctx.w.people = 1; run(ctx, 110);
    check('départ pas encore compté à 1 h 50', last.people === 2, last.people);
    run(ctx, 20);
    check('compté après 2 h', last.people === 1, last.people);
    ctx.w.people = 3; run(ctx, 2);
    check('arrivée comptée aussitôt', last.people === 3, last.people);
    const three = last.showersPerDay;
    ctx.w.people = 'unavailable'; run(ctx, 2);
    check('occupation illisible : rythme de la maison', last.people === null && last.showersPerDay > 0
        && last.showersPerDay < three, last.showersPerDay);
});

scenario('33. Plus de monde, plus de réserve avant la nuit', () => {
    const left = {};
    for (const people of [1, 4]) {
        NOW = at(0, '10:00');
        const ctx = winter({ temp: 52, humidity: 55, people, peakToday: 1600, peakTomorrow: 1600,
            showers: [{ t: at(0, '10:30'), litres: 40 }] });
        runUntil(ctx, at(0, '11:00'));
        left[people] = last.plans.find(p => p.id === 'floor_ahead' && p.forShowers);
        left[people + 'x'] = last.showersExpected;
    }
    check('douches attendues selon les personnes', left['4x'] > left['1x'] * 2.5, left['1x'] + ' / ' + left['4x']);
    check('quatre personnes : réserve anticipée au soleil', !!left[4]);
    check('une personne : pas besoin', !left[1]);
});

scenario('34. Maison vide 24 h : plus de réseau, une douche ou une arrivée relance', () => {
    NOW = at(0, '00:00');
    const ctx = winter({ temp: 48, humidity: 55, people: 0, peakToday: 300, peakTomorrow: 300, decay: 0.25 });
    runUntil(ctx, at(0, '23:30'));
    check('avant 24 h : minimum encore tenu', ctx.stats.minTemp >= 45.5 && !last.houseEmpty, ctx.stats.minTemp.toFixed(1));
    run(ctx, 60);
    const before = ctx.stats.gridKwh;
    runUntil(ctx, at(3, '00:00'));
    check('ensuite : aucune chauffe au réseau', ctx.stats.gridKwh - before < 0.01, (ctx.stats.gridKwh - before).toFixed(2));
    check('eau laissée refroidir', ctx.w.temp < 45, ctx.w.temp.toFixed(1));
    check('règle publiée', last.rule === 'house_empty', last.rule);
    const copy = new Map(ctx.store);
    ctx.w.people = 1; run(ctx, 5);
    check('arrivée : minimum relancé', ctx.w.switch === 'on' && last.rule === 'plan_floor', last.rule);
    // Même instant, téléphone muet mais douche vue
    const ctx2 = winter({ temp: 42, humidity: 55, people: 0, peakToday: 300, peakTomorrow: 300 });
    for (const [k, v] of copy) ctx2.store.set(k, v);
    ctx2.w.showers = [{ t: NOW, litres: 40 }];
    run(ctx2, 12);
    check('douche sans personne suivie : mode annulé', last.houseEmpty === false && ctx2.w.switch === 'on', last.rule);
    // Sans capteur d'humidité, jamais de maison vide automatique
    NOW = at(0, '00:00');
    const ctx3 = winter({ temp: 48, people: 0, peakToday: 300, peakTomorrow: 300 });
    runUntil(ctx3, at(2, '00:00'));
    check('sans capteur d\'humidité : minimum gardé', ctx3.stats.minTemp >= 45.5, ctx3.stats.minTemp.toFixed(1));
});

scenario('35. Vacances avec date de retour : rien entre-temps, eau à 60 °C pour le retour', () => {
    NOW = at(0, '07:00');
    const back = at(9, '18:00');
    const ctx = winter({ temp: 52, humidity: 55, people: 1, peakToday: 500, peakTomorrow: 500,
        vacation: 'on', vacationReturn: back, showers: [{ t: at(0, '08:00'), litres: 40 }] });
    runUntil(ctx, at(0, '10:00'));
    check('douche avant le départ : mode gardé', last.vacationActive === true, last.state);
    ctx.w.people = 0;
    runUntil(ctx, at(7, '00:00'));
    check('aucune chauffe pendant l\'absence', ctx.stats.onMinutes === 0, ctx.stats.onMinutes + ' min');
    check('état Vacances', last.state === 'Vacances' && last.rule === 'vacation', last.state);
    check('date de retour publiée', last.sensor.attributes.vacation_return === new RealDate(back).toISOString());
    runUntil(ctx, back);
    check('ballon entier à 60 °C avant le retour', ctx.stats.maxTemp >= 60 && ctx.w.layers[0] > 55,
        ctx.stats.maxTemp.toFixed(1) + ' / fond ' + ctx.w.layers[0].toFixed(1));
    check('cycle anti-légionelle fait', last.daysSinceHighTemp < 2, last.daysSinceHighTemp);
    run(ctx, 5);
    check('date passée : mode terminé', last.vacationActive === false && last.vacationOn === true);
    run(ctx, 180);
    check('rappel d\'éteindre le mode', ctx.notifications.filter(n => n === 'cumulus_vacances').length === 1);
    ctx.w.vacationReturn = NOW + 5 * 86400000; run(ctx, 2);
    check('date repoussée : mode relancé', last.vacationActive === true);
});

scenario('36. Vacances sans date : reprise à l\'arrivée, conservée au redémarrage de HA', () => {
    NOW = at(0, '09:00');
    const ctx = winter({ temp: 49, humidity: 55, people: 1, peakToday: 300, peakTomorrow: 300, decay: 0.25,
        vacation: 'on', vacationReturn: at(-30, '12:00') });   // date des vacances précédentes
    run(ctx, 60);
    check('vieille date de retour ignorée', last.vacationActive === true && last.vacationReturnAt === null);
    ctx.w.people = 0;
    runUntil(ctx, at(3, '17:00'));
    check('aucune chauffe', ctx.stats.onMinutes === 0);
    ctx.w.people = 1; run(ctx, 3);
    check('arrivée : chauffe relancée', last.vacationActive === false && ctx.w.switch === 'on', last.state);
    ctx.w.vacation = null; run(ctx, 5);             // HA redémarre, helper pas encore chargé
    ctx.w.vacation = 'unavailable'; run(ctx, 5);
    ctx.w.vacation = 'on'; run(ctx, 5);
    check('redémarrage : retour pas oublié', last.vacationActive === false, last.state);
    ctx.w.vacation = 'off'; run(ctx, 2);
    check('éteint', last.vacationOn === false);
    // Téléphone resté à la maison : seule une douche signe le retour
    NOW = at(0, '09:00');
    const ctx2 = winter({ temp: 49, humidity: 55, people: 1, peakToday: 300, peakTomorrow: 300,
        vacation: 'on', showers: [{ t: at(4, '19:00'), litres: 40 }] });
    runUntil(ctx2, at(4, '18:50'));
    check('téléphone oublié : mode gardé', last.vacationActive === true);
    runUntil(ctx2, at(4, '19:15'));
    check('douche au retour : mode terminé', last.vacationActive === false);
});

scenario('37. Anti-légionelle échue pendant les vacances : pas de cycle au réseau', () => {
    NOW = at(0, '09:00');
    const ctx = winter({ temp: 50, humidity: 55, people: 0, peakToday: 300, peakTomorrow: 300, vacation: 'on',
        context: { decayRate: 0.16, lastHighTempAt: at(0, '09:00') - 9 * 86400000 } });
    runUntil(ctx, at(4, '09:00'));
    check('aucune chauffe', ctx.stats.onMinutes === 0, ctx.stats.onMinutes + ' min');
    ctx.w.people = 1; run(ctx, 3);
    check('au retour : cycle échu, immédiat', last.rule === 'legionella_overdue' && ctx.w.switch === 'on', last.rule);
});

scenario('38. Cinq douches dans la soirée : recharge d\'un seul tenant, eau chaude au matin', () => {
    NOW = at(0, '18:40');
    const ctx = winter({ temp: 54, humidity: 55, people: 4, peakToday: 300, peakTomorrow: 300,
        showers: ['19:00', '19:45', '20:30', '21:15', '22:00'].map(h => ({ t: at(0, h), litres: 40 })) });
    const rules = new Set();
    runUntil(ctx, at(1, '07:00'), (m) => { if (m && m.desired === 'on') rules.add(m.rule); });
    const ons = ctx.commands.filter(c => c.action === 'turn_on');
    check('chauffe engagée dans la nuit', rules.has('plan_floor'), [...rules].join(','));
    check('au plus trois démarrages', ons.length <= 3, ons.map(c => hh(c.t)).join(', '));
    check('une douche disponible au matin', last.showersLeft >= 1, last.showersLeft);
    // Dix jours presque sans soleil, quatre douches chaque soir : chauffé avant,
    // pas après (l'eau descendait à 24 °C en cours de douche)
    NOW = at(0, '00:00');
    const ctx2 = winter({ temp: 55, humidity: 55, people: 4, peakToday: 300, peakTomorrow: 300,
        showers: daily(10, ['19:00', '19:45', '20:30', '21:15']) });
    const seen = new Set();
    runUntil(ctx2, at(10, '00:00'), (m) => { if (m && m.desired === 'on') seen.add(m.rule); });
    check('règle réserve utilisée', seen.has('plan_reserve'), [...seen].join(','));
    check('sans soleil : douches ≥ 40 °C', ctx2.stats.coldest >= 40, ctx2.stats.coldest.toFixed(1));
    const a = last.sensor.attributes;
    const nulls = Object.keys(a).filter(k => a[k] === null || a[k] === undefined || Number.isNaN(a[k]));
    check('aucun attribut nul', nulls.length === 0, nulls.join(', '));
    const size = JSON.stringify(last.sensor).length;
    check('payload < 16 ko', size < 16000, size + ' o');
});

console.log('\n' + pass + ' assertion(s) OK, ' + fail + ' en échec');
process.exit(fail ? 1 : 0);
