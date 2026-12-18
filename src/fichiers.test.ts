import { describe, expect, it } from 'vitest';
import { apercu, controler, tailleLisible, typeReel } from './fichiers';

describe('documents', () => {
  it('n’accepte que les types autorisés, 10 Mo au plus', () => {
    expect(controler({ name: 'cours.pdf', size: 1000 })).toBeNull();
    expect(controler({ name: 'Tableau.XLSX', size: 1000 })).toBeNull();
    expect(controler({ name: 'exercice.zip', size: 1000 })).toBeNull();
    expect(controler({ name: 'setup.exe', size: 1000 })).toMatch(/non accepté/);
    expect(controler({ name: 'script.ps1', size: 1000 })).toMatch(/non accepté/);
    expect(controler({ name: 'sans-extension', size: 1000 })).toMatch(/non accepté/);
    expect(controler({ name: 'video.pdf', size: 11 * 1024 * 1024 })).toMatch(/trop lourd/);
  });
  it('n’affiche que les images et le PDF, jamais le SVG ni le HTML', () => {
    expect(apercu('a.png')).toBe('image');
    expect(apercu('a.pdf')).toBe('pdf');
    expect(apercu('a.svg')).toBeNull();
    expect(apercu('a.html')).toBeNull();
    expect(typeReel(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe('image/png');
    expect(typeReel(Uint8Array.from([0x25, 0x50, 0x44, 0x46]))).toBe('application/pdf');
    expect(typeReel(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  });
  it('taille lisible', () => {
    expect(tailleLisible(500)).toBe('500 o');
    expect(tailleLisible(2048)).toBe('2 Ko');
    expect(tailleLisible(2.4 * 1024 * 1024)).toMatch(/^2,4\s?Mo$/);
  });
});
