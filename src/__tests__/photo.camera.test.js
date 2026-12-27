// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");
const CAM = lire("src/components/PhotoCamera.jsx");
const STOCK = lire("src/components/Stock.jsx");
const SUIVI = lire("src/components/SuiviClient.jsx");

/* ════════════════════════════════════════════════════════════════
   LA PHOTO QUI ROUVRAIT L'APPLICATION — 27 décembre 2026.

   Sur le téléphone d'un client, sous Android : « quand on essaie de
   choisir une photo pour un article, ça rouvre l'application et puis
   ça prend pas. »

   `<input type="file" capture="environment">` ne prend pas de photo :
   il lance l'APPLICATION appareil photo du téléphone. Gollam passe à
   l'arrière-plan, Android le tue pour récupérer la mémoire que
   réclame la caméra, et la PWA redémarre à vide. La photo n'a nulle
   part où revenir.
   ════════════════════════════════════════════════════════════════ */

describe("on ne sort plus de l'application pour photographier", () => {
  it("plus aucun champ ne délègue la prise de vue au téléphone", () => {
    /* On cherche l'ATTRIBUT dans le CODE, pas le mot dans le fichier :
       les deux écrans gardent en commentaire l'explication de ce qui a
       été retiré et pourquoi, et cette mémoire-là doit pouvoir rester.
       On retire donc les commentaires avant de chercher. */
    const sansCommentaires = (src) => src.replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(sansCommentaires(STOCK)).not.toMatch(/\bcapture=/);
    expect(sansCommentaires(SUIVI)).not.toMatch(/\bcapture=/);
    // Et le garde-fou du garde-fou : le code retiré l'est bien.
    expect(sansCommentaires(STOCK)).toMatch(/type="file"/);
  });

  it("les deux écrans ouvrent l'appareil photo intégré", () => {
    expect(STOCK).toMatch(/onClick=\{\(\) => setCameraOuverte\(true\)\}/);
    expect(SUIVI).toMatch(/onClick=\{\(\) => setCameraOuverte\(true\)\}/);
    expect(STOCK).toMatch(/<PhotoCamera/);
    expect(SUIVI).toMatch(/<PhotoCamera/);
  });

  it("la galerie garde son sélecteur : elle n'a jamais posé de problème", () => {
    expect(STOCK).toMatch(/ref=\{refGalerie\} type="file" accept="image\/\*"/);
    expect(SUIVI).toMatch(/ref=\{refGal\} type="file" accept="image\/\*"/);
  });

  it("une photo prise et une photo choisie suivent le même chemin", () => {
    // Un seul traitement, donc un seul endroit où se tromper.
    expect(STOCK).toMatch(/const traiterPhoto = async \(f\)/);
    expect(SUIVI).toMatch(/const traiterPhoto = async \(f\)/);
    expect(STOCK).toMatch(/await traiterPhoto\(blob\)/);
    expect(SUIVI).toMatch(/await traiterPhoto\(blob\)/);
  });
});

describe("l'appareil photo intégré se tient bien", () => {
  it("il demande la caméra arrière", () => {
    expect(CAM).toMatch(/facingMode: \{ ideal: "environment" \}/);
  });

  it("il rend un blob, ce que compresserPhoto attend déjà", () => {
    expect(CAM).toMatch(/toBlob\(/);
    expect(CAM).toMatch(/"image\/jpeg"/);
  });

  it("il coupe le flux en sortant, dans tous les cas", () => {
    /* Un flux laissé ouvert garde la lampe allumée, vide la batterie
       et bloque le scanner de codes-barres de Gollam lui-même. */
    expect(CAM).toMatch(/getTracks\(\)\.forEach\(t => t\.stop\(\)\)/);
    expect(CAM).toMatch(/return \(\) => \{ annule = true; couper\(\); \}/);
  });

  it("il reste en ligne dans la page, sans plein écran natif", () => {
    // `playsInline` : sans lui, certains mobiles repassent en plein écran
    // natif — on retomberait dans le changement d'application qu'on évite.
    expect(CAM).toMatch(/playsInline/);
  });

  it("un refus ou une panne s'explique, et renvoie vers la galerie", () => {
    expect(CAM).toMatch(/NotAllowedError/);
    expect(CAM).toMatch(/NotFoundError/);
    expect(CAM).toMatch(/utilisé par une autre application/);
    expect(CAM).toMatch(/onGalerie/);
  });

  it("un téléphone trop ancien est prévenu au lieu d'un écran noir", () => {
    expect(CAM).toMatch(/navigator\.mediaDevices\?\.getUserMedia/);
    expect(CAM).toMatch(/ne permet pas de prendre la photo dans l'application/);
  });

  it("le geste retour ferme la caméra, comme tout panneau", () => {
    expect(CAM).toMatch(/useCouche\("photo-camera"/);
  });
});
