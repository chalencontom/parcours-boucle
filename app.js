// Générateur de boucles : carte, point de départ, calcul d'une boucle avec OpenRouteService,
// export GPX et profil d'altitude.

// --- Réglages généraux ---

// Départ par défaut : le dernier utilisé, gardé dans le navigateur.
// À la toute première visite, on montre la France entière.
const CLE_DEPART = 'dernier-depart';
const FRANCE = { position: [46.6, 2.4], zoom: 6 };
const departSauve = JSON.parse(localStorage.getItem(CLE_DEPART) || 'null');

// Adresse de l'API OpenRouteService (calcul d'itinéraire).
// L'ancienne adresse api.openrouteservice.org est abandonnée au profit de celle-ci.
const ORS_URL = 'https://api.heigit.org/openrouteservice/v2/directions/';

// Nom de la case du navigateur où la clé est gardée
const CLE_STOCKAGE = 'ors-cle';

// Pour chaque sport : profil OpenRouteService et distance proposée par défaut.
// Gravel : « cycling-regular » privilégie routes calmes et chemins roulants,
// alors que « cycling-mountain » irait chercher des sentiers techniques.
const SPORTS = {
  course: { profil: 'foot-walking', distance: 10, nom: 'Course', fichier: 'course' },
  route: { profil: 'cycling-road', distance: 50, nom: 'Vélo route', fichier: 'velo-route' },
  gravel: { profil: 'cycling-regular', distance: 35, nom: 'Gravel', fichier: 'gravel' }
};

const COULEUR_TRACE = '#d9480f';

// --- Éléments de la page ---

const infoDepart = document.getElementById('depart-info');
const champAdresse = document.getElementById('adresse');
const listeAdresses = document.getElementById('resultats-adresse');
const curseurDistance = document.getElementById('distance');
const valeurDistance = document.getElementById('distance-valeur');
const boutonGenerer = document.getElementById('generer');
const texteGenerer = document.getElementById('generer-texte');
const zoneMessage = document.getElementById('resultat');
const zoneBilan = document.getElementById('bilan');
const boutonExporter = document.getElementById('exporter');
const fenetreReglages = document.getElementById('reglages');
const champCle = document.getElementById('cle');
const etatCle = document.getElementById('etat-cle');

function afficherMessage(texte, estErreur = false) {
  zoneMessage.textContent = texte;
  zoneMessage.classList.toggle('erreur', estErreur);
}

// --- Carte ---

const departInitial = departSauve ? [departSauve.lat, departSauve.lng] : FRANCE.position;
// Pas de boutons +/- : on zoome avec les doigts ou la molette.
// zoomSnap 0.25 : zoom plus fin, pour que la boucle remplisse bien la carte.
const carte = L.map('carte', { zoomControl: false, zoomSnap: 0.25 })
  .setView(departInitial, departSauve ? 14 : FRANCE.zoom);

// Fond de carte OpenStreetMap (gratuit, attribution obligatoire)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(carte);
// Mentions courtes pour tenir sur une ligne au-dessus du panneau
carte.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

// Marqueur de départ, qu'on peut aussi faire glisser avec le doigt
const depart = L.marker(departInitial, { draggable: true }).addTo(carte);
depart.bindTooltip('Départ');

// Affiche le départ : nom du lieu s'il est connu, sinon coordonnées
function afficherDepart(position, nom) {
  infoDepart.textContent = nom
    ? `Départ : ${nom}`
    : `Départ : ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
}

// Place le départ à un nouvel endroit (clic, adresse ou GPS)
function deplacerDepart(position, nom, centrer = false) {
  depart.setLatLng(position);
  afficherDepart(position, nom);
  // On garde ce départ pour la prochaine visite (uniquement dans ce navigateur)
  localStorage.setItem(CLE_DEPART, JSON.stringify({ lat: position.lat, lng: position.lng, nom: nom || null }));
  remettreBoutonGenerer(); // nouveau départ = nouvelle boucle
  if (centrer) carte.setView(position, 14);
}

if (departSauve) {
  afficherDepart(L.latLng(departSauve.lat, departSauve.lng), departSauve.nom);
}

carte.on('click', (e) => {
  viderAdresses();
  deplacerDepart(e.latlng);
});
depart.on('dragend', () => deplacerDepart(depart.getLatLng()));

// --- Recherche d'adresse ---
// Service gratuit d'OpenStreetMap (Nominatim). Règles d'usage : pas de recherche
// à chaque lettre tapée, une seule demande par seconde au maximum.

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
let derniereRecherche = 0;

function viderAdresses() {
  listeAdresses.innerHTML = '';
  listeAdresses.hidden = true;
}

// Nom court d'un lieu : les 3 premiers morceaux de l'adresse complète
function nomCourt(lieu) {
  return lieu.display_name.split(',').slice(0, 3).join(',').trim();
}

function choisirLieu(lieu) {
  viderAdresses();
  champAdresse.value = '';
  champAdresse.blur(); // referme le clavier du téléphone
  deplacerDepart(L.latLng(Number(lieu.lat), Number(lieu.lon)), nomCourt(lieu), true);
}

document.getElementById('recherche').addEventListener('submit', async (e) => {
  e.preventDefault(); // pas de rechargement de la page
  const texte = champAdresse.value.trim();
  if (!texte) return;

  // Respect de la limite d'une demande par seconde
  if (Date.now() - derniereRecherche < 1000) return;
  derniereRecherche = Date.now();

  viderAdresses();
  afficherMessage('Recherche de l\'adresse…');

  try {
    const url = `${NOMINATIM_URL}?format=jsonv2&limit=5&accept-language=fr&q=${encodeURIComponent(texte)}`;
    const reponse = await fetch(url);
    if (!reponse.ok) throw new Error(`erreur ${reponse.status}`);
    const lieux = await reponse.json();

    if (lieux.length === 0) {
      afficherMessage('Aucun lieu trouvé. Essaie avec le nom de la ville.', true);
      return;
    }
    afficherMessage('');

    // Un seul résultat : on y va directement
    if (lieux.length === 1) {
      choisirLieu(lieux[0]);
      return;
    }

    // Sinon, on propose la liste sous la barre de recherche
    for (const lieu of lieux) {
      const li = document.createElement('li');
      const bouton = document.createElement('button');
      bouton.type = 'button';
      bouton.textContent = lieu.display_name;
      bouton.addEventListener('click', () => choisirLieu(lieu));
      li.appendChild(bouton);
      listeAdresses.appendChild(li);
    }
    listeAdresses.hidden = false;
  } catch {
    afficherMessage('La recherche d\'adresse a échoué. Vérifie ta connexion.', true);
  }
});

// --- Ma position (GPS du téléphone) ---

document.getElementById('ma-position').addEventListener('click', () => {
  if (!navigator.geolocation) {
    afficherMessage('Ce navigateur ne sait pas donner ta position.', true);
    return;
  }
  viderAdresses();
  afficherMessage('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      afficherMessage('');
      deplacerDepart(L.latLng(pos.coords.latitude, pos.coords.longitude), 'ma position', true);
    },
    (erreur) => {
      const texte = erreur.code === erreur.PERMISSION_DENIED
        ? 'Accès à la position refusé. Autorise-le dans les réglages du navigateur.'
        : 'Position introuvable pour le moment. Réessaie dehors ou choisis le départ sur la carte.';
      afficherMessage(texte, true);
    },
    { enableHighAccuracy: true, timeout: 15000 }
  );
});

// --- Réglages : clé OpenRouteService ---
// Elle reste dans le navigateur (localStorage), jamais dans le code sur GitHub.

function ouvrirReglages() {
  champCle.value = '';
  etatCle.textContent = localStorage.getItem(CLE_STOCKAGE)
    ? 'Une clé est déjà enregistrée sur cet appareil.'
    : 'Aucune clé enregistrée pour l\'instant.';
  fenetreReglages.showModal();
}

document.getElementById('ouvrir-reglages').addEventListener('click', ouvrirReglages);

document.getElementById('enregistrer-cle').addEventListener('click', (e) => {
  const cle = champCle.value.trim();
  if (!cle) {
    e.preventDefault(); // on laisse la fenêtre ouverte
    etatCle.textContent = 'Colle d\'abord ta clé dans le champ.';
    return;
  }
  localStorage.setItem(CLE_STOCKAGE, cle);
  afficherMessage('Clé enregistrée sur cet appareil.');
});

// --- Sport et distance ---

const distancesChoisies = {}; // dernière distance choisie pour chaque sport

function sportChoisi() {
  return document.querySelector('input[name="sport"]:checked').value;
}

function afficherDistance() {
  valeurDistance.textContent = `${curseurDistance.value} km`;
}

// Changer de sport propose la distance habituelle de ce sport
document.querySelectorAll('input[name="sport"]').forEach((choix) =>
  choix.addEventListener('change', () => {
    const sport = sportChoisi();
    curseurDistance.value = distancesChoisies[sport] ?? SPORTS[sport].distance;
    afficherDistance();
    remettreBoutonGenerer();
  }));

curseurDistance.addEventListener('input', () => {
  distancesChoisies[sportChoisi()] = Number(curseurDistance.value);
  afficherDistance();
  remettreBoutonGenerer();
});

// --- Génération de la boucle ---

let traceBoucle = null;    // la boucle affichée sur la carte
let boucleActuelle = null; // ses données, pour l'export GPX
const grainesUtilisees = []; // les dernières graines, pour ne pas retomber sur les mêmes

// Après une boucle, le bouton devient « Une autre boucle » : mêmes réglages,
// autre graine. Changer un réglage remet « Générer une boucle ».
function remettreBoutonGenerer() {
  texteGenerer.textContent = 'Générer une boucle';
}

function nouvelleGraine() {
  let graine;
  do {
    graine = Math.floor(Math.random() * 10000);
  } while (grainesUtilisees.includes(graine));
  grainesUtilisees.push(graine);
  if (grainesUtilisees.length > 20) grainesUtilisees.shift();
  return graine;
}

// Demande une boucle à OpenRouteService et renvoie la réponse (format GeoJSON)
async function demanderBoucle({ cle, profil, position, distanceKm, graine }) {
  const reponse = await fetch(`${ORS_URL}${profil}/geojson`, {
    method: 'POST',
    headers: {
      'Authorization': cle,
      'Content-Type': 'application/json',
      'Accept': 'application/geo+json'
    },
    body: JSON.stringify({
      coordinates: [[position.lng, position.lat]], // attention : longitude d'abord
      elevation: true,      // pour avoir le dénivelé
      instructions: false,  // pas besoin des consignes de navigation
      options: {
        round_trip: {
          length: distanceKm * 1000, // en mètres
          points: 5,                 // plus de points = boucle plus ronde
          seed: graine               // change le tracé
        }
      }
    })
  });

  if (!reponse.ok) {
    // On essaie de récupérer le message d'erreur renvoyé par le service
    let detail = '';
    try {
      const erreur = await reponse.json();
      detail = erreur.error?.message || erreur.error || '';
    } catch { /* réponse non lisible */ }
    throw new Error(messageErreur(reponse.status, detail));
  }
  return reponse.json();
}

// Traduit les erreurs courantes en français
function messageErreur(statut, detail) {
  if (statut === 401 || statut === 403) return 'Clé OpenRouteService refusée. Vérifie-la dans les réglages.';
  if (statut === 429) return 'Trop de demandes pour aujourd\'hui (quota gratuit atteint). Réessaie plus tard.';
  if (statut === 404) return 'Aucune boucle trouvée depuis ce point. Déplace le départ sur une route ou un chemin.';
  return `Le calcul a échoué (erreur ${statut}). ${detail}`.trim();
}

function formaterKm(metres) {
  return (metres / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}

boutonGenerer.addEventListener('click', async () => {
  const cle = localStorage.getItem(CLE_STOCKAGE);
  if (!cle) {
    afficherMessage('Renseigne d\'abord ta clé OpenRouteService.', true);
    ouvrirReglages();
    return;
  }

  const sport = sportChoisi();
  const distanceKm = Number(curseurDistance.value);

  boutonGenerer.disabled = true;
  afficherMessage('Calcul en cours…');

  try {
    const donnees = await demanderBoucle({
      cle,
      profil: SPORTS[sport].profil,
      position: depart.getLatLng(),
      distanceKm,
      graine: nouvelleGraine()
    });

    // On remplace l'ancienne boucle par la nouvelle
    if (traceBoucle) traceBoucle.remove();
    traceBoucle = L.geoJSON(donnees, {
      style: { color: COULEUR_TRACE, weight: 5, opacity: 0.85 },
      attribution: '&copy; <a href="https://openrouteservice.org/">openrouteservice</a>'
    }).addTo(carte);

    // Distance réelle (dans « summary ») et dénivelé positif (« ascent », à côté)
    const infos = donnees.features[0].properties;
    const coordonnees = donnees.features[0].geometry.coordinates; // [longitude, latitude, altitude]
    document.getElementById('bilan-km').textContent = formaterKm(infos.summary.distance);
    document.getElementById('bilan-deniv').textContent = Math.round(infos.ascent ?? 0);
    afficherMessage('');
    zoneBilan.hidden = false;
    dessinerProfil(coordonnees, infos.summary.distance);

    // Le bilan prend de la place : la carte recalcule sa taille, puis zoome sur la boucle
    // (marge en haut pour ne pas passer sous la barre de recherche)
    carte.invalidateSize();
    // Sur grand écran, le panneau flotte à gauche : on décale la boucle vers la droite
    const grandEcran = window.matchMedia('(min-width: 700px)').matches;
    carte.fitBounds(traceBoucle.getBounds(), {
      paddingTopLeft: [grandEcran ? 420 : 20, 80],
      paddingBottomRight: [20, 40]
    });

    texteGenerer.textContent = 'Une autre boucle';
    boucleActuelle = { sport, km: Math.round(infos.summary.distance / 1000), points: coordonnees };
  } catch (erreur) {
    // Erreur réseau (pas de connexion) ou erreur du service
    const texte = erreur instanceof TypeError
      ? 'Impossible de joindre OpenRouteService. Vérifie ta connexion.'
      : erreur.message;
    afficherMessage(texte, true);
  } finally {
    boutonGenerer.disabled = false;
  }
});

// --- Export GPX ---
// Fichier texte standard que Garmin Connect, Komoot, etc. savent importer.

// Date du jour au format 2026-12-18
function dateDuJour() {
  const d = new Date();
  const deux = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

// Construit le contenu du fichier GPX à partir des points de la boucle
function creerGpx({ nom, points }) {
  const lignes = points.map(([lng, lat, alt]) => {
    const altitude = alt !== undefined ? `<ele>${alt.toFixed(1)}</ele>` : '';
    return `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${altitude}</trkpt>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Parcours" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${nom}</name></metadata>
  <trk>
    <name>${nom}</name>
    <trkseg>
${lignes.join('\n')}
    </trkseg>
  </trk>
</gpx>
`;
}

boutonExporter.addEventListener('click', () => {
  if (!boucleActuelle) return;
  const { sport, km, points } = boucleActuelle;
  const date = dateDuJour();

  // Nom affiché dans Garmin Connect, et nom du fichier téléchargé
  const nom = `${SPORTS[sport].nom} ${km} km ${date}`;
  const fichier = `${SPORTS[sport].fichier}-${km}km-${date}.gpx`;

  // Téléchargement : on crée un lien invisible vers le fichier et on « clique » dessus
  const blob = new Blob([creerGpx({ nom, points })], { type: 'application/gpx+xml' });
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(blob);
  lien.download = fichier;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
});

// --- Profil d'altitude ---
// Graphique simple en SVG : la distance en largeur, l'altitude en hauteur.

const svgProfil = document.getElementById('profil-svg');
const infoProfil = document.getElementById('profil-info');
const zoneProfil = document.getElementById('profil');
const SVG_NS = 'http://www.w3.org/2000/svg';
let repereCarte = null; // petit rond sur la carte qui suit le doigt

function elementSvg(nom, attributs) {
  const el = document.createElementNS(SVG_NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) el.setAttribute(cle, valeur);
  return el;
}

function dessinerProfil(coordonnees, distanceTotale) {
  // On retire le repère de la boucle précédente
  if (repereCarte) { repereCarte.remove(); repereCarte = null; }

  // Pas d'altitude dans la réponse : pas de profil
  if (coordonnees.length < 2 || coordonnees[0][2] === undefined) {
    zoneProfil.hidden = true;
    return;
  }
  zoneProfil.hidden = false;

  // Distance cumulée depuis le départ pour chaque point
  const points = [];
  let cumul = 0;
  coordonnees.forEach(([lng, lat, alt], i) => {
    if (i > 0) {
      const [lngPrec, latPrec] = coordonnees[i - 1];
      cumul += L.latLng(latPrec, lngPrec).distanceTo(L.latLng(lat, lng));
    }
    points.push({ dist: cumul, alt, lat, lng });
  });

  // On cale les distances sur celle annoncée par OpenRouteService, pour que tout concorde
  const facteur = distanceTotale && cumul ? distanceTotale / cumul : 1;
  points.forEach((p) => { p.dist *= facteur; });
  const total = cumul * facteur;

  const altMin = Math.min(...points.map((p) => p.alt));
  const altMax = Math.max(...points.map((p) => p.alt));

  svgProfil.innerHTML = '';
  const largeur = svgProfil.clientWidth || 300;
  const hauteur = 80;
  const marge = { gauche: 34, droite: 4, haut: 6, bas: 14 };
  svgProfil.setAttribute('viewBox', `0 0 ${largeur} ${hauteur}`);

  // Conversion distance/altitude -> position dans le dessin
  const ecart = Math.max(altMax - altMin, 10); // évite un profil écrasé sur terrain plat
  const x = (d) => marge.gauche + (d / total) * (largeur - marge.gauche - marge.droite);
  const y = (a) => hauteur - marge.bas - ((a - altMin) / ecart) * (hauteur - marge.haut - marge.bas);

  // Aire sous la courbe, puis la ligne par-dessus
  const ligne = points.map((p) => `${x(p.dist).toFixed(1)},${y(p.alt).toFixed(1)}`).join(' L');
  const bas = hauteur - marge.bas;
  svgProfil.appendChild(elementSvg('path', {
    d: `M${x(0)},${bas} L${ligne} L${x(total)},${bas} Z`,
    fill: COULEUR_TRACE, 'fill-opacity': 0.15
  }));
  svgProfil.appendChild(elementSvg('path', {
    d: `M${ligne}`, fill: 'none', stroke: COULEUR_TRACE, 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));

  // Axes discrets : altitude min et max à gauche, distance en bas
  const texte = (contenu, attributs) => {
    const t = elementSvg('text', { class: 'axe', ...attributs });
    t.textContent = contenu;
    svgProfil.appendChild(t);
  };
  texte(`${Math.round(altMax)} m`, { x: marge.gauche - 4, y: y(altMax) + 4, 'text-anchor': 'end' });
  texte(`${Math.round(altMin)} m`, { x: marge.gauche - 4, y: y(altMin), 'text-anchor': 'end' });
  texte('0', { x: marge.gauche, y: hauteur - 2 });
  texte(`${formaterKm(total)} km`, { x: largeur - marge.droite, y: hauteur - 2, 'text-anchor': 'end' });

  // Trait vertical qui suit le doigt
  const curseur = elementSvg('line', {
    y1: marge.haut, y2: bas, stroke: '#333', 'stroke-width': 1, visibility: 'hidden'
  });
  svgProfil.appendChild(curseur);

  infoProfil.textContent = 'Glisse le doigt sur le profil';

  // Doigt (ou souris) sur le profil : on montre le point sur la carte
  function suivre(e) {
    const rect = svgProfil.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * largeur;
    const dist = Math.min(Math.max((px - marge.gauche) / (largeur - marge.gauche - marge.droite), 0), 1) * total;
    // Point le plus proche de cette distance
    let proche = points[0];
    for (const p of points) {
      if (Math.abs(p.dist - dist) < Math.abs(proche.dist - dist)) proche = p;
    }
    curseur.setAttribute('x1', x(proche.dist));
    curseur.setAttribute('x2', x(proche.dist));
    curseur.setAttribute('visibility', 'visible');
    infoProfil.textContent = `${formaterKm(proche.dist)} km · altitude ${Math.round(proche.alt)} m`;

    if (!repereCarte) {
      repereCarte = L.circleMarker([proche.lat, proche.lng], {
        radius: 7, color: '#fff', weight: 2, fillColor: COULEUR_TRACE, fillOpacity: 1
      }).addTo(carte);
    } else {
      repereCarte.setLatLng([proche.lat, proche.lng]);
    }
  }

  function cacher() {
    curseur.setAttribute('visibility', 'hidden');
    if (repereCarte) { repereCarte.remove(); repereCarte = null; }
  }

  svgProfil.onpointerdown = suivre;
  svgProfil.onpointermove = suivre;
  // À la souris, le repère s'efface en quittant le profil ; au doigt, il reste visible
  svgProfil.onpointerleave = (e) => { if (e.pointerType === 'mouse') cacher(); };
}
