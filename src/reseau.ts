/**
 * Les relais publics : six courtiers MQTT sur WebSocket (repris de Quiz) et deux serveurs ntfy
 * publics (HTTP, port 443). ntfy.sh lui-même refuse tout envoi venant d'une page web (403
 * « blocked » dès qu'il y a une origine, vérifié le 18 décembre 2026) : il n'est pas utilisé.
 * Tous sont utilisés à la fois : le formateur publie partout, l'apprenant écoute partout et garde
 * l'état de plus haute version. Un seul relais joignable suffit.
 */
import type { MqttClient } from 'mqtt';
import { Assembleur, emballer } from './paquets';

export type EtatCanal = 'connexion' | 'ok' | 'hs';

export interface DescriptionRelais {
  nom: string;
  detail: string;
}

export const RELAIS_MQTT = [
  { nom: 'EMQX', detail: 'MQTT', url: 'wss://broker.emqx.io:8084/mqtt' },
  { nom: 'HiveMQ', detail: 'MQTT', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { nom: 'shiftr.io', detail: 'MQTT · 443', url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' },
  { nom: 'Mosquitto', detail: 'MQTT', url: 'wss://test.mosquitto.org:8081/mqtt' },
  { nom: 'TBMQ', detail: 'MQTT · 443', url: 'wss://demo.tbmq.io:443/mqtt', username: 'demo' },
  { nom: 'ConnectMQ', detail: 'MQTT', url: 'wss://broker.connectmq.com:8084/mqtt' },
];
export const RELAIS_NTFY = [
  { nom: 'adminforge', detail: 'ntfy · 443', url: 'https://ntfy.adminforge.de' },
  { nom: 'tchncs', detail: 'ntfy · 443', url: 'https://push.tchncs.de' },
];
export const RELAIS: DescriptionRelais[] = [...RELAIS_MQTT, ...RELAIS_NTFY];

export const RACINE = 'skazy-relais/v1';
export const sujetMqtt = (code: string) => `${RACINE}/${code}/etat`;
export const sujetNtfy = (code: string) => `skazy-relais-v1-${code}`;

export interface Canal {
  readonly nom: string;
  readonly etat: EtatCanal;
  /** Publie l'état (texte JSON). `periodique` : republication de routine, que ntfy ignore s'il l'a déjà. */
  publier(texte: string, version: number, periodique?: boolean): void;
  /** Relit l'état conservé (retour sur l'onglet, sortie de veille). */
  relire(): void;
  fermer(): void;
}

export interface Ecoute {
  /** Un message reçu (texte JSON) et le sujet MQTT d'où il vient. */
  recevoir: (texte: string, sujet: string) => void;
  statut: () => void;
}

/** Délai croissant entre deux tentatives, 30 s au plus. */
export const delaiSuivant = (delai: number) => Math.min(30_000, Math.max(1000, delai * 2));

let moduleMqtt: Promise<typeof import('mqtt')> | null = null;
/** Charge MQTT.js une seule fois (et de nouveau après un échec). */
export function chargerMqtt() {
  moduleMqtt ??= import('mqtt').catch((e) => {
    moduleMqtt = null;
    throw e;
  });
  return moduleMqtt;
}

export function canalMqtt(index: number, sujet: string, ecoute: Ecoute): Canal {
  const relais = RELAIS_MQTT[index];
  let etat: EtatCanal = 'connexion';
  let client: MqttClient | null = null;
  let ferme = false;
  let delai = 1000;
  let dernier: string | null = null;

  const changer = (e: EtatCanal) => {
    if (e !== etat) {
      etat = e;
      ecoute.statut();
    }
  };

  chargerMqtt()
    .then(({ default: mqtt }) => {
      if (ferme) return;
      client = mqtt.connect(relais.url, {
        username: relais.username,
        password: relais.password,
        clientId: `skr_${Math.random().toString(36).slice(2, 12)}`,
        keepalive: 30,
        reconnectPeriod: delai,
        connectTimeout: 8000,
        clean: true,
      });
      client.on('connect', () => {
        delai = 1000;
        client!.options.reconnectPeriod = delai;
        changer('ok');
        client!.subscribe(sujet, { qos: 1 });
        // Le formateur répare le relais : son dernier état y est republié à chaque connexion.
        if (dernier !== null) client!.publish(sujet, dernier, { qos: 1, retain: true });
      });
      client.on('close', () => {
        changer('hs');
        delai = delaiSuivant(delai);
        if (client) client.options.reconnectPeriod = delai;
      });
      client.on('error', () => changer('hs'));
      client.on('message', (s, charge) => {
        if (charge.length) ecoute.recevoir(charge.toString(), s);
      });
    })
    .catch(() => changer('hs'));

  return {
    nom: relais.nom,
    get etat() {
      return etat;
    },
    publier(texte) {
      dernier = texte;
      if (client?.connected) client.publish(sujet, texte, { qos: 1, retain: true });
    },
    relire() {
      if (!client) return;
      if (client.connected) {
        // Se réabonner fait renvoyer le message conservé.
        client.unsubscribe(sujet, () => client?.subscribe(sujet, { qos: 1 }));
      } else if (!client.reconnecting) {
        client.reconnect();
      }
    },
    fermer() {
      ferme = true;
      client?.end(true);
    },
  };
}

export function canalNtfy(index: number, code: string, ecoute: Ecoute): Canal {
  const relais = RELAIS_NTFY[index];
  const sujet = sujetNtfy(code);
  const base = `${relais.url}/${sujet}`;
  const assembleur = new Assembleur();
  let etat: EtatCanal = 'connexion';
  let source: EventSource | null = null;
  let ferme = false;
  let delai = 1000;
  let relance: number | undefined;
  /** Plus haute version déjà vue sur ce serveur ntfy (envoyée ou reçue). */
  let vue = 0;
  let enAttente: { texte: string; version: number } | null = null;
  let envoi = false;

  const changer = (e: EtatCanal) => {
    if (e !== etat) {
      etat = e;
      ecoute.statut();
    }
  };

  const traiter = async (message: string) => {
    const texte = await assembleur.recevoir(message);
    if (texte === null) return;
    const version = Number(message.split(' ')[1]);
    if (version > vue) vue = version;
    ecoute.recevoir(texte, sujet);
  };

  const ouvrir = () => {
    if (ferme) return;
    source?.close();
    source = new EventSource(`${base}/sse?since=12h`);
    source.onopen = () => {
      delai = 1000;
      changer('ok');
    };
    source.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data) as { event?: string; message?: string };
        if (m.event === 'message' && typeof m.message === 'string') void traiter(m.message);
      } catch {
        /* message illisible : ignoré */
      }
    };
    source.onerror = () => {
      changer('hs');
      // EventSource se reconnecte seul, sauf s'il a abandonné : on relance alors avec un délai croissant.
      if (source?.readyState === EventSource.CLOSED) {
        window.clearTimeout(relance);
        relance = window.setTimeout(ouvrir, delai);
        delai = delaiSuivant(delai);
      }
    };
  };

  const envoyer = async () => {
    if (envoi || !enAttente || ferme) return;
    envoi = true;
    const { texte, version } = enAttente;
    try {
      for (const paquet of await emballer(texte, version)) {
        const rep = await fetch(base, { method: 'POST', body: paquet });
        if (!rep.ok) throw new Error(String(rep.status));
      }
      if (version > vue) vue = version;
      if (enAttente?.version === version) enAttente = null;
      changer('ok');
    } catch {
      changer('hs');
      window.setTimeout(() => void envoyer(), (delai = delaiSuivant(delai)));
    } finally {
      envoi = false;
      if (enAttente && enAttente.version !== version) void envoyer();
    }
  };

  ouvrir();

  return {
    nom: relais.nom,
    get etat() {
      return etat;
    },
    publier(texte, version, periodique = false) {
      // ntfy garde au moins 12 h de messages et limite les envois : pas de republication de routine inutile.
      if (periodique && vue >= version) return;
      enAttente = { texte, version };
      void envoyer();
    },
    relire() {
      if (ferme) return;
      if (!source || source.readyState === EventSource.CLOSED) ouvrir();
      fetch(`${base}/json?poll=1&since=12h`)
        .then((r) => (r.ok ? r.text() : ''))
        .then(async (lignes) => {
          for (const ligne of lignes.split('\n')) {
            if (!ligne.trim()) continue;
            const m = JSON.parse(ligne) as { event?: string; message?: string };
            if (m.event === 'message' && typeof m.message === 'string') await traiter(m.message);
          }
        })
        .catch(() => {});
    },
    fermer() {
      ferme = true;
      window.clearTimeout(relance);
      source?.close();
    },
  };
}
