import * as THREE from 'three';

// Dynamische Third-Person-Kamera: Schulterperspektive, Zoom beim Zielen,
// Kollision mit der Umgebung, Kamerawackeln bei Treffern und Explosionen.

const ray = new THREE.Raycaster();
const tmp = new THREE.Vector3();
const richtung = new THREE.Vector3();

export class ThirdPersonKamera {
  constructor(kamera) {
    this.kamera = kamera;
    this.gier = 0; // horizontale Drehung
    this.neigung = 0.15; // vertikale Drehung (positiv = nach oben)
    this.zielen = 0;
    this.rennen = 0;
    this.abstand = 4.2;
    this.wackeln = 0;
    this.fokus = new THREE.Vector3();
    this.kollisionsObjekte = [];
    this.aktuellerAbstand = 4.2;
  }

  drehen(dx, dy, empfindlichkeit = 1, invertieren = false) {
    const f = 0.0022 * empfindlichkeit * (1 - this.zielen * 0.45);
    this.gier -= dx * f;
    this.neigung += dy * f * (invertieren ? 1 : -1);
    this.neigung = Math.max(-1.1, Math.min(1.2, this.neigung));
  }

  schuetteln(staerke) {
    this.wackeln = Math.min(1.2, this.wackeln + staerke);
  }

  // Blickrichtung der Kamera (für Schüsse)
  blickRichtung(ziel = new THREE.Vector3()) {
    return this.kamera.getWorldDirection(ziel);
  }

  update(dt, spielerPosition, { zielen, rennen, tot }) {
    this.zielen += ((zielen ? 1 : 0) - this.zielen) * Math.min(1, dt * 10);
    this.rennen += ((rennen ? 1 : 0) - this.rennen) * Math.min(1, dt * 4);

    const sollAbstand = THREE.MathUtils.lerp(4.0, 1.9, this.zielen) + this.rennen * 0.5 + (tot ? 2 : 0);
    const schulter = THREE.MathUtils.lerp(0.55, 0.72, this.zielen);
    const hoehe = THREE.MathUtils.lerp(1.62, 1.68, this.zielen);

    this.fokus.lerp(tmp.set(spielerPosition.x, spielerPosition.y + hoehe, spielerPosition.z), Math.min(1, dt * 18));

    // Richtung von der Kamera zum Spieler
    const cosN = Math.cos(this.neigung);
    richtung.set(Math.sin(this.gier) * cosN, Math.sin(this.neigung), Math.cos(this.gier) * cosN);
    // Schulterversatz (rechts neben dem Charakter)
    const rechts = tmp.set(-Math.cos(this.gier), 0, Math.sin(this.gier));
    const drehpunkt = this.fokus.clone().addScaledVector(rechts, schulter);

    // Kamerakollision
    let abstand = sollAbstand;
    if (this.kollisionsObjekte.length) {
      ray.set(drehpunkt, richtung.clone().negate());
      ray.far = sollAbstand + 0.3;
      const treffer = ray.intersectObjects(this.kollisionsObjekte, false)[0];
      if (treffer) abstand = Math.max(0.6, treffer.distance - 0.3);
    }
    this.aktuellerAbstand += (abstand - this.aktuellerAbstand) * Math.min(1, dt * (abstand < this.aktuellerAbstand ? 25 : 5));

    this.kamera.position.copy(drehpunkt).addScaledVector(richtung, -this.aktuellerAbstand);
    this.kamera.lookAt(drehpunkt.addScaledVector(richtung, 10));

    // Wackeln
    if (this.wackeln > 0.001) {
      const w = this.wackeln * this.wackeln * 0.08;
      this.kamera.position.x += (Math.random() - 0.5) * w;
      this.kamera.position.y += (Math.random() - 0.5) * w;
      this.kamera.rotation.z += (Math.random() - 0.5) * w * 0.5;
      this.wackeln = Math.max(0, this.wackeln - dt * 2.5);
    }

    const sollFov = THREE.MathUtils.lerp(68, 50, this.zielen) + this.rennen * 6;
    if (Math.abs(this.kamera.fov - sollFov) > 0.01) {
      this.kamera.fov += (sollFov - this.kamera.fov) * Math.min(1, dt * 10);
      this.kamera.updateProjectionMatrix();
    }
  }
}
