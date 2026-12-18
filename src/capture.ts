/**
 * Capture de l'écran du formateur (spec 003) : `getDisplayMedia` sans son, une vérification par
 * seconde (minuteur dans un Worker, que le navigateur ne ralentit pas quand l'onglet est caché),
 * une image JPEG seulement si l'écran a changé, au débit permis.
 */
import { delaiApres, MAX_IMAGE, pointsChanges, type Image } from './ecran';

export const partagePossible = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

const LARGEUR_VIGNETTE = 160;
const HAUTEUR_VIGNETTE = 90;

interface Options {
  onImage: (image: Image) => void;
  onFin: () => void;
}

/** Un minuteur d'une seconde, dans un Worker si possible. */
function minuteur(fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000);'], { type: 'text/javascript' }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = fn;
    return () => w.terminate();
  } catch {
    const id = window.setInterval(fn, 1000);
    return () => window.clearInterval(id);
  }
}

const versBlob = (c: HTMLCanvasElement, qualite: number) =>
  new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', qualite));

export class PartageEcran {
  readonly video: HTMLVideoElement;
  private flux: MediaStream | null = null;
  private arretMinuteur: (() => void) | null = null;
  private vignettePrecedente: Uint8Array | null = null;
  private prochaine = 0;
  private occupe = false;
  private fini = false;

  constructor(private options: Options) {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.className = 'apercu-ecran';
    this.video.setAttribute('aria-label', 'Aperçu de l’écran partagé');
  }

  /** Demande l'écran à partager ; lève une erreur si la personne refuse. */
  async demarrer() {
    this.flux = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
    const piste = this.flux.getVideoTracks()[0];
    piste.addEventListener('ended', () => this.arreter());
    this.video.srcObject = this.flux;
    await this.video.play().catch(() => {});
    this.arretMinuteur = minuteur(() => void this.regarder());
    void this.regarder();
  }

  private async image(): Promise<CanvasImageSource | null> {
    const piste = this.flux?.getVideoTracks()[0];
    // ImageCapture (Chrome, Edge) lit l'image même quand l'onglet est caché.
    const IC = (window as unknown as { ImageCapture?: new (p: MediaStreamTrack) => { grabFrame(): Promise<ImageBitmap> } }).ImageCapture;
    if (IC && piste) {
      try {
        return await new IC(piste).grabFrame();
      } catch {
        /* repli sur la vidéo */
      }
    }
    return this.video.videoWidth ? this.video : null;
  }

  private async regarder() {
    if (this.fini || this.occupe || Date.now() < this.prochaine) return;
    this.occupe = true;
    try {
      const source = await this.image();
      if (!source) return;
      const l0 = 'videoWidth' in source ? source.videoWidth : (source as ImageBitmap).width;
      const h0 = 'videoHeight' in source ? source.videoHeight : (source as ImageBitmap).height;
      if (!l0 || !h0) return;
      // Vignette en niveaux de gris : l'écran a-t-il changé ?
      const v = document.createElement('canvas');
      v.width = LARGEUR_VIGNETTE;
      v.height = HAUTEUR_VIGNETTE;
      const cv = v.getContext('2d', { willReadFrequently: true })!;
      cv.drawImage(source, 0, 0, v.width, v.height);
      const rgba = cv.getImageData(0, 0, v.width, v.height).data;
      const gris = new Uint8Array(v.width * v.height);
      for (let i = 0; i < gris.length; i++) gris[i] = (rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2]) / 10;
      if (!pointsChanges(this.vignettePrecedente, gris)) {
        if ('close' in source) (source as ImageBitmap).close();
        return;
      }
      // Image JPEG : 1 600 px de large au plus ; plus petite ou moins fine si elle dépasse 256 Ko.
      let blob: Blob | null = null;
      let largeur = 0;
      let hauteur = 0;
      for (const [max, qualite] of [
        [1600, 0.7],
        [1600, 0.5],
        [1280, 0.5],
        [1024, 0.45],
      ] as const) {
        const r = Math.min(1, max / l0);
        largeur = Math.round(l0 * r);
        hauteur = Math.round(h0 * r);
        const c = document.createElement('canvas');
        c.width = largeur;
        c.height = hauteur;
        c.getContext('2d')!.drawImage(source, 0, 0, largeur, hauteur);
        blob = await versBlob(c, qualite);
        if (blob && blob.size <= MAX_IMAGE) break;
        blob = null;
      }
      if ('close' in source) (source as ImageBitmap).close();
      if (!blob || this.fini) return;
      const octets = new Uint8Array(await blob.arrayBuffer());
      this.vignettePrecedente = gris;
      this.prochaine = Date.now() + delaiApres(octets.length);
      this.options.onImage({ n: Date.now(), largeur, hauteur, octets });
    } finally {
      this.occupe = false;
    }
  }

  arreter() {
    if (this.fini) return;
    this.fini = true;
    this.arretMinuteur?.();
    for (const p of this.flux?.getTracks() ?? []) p.stop();
    this.video.srcObject = null;
    this.options.onFin();
  }
}
