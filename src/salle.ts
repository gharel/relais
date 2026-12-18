/**
 * Une salle sur le réseau : un canal par relais, tous ouverts à la fois. Garde l'état valide de plus
 * haute version reçu de n'importe quel relais, et publie partout.
 */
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
}

function ouvrirCanaux(code: string, ecoute: Ecoute): Canal[] {
  const boite = boiteMqtt(code);
  if (fauxActif()) return RELAIS.map((_, i) => canalFaux(i, sujetMqtt(code), ecoute, boite));
  return [...RELAIS_MQTT.map((_, i) => canalMqtt(i, sujetMqtt(code), ecoute, boite)), ...RELAIS_NTFY.map((_, i) => canalNtfy(i, code, ecoute))];
}

export class Salle {
  readonly canaux: Canal[];
  private courant: Etat | null = null;
  private texte: string | null = null;

  constructor(
    readonly code: string,
    private options: Options,
  ) {
    const ecoute: Ecoute = {
      recevoir: (texte) => this.recevoir(texte),
      statut: () => this.options.onStatut?.(),
    };
    if (options.onEnvoi) ecoute.boite = options.onEnvoi;
    this.canaux = ouvrirCanaux(code, ecoute);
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

  /** Dépose un envoi d'apprenant dans la boîte, sur tous les relais. */
  deposer(texte: string) {
    const cle = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    for (const c of this.canaux) c.deposer(texte, cle);
  }

  relire() {
    for (const c of this.canaux) c.relire();
  }

  joignables() {
    return this.canaux.filter((c) => c.etat === 'ok').length;
  }

  fermer() {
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
