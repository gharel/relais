/**
 * Typographie (AGENTS.md) : espace insécable avant « : ; ! ? » dans tout texte affiché. Relit les
 * chaînes des sources (hors tests) avec l'analyseur de TypeScript et refuse une espace ordinaire à
 * cet endroit.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return sources(chemin);
    return /\.ts$/.test(nom) && !/\.test\.ts$/.test(nom) ? [chemin] : [];
  });
}

/** Textes des chaînes et des morceaux de gabarits d'un fichier. */
function chaines(chemin: string): string[] {
  const source = ts.createSourceFile(chemin, readFileSync(chemin, 'utf8'), ts.ScriptTarget.Latest, true);
  const textes: string[] = [];
  const visiter = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) textes.push(n.text);
    n.forEachChild(visiter);
  };
  visiter(source);
  return textes;
}

describe('typographie', () => {
  it('aucune espace ordinaire avant : ; ! ? dans un texte', () => {
    const fautes: string[] = [];
    for (const f of sources('src')) for (const c of chaines(f)) if (/ [:;!?](\s|$)/.test(c) && /\p{L}/u.test(c)) fautes.push(`${f} : ${c}`);
    expect(fautes).toEqual([]);
  });
});
