import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Gemeinsame Grundlage aller Level: Kollision, Projektile, Gegnerverwaltung,
// Interaktionen und Funkmeldungen. Jedes Level erbt hiervon.
// ---------------------------------------------------------------------------

const ray = new THREE.Raycaster();
const tmp = new THREE.Vector3();

export class LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    this.szene = szene;
    this.spiel = spiel;
    this.checkpoint = checkpoint;
    this.boxen = []; // AABB-Kollisionen { min, max }
    this.kreise = []; // Kreis-Kollisionen { x, z, r, oben, aus }
    this.trefferObjekte = [];
    this.kameraObjekte = [];
    this.feinde = [];
    this.projektile = [];
    this.interaktionen = [];
    this.interaktionsZiel = null;
    this.boss = null; // { name, leben, lebenMax, aktiv }
    this.zeit = 0;
    this.projektilGeo = new THREE.SphereGeometry(1, 10, 8);
  }

  // ------------------------------------------------------------- Bauhilfen
  kiste(x, y, z, b, h, t, mat, kollision = true) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(b, h, t, 2, Math.min(0.05, b / 3, h / 3, t / 3)), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.szene.add(m);
    if (kollision) {
      this.kollisionsBox(x - b / 2, y, z - t / 2, x + b / 2, y + h, z + t / 2);
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
    }
    return m;
  }

  // Einfacher Quader ohne Rundung (für große Wände – günstiger)
  block(x, y, z, b, h, t, mat, kollision = true, schatten = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = schatten;
    m.receiveShadow = true;
    this.szene.add(m);
    if (kollision) {
      this.kollisionsBox(x - b / 2, y, z - t / 2, x + b / 2, y + h, z + t / 2);
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
    }
    return m;
  }

  kollisionsBox(x0, y0, z0, x1, y1, z1) {
    const b = { min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1), aus: false };
    this.boxen.push(b);
    return b;
  }

  // ------------------------------------------------------------- Physik
  // Höhe des Untergrunds ohne Kollisionsboxen (0 = flacher Boden).
  // Level mit Abgründen überschreiben diese Methode.
  grundHoehe() {
    return 0;
  }

  bodenHoehe(x, z, y) {
    let h = this.grundHoehe(x, z);
    for (const b of this.boxen) {
      if (b.aus) continue;
      if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y <= y + 0.45 && b.max.y > h) h = b.max.y;
    }
    for (const k of this.kreise) {
      if (k.aus || k.oben > 50) continue;
      if ((x - k.x) ** 2 + (z - k.z) ** 2 < (k.r - 0.3) ** 2 && k.oben <= y + 0.45) h = Math.max(h, k.oben);
    }
    return h;
  }

  kollidieren(p, r, hoehe = 1.8) {
    for (const b of this.boxen) {
      if (b.aus || p.y >= b.max.y - 0.44 || p.y + hoehe <= b.min.y) continue;
      const nx = Math.max(b.min.x, Math.min(p.x, b.max.x));
      const nz = Math.max(b.min.z, Math.min(p.z, b.max.z));
      const dx = p.x - nx, dz = p.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
        } else {
          const links = p.x - b.min.x, rechts = b.max.x - p.x, vorne = p.z - b.min.z, hinten = b.max.z - p.z;
          const m = Math.min(links, rechts, vorne, hinten);
          if (m === links) p.x = b.min.x - r;
          else if (m === rechts) p.x = b.max.x + r;
          else if (m === vorne) p.z = b.min.z - r;
          else p.z = b.max.z + r;
        }
      }
    }
    for (const k of this.kreise) {
      if (k.aus || p.y >= k.oben - 0.44) continue;
      const dx = p.x - k.x, dz = p.z - k.z;
      const d = Math.hypot(dx, dz);
      if (d < k.r + r && d > 0.001) {
        p.x = k.x + (dx / d) * (k.r + r);
        p.z = k.z + (dz / d) * (k.r + r);
      }
    }
  }

  // Freie Sicht zwischen zwei Punkten (Wände blockieren)
  sichtlinie(von, nach) {
    tmp.copy(nach).sub(von);
    const abstand = tmp.length();
    ray.set(von, tmp.normalize());
    ray.far = abstand - 0.3;
    ray.near = 0;
    return ray.intersectObjects(this.kameraObjekte, false).length === 0;
  }

  punktInWand(p) {
    if (p.y < this.grundHoehe(p.x, p.z)) return true;
    for (const b of this.boxen) {
      if (!b.aus && p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && p.y < b.max.y && p.y > b.min.y) return true;
    }
    return false;
  }

  // ------------------------------------------------------------- Gegner
  feindHinzufuegen(feind) {
    this.feinde.push(feind);
    this.szene.add(feind.gruppe);
    for (const m of feind.trefferMeshes) {
      m.userData.ziel = feind;
      this.trefferObjekte.push(m);
    }
    return feind;
  }

  feindEntfernt(feind) {
    this.trefferObjekte = this.trefferObjekte.filter((o) => o.userData.ziel !== feind);
  }

  lebendeFeinde(gruppe = null) {
    return this.feinde.filter((f) => !f.zerstoert && (gruppe === null || f.gruppeId === gruppe)).length;
  }

  // ------------------------------------------------------------- Projektile
  feuern(von, ziel, { tempo = 15, schaden = 8, farbe = 0xff7a30, groesse = 0.12, leben = 4 } = {}) {
    const mesh = new THREE.Mesh(this.projektilGeo, new THREE.MeshBasicMaterial({ color: farbe }));
    mesh.scale.setScalar(groesse);
    mesh.position.copy(von);
    this.szene.add(mesh);
    const v = ziel.clone().sub(von).normalize().multiplyScalar(tempo);
    this.projektile.push({ mesh, v, leben, schaden, farbe, groesse });
    this.spiel.effekte.blitz(von, farbe, 4, 0.08, 5);
  }

  projektileAktualisieren(dt, spieler) {
    const sp = spieler.position;
    for (let i = this.projektile.length - 1; i >= 0; i--) {
      const p = this.projektile[i];
      p.leben -= dt;
      p.mesh.position.addScaledVector(p.v, dt);
      const pos = p.mesh.position;
      const r = 0.35 + p.groesse;
      if (!spieler.tot && (pos.x - sp.x) ** 2 + (pos.z - sp.z) ** 2 < r * r && pos.y > sp.y - 0.1 && pos.y < sp.y + 1.9) {
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(p.schaden, pos.clone());
        if (!geschuetzt) this.spiel.hud.schaden();
        p.leben = 0;
      }
      if (this.punktInWand(pos)) p.leben = 0;
      if (p.leben <= 0) {
        this.spiel.effekte.einschlag(pos.clone(), p.v.clone().normalize().negate(), p.farbe);
        this.szene.remove(p.mesh);
        p.mesh.material.dispose();
        this.projektile.splice(i, 1);
      }
    }
  }

  flaechenSchaden(ort, radius, schaden, vomSpieler = false, ausgenommen = null) {
    let getroffen = null;
    for (const f of this.feinde) {
      if (f.zerstoert || f === ausgenommen) continue;
      const mitte = f.mittelpunkt ? f.mittelpunkt(tmp) : f.gruppe.getWorldPosition(tmp);
      const abstand = Math.max(0, mitte.distanceTo(ort) - (f.radius || 0));
      if (abstand < radius) {
        const art = f.schaden(schaden * (1 - (abstand / radius) * 0.6), ort, { flaeche: true });
        if (art) getroffen = getroffen === 'kill' ? 'kill' : art;
      }
    }
    if (vomSpieler) {
      for (const p of this.projektile) if (p.mesh.position.distanceTo(ort) < radius) p.leben = 0;
    }
    if (getroffen) this.trefferMelden(getroffen);
  }

  trefferMelden(art) {
    if (art) this.spiel.hud.treffer(art === 'kill', art === 'schwach' || art === 'panzer' ? art : null);
  }

  funk(sprecher, text, dauer) {
    this.spiel.hud.meldung(sprecher, text, dauer);
  }

  hinweis(text, dauer = 6000) {
    this.spiel.hud.hinweis(text, dauer);
  }

  hitzeAn() {
    return 0;
  }

  // ------------------------------------------------------------- Ablauf
  basisUpdate(dt, spieler) {
    this.zeit += dt;
    // Nächste aktive Interaktion in Reichweite
    let ziel = null;
    let best = Infinity;
    if (!spieler.tot && !spieler.gewonnen) {
      for (const i of this.interaktionen) {
        if (i.aktiv && !i.aktiv()) continue;
        const d = spieler.position.distanceTo(i.ort);
        if (d < (i.radius || 2.2) && d < best) {
          best = d;
          ziel = i;
        }
      }
    }
    this.interaktionsZiel = ziel;

    for (const f of this.feinde) if (!f.zerstoert) f.update?.(dt, spieler, this);
    this.projektileAktualisieren(dt, spieler);
  }

  // Fasst unbewegliche Deko-Objekte gleichen Materials zu je einem Mesh zusammen
  // (weniger Draw Calls). Ausgenommen: Treffer-/Kameraobjekte, Gruppen,
  // transparente Materialien und alles mit userData.dynamisch.
  statischZusammenfassen() {
    const ausgenommen = new Set([...this.trefferObjekte, ...this.kameraObjekte]);
    const gruppen = new Map();
    const sammeln = (eltern) => {
      for (const o of eltern.children) {
        if (o.userData.dynamisch || !o.visible) continue;
        if (!o.isMesh) {
          if (o.isGroup || o.type === 'Object3D') sammeln(o);
          continue;
        }
        if (o.isInstancedMesh || ausgenommen.has(o) || o.children.length) continue;
        const m = o.material;
        if (Array.isArray(m) || m.transparent || m.isShaderMaterial) continue;
        const schluessel = m.uuid + '|' + o.castShadow + '|' + o.receiveShadow;
        if (!gruppen.has(schluessel)) gruppen.set(schluessel, { material: m, cast: o.castShadow, receive: o.receiveShadow, liste: [] });
        gruppen.get(schluessel).liste.push(o);
      }
    };
    this.szene.updateMatrixWorld(true);
    sammeln(this.szene);
    let vorher = 0, nachher = 0;
    for (const g of gruppen.values()) {
      if (g.liste.length < 2) continue;
      const geos = [];
      for (const o of g.liste) {
        o.updateMatrixWorld(true);
        const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') geo.deleteAttribute(n);
        geo.morphAttributes = {};
        geo.clearGroups();
        if (!geo.attributes.normal || !geo.attributes.uv) {
          geos.length = 0;
          break;
        }
        geo.applyMatrix4(o.matrixWorld);
        geos.push(geo);
      }
      if (!geos.length) continue;
      const zusammen = mergeGeometries(geos, false);
      for (const geo of geos) geo.dispose();
      if (!zusammen) continue;
      for (const o of g.liste) o.parent.remove(o);
      const mesh = new THREE.Mesh(zusammen, g.material);
      mesh.castShadow = g.cast;
      mesh.receiveShadow = g.receive;
      this.szene.add(mesh);
      vorher += g.liste.length;
      nachher++;
    }
    return { vorher, nachher };
  }

  entsorgen() {}
}

export { spiele };
