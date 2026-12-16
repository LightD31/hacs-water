// === Douches (humidité de la salle de bain) et occupation de la maison ===
// L'eau chaude sert surtout aux douches, et la sonde du ballon ne les voit pas :
// l'eau froide entre par le bas, la sonde reste à ≈ 0,2 °C près jusqu'à ce que
// le front froid l'atteigne, deux ou trois douches plus tard. L'humidité de la
// salle de bain, elle, monte de 5 à 20 points en quelques minutes.
//
// Ce nœud compte les douches et les personnes présentes. Le nœud Apprentissage
// en tire l'énergie réellement stockée, le nœud Planifier la réserve à garder.
// Capteur d'humidité absent ou muet : msg.showerAware = false, et la suite du
// flow se comporte comme sans ce nœud.

const STORE = 'file';
function getF(k) { try { return flow.get(k, STORE); } catch (e) { return flow.get(k); } }
function setF(k, v) { try { flow.set(k, v, STORE); } catch (e) { flow.set(k, v); } }

const g = global.get('homeassistant').homeAssistant.states;
const eStr = (k, def) => {
    const v = env.get(k);
    return (v === undefined || v === null || v === '') ? def : String(v);
};
const eNum = (k, def) => {
    const v = parseFloat(env.get(k));
    return isNaN(v) ? def : v;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const numState = (id) => {
    const v = parseFloat(g[id]?.state);
    return isFinite(v) ? v : null;
};
const now = msg.now;
const MIN = 60000, H = 3600000, DAY = 24 * H;

const RISE_PTS = clamp(eNum('SHOWER_RISE', 4), 2, 20); // points d'humidité gagnés…
const RISE_WINDOW_MS = 20 * MIN;      // … en moins de 20 min
const DROP_END_PTS = 3;               // redescente qui clôt une douche
const PEAK_HOLD_MS = 20 * MIN;        // sans nouveau pic : douche close
const LONG_AFTER_MIN = 20;            // montée plus longue : compte davantage
const MAX_SIZE = 2;                   // une douche compte au plus pour deux
const HUMI_GRACE_MS = 6 * H;          // capteur muet plus longtemps : ignoré
const AWAY_DELAY_MS = 2 * H;          // un départ ne compte qu'après 2 h
const RATE_TAU_MS = 14 * DAY;         // mémoire du rythme des douches
const PRIOR_DAYS = 5;                 // poids de la valeur de départ
const PRIOR_RATE = 1.5;               // douches par personne et par jour
const LOG_MAX = 120;                  // ≈ deux mois, pour les habitudes horaires

const lastRun = getF('showerLastRun');
const dtMs = lastRun ? clamp(now - lastRun, 0, 10 * MIN) : 0;
setF('showerLastRun', now);

// --- Humidité : points distincts des 20 dernières minutes ---
const humi = numState(eStr('SHOWER_HUMIDITY_SENSOR', 'sensor.timmerflotte_2_humidite'));
let humiSeenAt = getF('humiSeenAt') || 0;
if (humi !== null) { humiSeenAt = now; setF('humiSeenAt', now); }
msg.humidity = humi;
// Une absence de quelques heures (pile, redémarrage) ne remet pas en cause ce
// que l'on sait déjà du ballon ; au-delà, des douches ont pu passer inaperçues.
msg.showerAware = humiSeenAt > 0 && now - humiSeenAt <= HUMI_GRACE_MS;

let trail = (getF('humiTrail') || []).filter(p => now - p.t <= RISE_WINDOW_MS);
let cur = getF('showerCurrent') || null;
let log = getF('showerLog') || [];
msg.showerDrawn = 0;      // équivalent douches tirées pendant ce tick
let started = false;

if (humi !== null) {
    if (cur) {
        if (humi > cur.peak + 0.3) {
            cur.peak = humi;
            cur.peakAt = now;
            // Montée prolongée (douche longue, ou deux de suite) : le surplus
            // est compté au fil de l'eau.
            const size = clamp((now - cur.t) / MIN / LONG_AFTER_MIN, 1, MAX_SIZE);
            if (size > cur.size) {
                msg.showerDrawn = size - cur.size;
                cur.size = size;
                if (log.length) log[log.length - 1].size = Math.round(size * 10) / 10;
            }
        } else if (humi <= cur.peak - DROP_END_PTS || now - cur.peakAt >= PEAK_HOLD_MS) {
            cur = null;
            trail = [];       // une nouvelle douche se mesure depuis ce creux
        }
    } else if (trail.length && humi - Math.min(...trail.map(p => p.v)) >= RISE_PTS) {
        cur = { t: now, peak: humi, peakAt: now, size: 1 };
        msg.showerDrawn = 1;
        started = true;
    }
    trail.push({ t: now, v: humi });
} else if (cur && now - cur.peakAt >= PEAK_HOLD_MS) {
    cur = null;
}
setF('humiTrail', trail);
setF('showerCurrent', cur);
msg.showerNow = cur !== null;

// --- Occupation : nombre de personnes suivies à la maison ---
// zone.home publie ce nombre. Une arrivée compte tout de suite, un départ après
// 2 h : les téléphones en veille passent absents quelques minutes, la nuit.
const rawPeople = numState(eStr('OCCUPANCY_ENTITY', 'zone.home'));
let occ = (getF('occTrail') || []);
if (rawPeople !== null) {
    const n = clamp(Math.round(rawPeople), 0, 20);
    if (!occ.length || occ[occ.length - 1].n !== n) occ.push({ t: now, n: n });
}
// Garde les changements des 2 dernières heures, plus l'état en vigueur avant
while (occ.length > 1 && occ[1].t <= now - AWAY_DELAY_MS) occ.shift();
setF('occTrail', occ);
msg.people = rawPeople !== null && occ.length ? Math.max(...occ.map(p => p.n)) : null;

// --- Journal et rythme des douches ---
if (started) {
    setF('lastShowerAt', now);
    log.push({ t: now, size: 1, people: msg.people });
    if (log.length > LOG_MAX) log = log.slice(-LOG_MAX);
}
setF('showerLog', log);
msg.lastShowerAt = getF('lastShowerAt') || null;
const midnight = new Date(now).setHours(0, 0, 0, 0);
msg.showersToday = log.filter(s => s.t >= midnight).length;

// Moyenne pondérée sur ≈ 14 jours : douches / personnes·jours. Suivie aussi par
// jour sans distinction de personnes, pour quand l'occupation est illisible.
let rate = getF('showerRate');
if (!rate) {
    rate = { n: PRIOR_RATE * PRIOR_DAYS, personDays: PRIOR_DAYS, house: PRIOR_RATE * PRIOR_DAYS, days: PRIOR_DAYS };
}
if (dtMs > 0 && humi !== null) {
    const k = Math.exp(-dtMs / RATE_TAU_MS);
    rate.house = rate.house * k + msg.showerDrawn;
    rate.days = rate.days * k + dtMs / DAY;
    if (msg.people !== null) {
        // Douche alors que personne n'est suivi à la maison (invité, téléphone
        // resté ailleurs) : comptée pour une personne.
        const heads = msg.people > 0 ? msg.people : (msg.showerDrawn > 0 ? 1 : 0);
        rate.n = rate.n * k + msg.showerDrawn;
        rate.personDays = rate.personDays * k + heads * dtMs / DAY;
    }
}
setF('showerRate', rate);
msg.showersPerPerson = clamp(rate.n / Math.max(rate.personDays, 0.5), 0.3, 4);
const perHouse = clamp(rate.house / Math.max(rate.days, 0.5), 0.3, 12);

// --- Mode vacances (helpers HA) ---
// Choix explicite : il vaut dès l'activation, sans attendre 24 h de maison vide,
// et suspend aussi l'anti-légionelle (refaite avant le retour). Il cesse à la
// date de retour si elle est renseignée, ou dès qu'une personne ou une douche
// est vue APRÈS un départ constaté : une douche entre l'activation et le départ
// ne l'annule pas. Un téléphone resté à la maison cache le départ : 36 h sans
// douche en tiennent lieu, et seule une douche signe alors le retour.
const vacE = g[eStr('VACATION_SWITCH', 'input_boolean.mode_vacances')]?.state;
let vac = getF('vacation') || null;
if (vacE === 'on' && !vac) vac = { onAt: now, left: false, back: null };
else if (vacE === 'off') vac = null;
// Illisible ou absent (redémarrage HA) : état conservé, sinon un retour déjà
// constaté serait oublié et l'eau chaude recoupée. Helper supprimé : 1 h.
if (vac) {
    if (vacE === 'on') vac.seenAt = now;
    else if (now - vac.seenAt > H) vac = null;
}
let returnAt = null;
if (vac) {
    const id = eStr('VACATION_RETURN', 'input_datetime.retour_vacances');
    const ts = parseFloat(g[id]?.attributes?.timestamp) * 1000;
    // Date antérieure à l'activation : reste des vacances précédentes, ignorée
    if (isFinite(ts) && ts > vac.onAt) returnAt = ts;
    if (msg.people === 0) vac.left = true;
    const quiet = msg.showerAware && now - Math.max(vac.onAt, vac.lastShower || 0) >= 36 * H;
    if (!vac.back && ((vac.left && rawPeople !== null && rawPeople > 0)
        || ((vac.left || quiet) && msg.showerDrawn > 0))) vac.back = now;
    if (msg.showerDrawn > 0) vac.lastShower = now;
}
setF('vacation', vac);
// Date passée : recalculé à chaque tick, une date repoussée relance le mode
const returnPassed = returnAt !== null && now >= returnAt;
msg.vacationOn = vac !== null;
msg.vacationActive = vac !== null && !vac.back && !returnPassed;
msg.vacationBackAt = vac === null ? null : vac.back || (returnPassed ? returnAt : null);
msg.vacationReturnAt = msg.vacationActive ? returnAt : null;

// --- Maison vide ---
// Personne de suivi et aucune douche depuis 24 h : le réseau ne chauffe plus
// pour le confort ni pour le minimum. Une arrivée ou une douche l'annule
// aussitôt. Jamais sans capteur d'humidité : lui seul contredit des téléphones
// muets ou des personnes non suivies.
const EMPTY_MS = Math.max(0, eNum('EMPTY_HOUSE_HOURS', 24)) * H;
let emptySince = getF('emptySince') || null;
if (rawPeople !== null && rawPeople > 0) emptySince = null;
else if (rawPeople !== null && !emptySince) emptySince = now;
if (msg.showerDrawn > 0) emptySince = null;
// Retour de vacances annoncé mais personne encore : les 24 h repartent de là
if (emptySince && msg.vacationBackAt > emptySince) emptySince = msg.vacationBackAt;
setF('emptySince', emptySince);
msg.houseEmpty = EMPTY_MS > 0 && msg.showerAware && humi !== null && rawPeople === 0
    && emptySince !== null && now - emptySince >= EMPTY_MS;

msg.away = msg.houseEmpty || msg.vacationActive;

// Douches attendues par jour. Au moins une personne tant que la maison n'est
// pas déclarée vide.
msg.showersPerDay = !msg.showerAware || msg.away ? 0
    : msg.people === null ? perHouse
        : msg.showersPerPerson * Math.max(1, msg.people);

return msg;
