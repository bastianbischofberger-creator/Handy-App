/* Handy-Alarm: verschickt beim neuen Alarm eine Push-Meldung an alle angemeldeten Handys.
   Läuft als Firebase Cloud Function (braucht den «Blaze»-Tarif, bei dieser Menge praktisch gratis).
   Region Zürich (europe-west6). Ablauf: neues Dokument in al_alarme → Tokens aus al_geraete → FCM.
   Für die spätere native App (Capacitor) sind die Einstellungen für iPhone (Critical Alert) und Android
   (Alarm-Kanal) schon vorbereitet; die Web-App nutzt nur den «webpush»-Teil. */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
initializeApp();

exports.handyAlarm = onDocumentCreated({ document: 'al_alarme/{aid}', region: 'europe-west6' }, async ev => {
  const a = ev.data && ev.data.data(); if (!a || !a.aktiv) return;
  const db = getFirestore();
  const devs = await db.collection('al_geraete').get();
  const ziele = devs.docs.map(d => ({ ref: d.ref, tok: d.get('push.tok'), typ: d.get('push.typ') })).filter(x => x.tok);
  if (!ziele.length) return;
  const title = '🚨 ' + (a.test ? 'TEST · ' : '') + (a.stw || 'Alarm');
  const body = [a.adr, a.bem].filter(Boolean).join(' – ');
  const aid = ev.params.aid;
  for (let i = 0; i < ziele.length; i += 500) {
    const teil = ziele.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: teil.map(x => x.tok),
      data: { title, body, aid },
      webpush: { headers: { Urgency: 'high', TTL: '3600' } },
      android: { priority: 'high', notification: { title, body, channelId: 'alarm', sound: 'alarm' } },
      apns: { headers: { 'apns-priority': '10' }, payload: { aps: { alert: { title, body }, sound: { critical: 1, name: 'alarm.caf', volume: 1.0 } } } }
    });
    // Ungültige Tokens (App gelöscht, Erlaubnis entzogen) entfernen
    await Promise.all(res.responses.map((r, k) => !r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error && r.error.code || '')
      ? teil[k].ref.update({ push: null }).catch(() => {}) : null));
  }
});
