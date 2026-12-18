/**
 * Une salle sur le réseau : un canal par relais, tous ouverts à la fois. Garde l'état valide de plus
 * haute version reçu de n'importe quel relais, et publie partout.
 */
import { AssembleurEcran, decouper, lireMorceau, type Image } from './ecran';
import { canalFaux, fauxActif } from './faux-reseau';
import { estActive, valider, type Etat } from './modele';
import { boiteMqtt, canalMqtt, canalNtfy, RELAIS, RELAIS_MQTT, RELAIS_NTFY, RACINE, sujetMqtt, type Canal, type Ecoute } from './reseau';

export interface Options {
  /** Un état plus récent que le dernier connu est arrivé. */
  onEtat: (etat: Etat) => void;
  /** Un relais a changé d'état (joignable ou non). */
  onStatut?: () => void;
  /** Formateur seulement : un envoi d'apprenant reçu dans la boîte (texte JSON brut, à valider). */
  onEnvoi?: (texte: string) => void;
  /** Apprenant : une image de l'écran partagé. */
  onEcran?: (image: Image) => void;
  /** Formateur seulement : un signe de vie d'apprenant (texte brut, à valider). */
  onPresence?: (texte: string) => void;
}

/** Sans image 8 s après le choix d'un relais pour l'écran : on passe au suivant. */
const ATTENTE_ECRAN = 8000;

function ouvrirCanaux(code: string, ecoute: Ecoute): Canal[] {
  const boite = boiteMqtt(code);
  if (fauxActif()) return RELAIS.map((_, i) => canalFaux(i, sujetMqtt(code), ecoute, boite));
  return [...RELAIS_MQTT.map((_, i) => canalMqtt(i, sujetMqtt(code), ecoute, boite)), ...RELAIS_NTFY.map((_, i) => canalNtfy(i, code, ecoute))];
}

export class Salle {
  readonly canaux: Canal[];
  private courant: Etat | null = null;
  private texte: string | null = null;
  /** Écran partagé : un seul relais MQTT écouté, tiré au hasard, pour répartir la charge. */
  private ordreEcran: number[] = [];
  private elu = -1;
  private ecranActif = false;
  private depuisElu = 0;
  private imageRecue = false;
  private veilleEcran: number | undefined;
  private assembleurEcran = new AssembleurEcran();

  constructor(
    readonly code: string,
    private options: Options,
  ) {
    const ecoute: Ecoute = {
      recevoir: (texte) => this.recevoir(texte),
      statut: () => {
        this.verifierEcran();
        this.options.onStatut?.();
      },
      ecran: (m) => {
        if (!this.ecranActif) return;
        // Un morceau valide, même d'une image déjà vue, prouve que ce relais porte l'écran.
        if (lireMorceau(m)) this.imageRecue = true;
        const image = this.assembleurEcran.recevoir(m);
        if (image) this.options.onEcran?.(image);
      },
    };
    if (options.onEnvoi) ecoute.boite = options.onEnvoi;
    if (options.onPresence) ecoute.presence = options.onPresence;
    this.canaux = ouvrirCanaux(code, ecoute);
    this.ordreEcran = RELAIS_MQTT.map((_, i) => i).sort(() => Math.random() - 0.5);
  }

  private recevoir(texte: string) {
    let brut: unknown;
    try {
      brut = JSON.parse(texte);
    } catch {
      return;
    }
    const etat = valider(brut, this.code);
    if (!etat || (this.courant && etat.version <= this.courant.version)) return;
    this.courant = etat;
    this.options.onEtat(etat);
  }

  /** Dernier état connu (reçu ou publié). */
  get etat() {
    return this.courant;
  }

  /** Part d'un état gardé sur l'appareil : seuls les états plus récents le remplaceront. */
  amorcer(etat: Etat) {
    if (!this.courant || etat.version > this.courant.version) this.courant = etat;
  }

  publier(etat: Etat, periodique = false) {
    this.courant = etat;
    this.texte = JSON.stringify(etat);
    for (const c of this.canaux) c.publier(this.texte, etat.version, periodique);
  }

  /** Formateur : publie une image de l'écran partagé sur tous les relais MQTT (null : efface). */
  publierEcran(image: Image | null) {
    const morceaux = image ? decouper(image) : null;
    for (const c of this.canaux) c.publierEcran(morceaux);
  }

  /** Apprenant : écoute l'écran partagé sur un seul relais, choisi au hasard parmi ceux qui répondent. */
  ecouterEcran(oui: boolean) {
    if (oui === this.ecranActif) return;
    this.ecranActif = oui;
    if (oui) {
      this.veilleEcran = window.setInterval(() => this.verifierEcran(), 2000);
      this.verifierEcran();
    } else {
      window.clearInterval(this.veilleEcran);
      if (this.elu >= 0) this.canaux[this.elu].ecouterEcran(false);
      this.elu = -1;
      this.assembleurEcran = new AssembleurEcran();
    }
  }

  /** Change de relais pour l'écran si le relais écouté ne répond plus, ou n'a rien donné en 8 s. */
  private verifierEcran() {
    if (!this.ecranActif) return;
    const ok = (i: number) => this.canaux[i]?.etat === 'ok' && this.canaux[i].porteEcran;
    const muet = this.elu >= 0 && !this.imageRecue && Date.now() - this.depuisElu > ATTENTE_ECRAN;
    if (this.elu >= 0 && ok(this.elu) && !muet) return;
    const depart = this.elu >= 0 ? this.ordreEcran.indexOf(this.elu) + 1 : 0;
    const candidats = this.ordreEcran.map((_, k) => this.ordreEcran[(depart + k) % this.ordreEcran.length]);
    const suivant = candidats.find((i) => ok(i) && i !== this.elu) ?? (this.elu >= 0 && ok(this.elu) ? this.elu : -1);
    if (suivant === this.elu) {
      if (muet) this.depuisElu = Date.now();
      return;
    }
    if (this.elu >= 0) this.canaux[this.elu].ecouterEcran(false);
    this.elu = suivant;
    this.depuisElu = Date.now();
    this.imageRecue = false;
    if (suivant >= 0) this.canaux[suivant].ecouterEcran(true);
  }

  /** Nom du relais qui porte l'écran chez cet apprenant. */
  get relaisEcran() {
    return this.elu >= 0 ? this.canaux[this.elu].nom : null;
  }

  /** Dépose un envoi d'apprenant dans la boîte, sur tous les relais. */
  deposer(texte: string) {
    const cle = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    for (const c of this.canaux) c.deposer(texte, cle);
  }

  /** Apprenant : signe de vie sur tous les relais MQTT (spec 004). */
  signaler(texte: string) {
    for (const c of this.canaux) c.signaler(texte);
  }

  relire() {
    for (const c of this.canaux) c.relire();
  }

  joignables() {
    return this.canaux.filter((c) => c.etat === 'ok').length;
  }

  fermer() {
    window.clearInterval(this.veilleEcran);
    for (const c of this.canaux) c.fermer();
  }
}

/**
 * Cherche les codes déjà pris : un abonnement à toutes les salles sur chaque relais MQTT renvoie
 * leurs messages conservés. Rend les codes des salles actives vues pendant `dureeMs`.
 */
export function sonderCodesPris(dureeMs = 3500): Promise<{ pris: Set<string>; joignables: number }> {
  return new Promise((resoudre) => {
    const pris = new Map<string, Etat>();
    const motif = `${RACINE}/+/etat`;
    const ecoute: Ecoute = {
      recevoir: (texte, sujet) => {
        const code = sujet.split('/')[2];
        try {
          const etat = valider(JSON.parse(texte), code);
          if (etat && (!pris.has(code) || pris.get(code)!.version < etat.version)) pris.set(code, etat);
        } catch {
          /* ignoré */
        }
      },
      statut: () => {},
    };
    const canaux = fauxActif()
      ? RELAIS_MQTT.map((_, i) => canalFaux(i, motif, ecoute))
      : RELAIS_MQTT.map((_, i) => canalMqtt(i, motif, ecoute));
    window.setTimeout(() => {
      const joignables = canaux.filter((c) => c.etat === 'ok').length;
      canaux.forEach((c) => c.fermer());
      const actifs = [...pris].filter(([, e]) => estActive(e)).map(([c]) => c);
      resoudre({ pris: new Set(actifs), joignables });
    }, dureeMs);
  });
}
