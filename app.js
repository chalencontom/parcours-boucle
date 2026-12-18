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

// BRouter : service gratuit, sans clé, avec un vrai profil gravel
// (chemins roulants, peu de circulation). Utilisé pour le gravel si choisi dans les réglages.
const BROUTER_URL = 'https://brouter.de/brouter';
const CLE_MOTEUR_GRAVEL = 'moteur-gravel'; // 'brouter' (par défaut) ou 'ors'
const NOMS_MOTEURS = {
  ors: '<a href="https://openrouteservice.org/">openrouteservice</a>',
  brouter: '<a href="https://brouter.de/">BRouter</a>'
};

function moteurGravel() {
  return localStorage.getItem(CLE_MOTEUR_GRAVEL) || 'brouter';
}

// Pour chaque sport : profil OpenRouteService et distance proposée par défaut.
// Gravel : « cycling-regular » privilégie routes calmes et chemins roulants,
// alors que « cycling-mountain » irait chercher des sentiers techniques.
const SPORTS = {
  course: { profil: 'foot-walking', distance: 10, nom: 'Course', fichier: 'course' },
  route: { profil: 'cycling-road', distance: 50, nom: 'Vélo route', fichier: 'velo-route' },
  gravel: { profil: 'cycling-regular', distance: 35, nom: 'Gravel', fichier: 'gravel' }
};

// Options de terrain proposées dans les réglages, pour chaque sport.
// « ors » : réglage envoyé à OpenRouteService ; « brouter » : réglage du profil gravel de BRouter.
const OPTIONS_TERRAIN = {
  course: [
    { id: 'verts', texte: 'Privilégier les espaces verts', court: 'espaces verts', ors: { green: 1 } },
    { id: 'calme', texte: 'Privilégier les rues calmes', court: 'rues calmes', ors: { quiet: 1 } }
  ],
  route: [
    { id: 'pentes', texte: 'Éviter les fortes pentes', court: 'pentes douces', ors: { steepness_difficulty: 0 } }
  ],
  gravel: [
    { id: 'chemins', texte: 'Privilégier les chemins non goudronnés', court: 'chemins', brouter: 'prefer_unpaved_paths' },
    { id: 'pentes', texte: 'Éviter les fortes pentes', court: 'pentes douces', brouter: 'avoid_steep_inclines', ors: { steepness_difficulty: 0 } },
    { id: 'forets', texte: 'Préférer les forêts', court: 'forêts', brouter: 'prefer_forests' },
    { id: 'villes', texte: 'Éviter les villes', court: 'hors des villes', brouter: 'avoid_towns' }
  ]
};
const CLE_OPTIONS = 'options-terrain';

// Options cochées, par sport : { gravel: { chemins: true }, ... }
function lireOptions() {
  try {
    return JSON.parse(localStorage.getItem(CLE_OPTIONS) || '{}');
  } catch {
    return {};
  }
}

// Liste des options actives pour un sport
function optionsActives(sport) {
  const cochees = lireOptions()[sport] || {};
  return OPTIONS_TERRAIN[sport].filter((option) => cochees[option.id]);
}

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
const zoneNouveaute = document.getElementById('bilan-nouveaute');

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
let nomDepart = null; // nom du lieu de départ, gardé avec les parcours enregistrés

function afficherDepart(position, nom) {
  nomDepart = nom || null;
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

// Options de terrain : une case par option, rangées par sport, enregistrées dès qu'on coche
function construireOptionsTerrain() {
  const zone = document.getElementById('options-terrain');
  const cochees = lireOptions();
  for (const [sport, options] of Object.entries(OPTIONS_TERRAIN)) {
    const titre = document.createElement('p');
    titre.className = 'titre-sport';
    titre.textContent = SPORTS[sport].nom;
    zone.appendChild(titre);
    for (const option of options) {
      const label = document.createElement('label');
      const caseACocher = document.createElement('input');
      caseACocher.type = 'checkbox';
      caseACocher.checked = Boolean(cochees[sport]?.[option.id]);
      caseACocher.addEventListener('change', () => {
        const toutes = lireOptions();
        toutes[sport] = { ...toutes[sport], [option.id]: caseACocher.checked };
        localStorage.setItem(CLE_OPTIONS, JSON.stringify(toutes));
        afficherOptionsActives();
        remettreBoutonGenerer();
      });
      label.append(caseACocher, ` ${option.texte}`);
      zone.appendChild(label);
    }
  }
}
construireOptionsTerrain();

// Service utilisé pour le gravel, enregistré dès qu'on le change
document.querySelectorAll('input[name="moteur-gravel"]').forEach((choix) => {
  choix.checked = choix.value === moteurGravel();
  choix.addEventListener('change', () => {
    localStorage.setItem(CLE_MOTEUR_GRAVEL, choix.value);
    remettreBoutonGenerer();
  });
});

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

// Petit rappel des options de terrain actives pour le sport choisi
function afficherOptionsActives() {
  const actives = optionsActives(sportChoisi());
  const zone = document.getElementById('options-actives');
  zone.hidden = actives.length === 0;
  zone.textContent = `Terrain : ${actives.map((o) => o.court).join(', ')}`;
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
    afficherOptionsActives();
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
async function demanderBoucle({ cle, profil, position, distanceKm, graine, options = [] }) {
  // Préférences de terrain (espaces verts, rues calmes, pentes) ajoutées si cochées
  const preferences = Object.assign({}, ...options.filter((o) => o.ors).map((o) => o.ors));
  const reglagesProfil = Object.keys(preferences).length ? { profile_params: { weightings: preferences } } : {};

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
        },
        ...reglagesProfil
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

// Demande une boucle gravel à BRouter. On lui donne un rayon (pas une distance) :
// il place 4 points sur un arc autour du départ et relie le tout par des chemins.
async function demanderBoucleBRouter({ position, distanceKm, direction, options = [] }) {
  // Une boucle fait environ 4,5 fois le rayon (estimation, corrigée ensuite si besoin)
  let rayon = Math.round((distanceKm * 1000) / 4.5);
  let boucle = await appelBRouter(position, rayon, direction, options);

  // Trop loin de la distance voulue (plus de 15 %) : un second essai avec un rayon corrigé
  const ecart = boucle.distance / (distanceKm * 1000);
  if (ecart < 0.85 || ecart > 1.15) {
    afficherMessage('Ajustement de la distance…');
    rayon = Math.round(rayon / ecart);
    boucle = await appelBRouter(position, rayon, direction, options);
  }
  return boucle;
}

async function appelBRouter(position, rayon, direction, options) {
  const parametres = new URLSearchParams({
    lonlats: `${position.lng.toFixed(6)},${position.lat.toFixed(6)}`, // longitude d'abord
    profile: 'gravel',
    alternativeidx: 0,
    format: 'geojson',
    engineMode: 4,               // mode « boucle »
    roundTripDistance: rayon,    // rayon en mètres
    roundTripStartDirection: direction, // direction de départ en degrés : change le tracé
    roundTripPoints: 5
  });
  // Options de terrain : réglages du profil gravel (1 = activé)
  for (const option of options) {
    if (option.brouter) parametres.set(`profile:${option.brouter}`, 1);
  }

  // BRouter peut être lent : on abandonne au bout de 60 secondes
  const reponse = await fetch(`${BROUTER_URL}?${parametres}`, { signal: AbortSignal.timeout(60000) });
  if (!reponse.ok) {
    const texte = await reponse.text().catch(() => '');
    if (/not mapped|island|no track/i.test(texte)) {
      throw new Error('Aucune boucle trouvée depuis ce point. Déplace le départ sur une route ou un chemin.');
    }
    throw new Error(`BRouter n'a pas pu calculer la boucle (erreur ${reponse.status}). Réessaie.`);
  }

  const donnees = await reponse.json();
  const trace = donnees.features[0];
  return {
    distance: Number(trace.properties['track-length']),            // en mètres
    deniv: Math.round(Number(trace.properties['filtered ascend']) || 0), // D+ en mètres
    points: trace.geometry.coordinates                               // [longitude, latitude, altitude]
  };
}

// Affiche une boucle (nouvelle ou tirée de l'historique) : tracé, chiffres, profil
function afficherBoucle(boucle) {
  if (traceBoucle) traceBoucle.remove();
  traceBoucle = L.polyline(boucle.points.map(([lng, lat]) => [lat, lng]), {
    color: COULEUR_TRACE, weight: 5, opacity: 0.85,
    attribution: `&copy; ${NOMS_MOTEURS[boucle.moteur || 'ors']}`
  }).addTo(carte);

  document.getElementById('bilan-km').textContent = formaterKm(boucle.distance);
  document.getElementById('bilan-deniv').textContent = boucle.deniv;
  zoneBilan.hidden = false;
  dessinerProfil(boucle.points, boucle.distance);

  // Comparaison avec les parcours déjà faits
  const dejaFait = pourcentageDejaFait(boucle.points, boucle.id);
  zoneNouveaute.hidden = dejaFait === null;
  if (dejaFait !== null) {
    zoneNouveaute.textContent = dejaFait < 10 ? 'Parcours nouveau' : `Déjà parcouru à ${dejaFait} %`;
    zoneNouveaute.classList.toggle('connu', dejaFait >= 10);
  }

  // Le bilan prend de la place : la carte recalcule sa taille, puis zoome sur la boucle
  // (marge en haut pour ne pas passer sous la barre de recherche)
  carte.invalidateSize();
  // Sur grand écran, le panneau flotte à gauche : on décale la boucle vers la droite
  const grandEcran = window.matchMedia('(min-width: 700px)').matches;
  carte.fitBounds(traceBoucle.getBounds(), {
    paddingTopLeft: [grandEcran ? 420 : 20, 80],
    paddingBottomRight: [20, 40]
  });

  boucleActuelle = boucle;
}

boutonGenerer.addEventListener('click', async () => {
  const sport = sportChoisi();
  const distanceKm = Number(curseurDistance.value);
  const moteur = sport === 'gravel' && moteurGravel() === 'brouter' ? 'brouter' : 'ors';

  // La clé n'est utile que pour OpenRouteService
  const cle = localStorage.getItem(CLE_STOCKAGE);
  if (moteur === 'ors' && !cle) {
    afficherMessage('Renseigne d\'abord ta clé OpenRouteService.', true);
    ouvrirReglages();
    return;
  }

  boutonGenerer.disabled = true;
  afficherMessage(moteur === 'brouter' ? 'Calcul en cours… (BRouter peut prendre quelques secondes)' : 'Calcul en cours…');

  try {
    const graine = nouvelleGraine();
    let resultat;

    if (moteur === 'brouter') {
      resultat = await demanderBoucleBRouter({
        position: depart.getLatLng(),
        distanceKm,
        direction: graine % 360, // la graine sert de direction de départ
        options: optionsActives(sport)
      });
    } else {
      const donnees = await demanderBoucle({
        cle,
        profil: SPORTS[sport].profil,
        position: depart.getLatLng(),
        distanceKm,
        graine,
        options: optionsActives(sport)
      });
      // Distance réelle (dans « summary ») et dénivelé positif (« ascent », à côté)
      const infos = donnees.features[0].properties;
      resultat = {
        distance: infos.summary.distance,
        deniv: Math.round(infos.ascent ?? 0),
        points: donnees.features[0].geometry.coordinates // [longitude, latitude, altitude]
      };
    }

    afficherBoucle({ sport, moteur, depart: nomDepart, ...resultat });
    afficherMessage('');
    texteGenerer.textContent = 'Une autre boucle';
  } catch (erreur) {
    // Erreur réseau (pas de connexion), délai dépassé, ou erreur du service
    const nom = moteur === 'brouter' ? 'BRouter' : 'OpenRouteService';
    let texte = erreur.message;
    if (erreur instanceof TypeError) texte = `Impossible de joindre ${nom}. Vérifie ta connexion.`;
    if (erreur.name === 'TimeoutError') texte = `${nom} met trop de temps à répondre. Réessaie dans un moment.`;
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
  const { sport, distance, points } = boucleActuelle;
  const km = Math.round(distance / 1000);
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

  // Télécharger le GPX, c'est qu'on va faire la boucle : on la garde dans l'historique
  if (!boucleActuelle.id) {
    if (enregistrerParcours(boucleActuelle)) afficherMessage('Ajouté à « Mes parcours ».');
  }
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

// --- Historique : « Mes parcours » ---
// Gardé dans le navigateur (localStorage). Une boucle y entre quand on télécharge son GPX.

const CLE_HISTORIQUE = 'historique';
const MAX_PARCOURS = 100; // au-delà, on oublie les plus anciens (sauf les favoris)
const fenetreHistorique = document.getElementById('historique');
const listeParcours = document.getElementById('liste-parcours');

function lireHistorique() {
  try {
    return JSON.parse(localStorage.getItem(CLE_HISTORIQUE) || '[]');
  } catch {
    return [];
  }
}

function ecrireHistorique(liste) {
  try {
    localStorage.setItem(CLE_HISTORIQUE, JSON.stringify(liste));
    return true;
  } catch {
    afficherMessage('Mémoire du navigateur pleine : supprime quelques parcours.', true);
    return false;
  }
}

// Ajoute la boucle à l'historique. Points arrondis (1 m, 1 m d'altitude) pour prendre moins de place.
function enregistrerParcours(boucle) {
  const parcours = {
    id: Date.now(),
    date: dateDuJour(),
    sport: boucle.sport,
    distance: Math.round(boucle.distance),
    deniv: boucle.deniv,
    depart: boucle.depart,
    moteur: boucle.moteur,
    favori: false,
    points: boucle.points.map(([lng, lat, alt]) =>
      alt === undefined ? [+lng.toFixed(5), +lat.toFixed(5)] : [+lng.toFixed(5), +lat.toFixed(5), Math.round(alt)])
  };
  const liste = lireHistorique();
  liste.unshift(parcours); // le plus récent en premier
  while (liste.length > MAX_PARCOURS) {
    const index = liste.map((p) => p.favori).lastIndexOf(false);
    if (index === -1) break;
    liste.splice(index, 1);
  }
  if (!ecrireHistorique(liste)) return false;
  boucle.id = parcours.id;
  return true;
}

// Part de la boucle (en distance) qui passe à moins de 40 m d'un parcours déjà fait.
// Renvoie null s'il n'y a rien à comparer.
function pourcentageDejaFait(points, idExclu) {
  const anciens = lireHistorique().filter((p) => p.id !== idExclu);
  if (anciens.length === 0) return null;

  // Les points connus sont rangés dans des cases d'environ 50 m pour comparer vite
  const TAILLE = 0.0005;
  const cases = new Map();
  const cleCase = (lat, lng) => `${Math.floor(lat / TAILLE)},${Math.floor(lng / TAILLE)}`;
  for (const parcours of anciens) {
    for (const [lng, lat] of parcours.points) {
      const cle = cleCase(lat, lng);
      if (!cases.has(cle)) cases.set(cle, []);
      cases.get(cle).push(L.latLng(lat, lng));
    }
  }

  // Un point est « connu » s'il y a un point ancien à moins de 40 m (case voisine comprise)
  function estConnu(lat, lng) {
    const ici = L.latLng(lat, lng);
    const i = Math.floor(lat / TAILLE);
    const j = Math.floor(lng / TAILLE);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const voisins = cases.get(`${i + di},${j + dj}`);
        if (voisins && voisins.some((p) => p.distanceTo(ici) < 40)) return true;
      }
    }
    return false;
  }

  let total = 0;
  let connu = 0;
  for (let k = 1; k < points.length; k++) {
    const [lng1, lat1] = points[k - 1];
    const [lng2, lat2] = points[k];
    const longueur = L.latLng(lat1, lng1).distanceTo(L.latLng(lat2, lng2));
    total += longueur;
    if (estConnu(lat2, lng2)) connu += longueur;
  }
  return total ? Math.round((connu / total) * 100) : null;
}

// Date 2026-12-18 -> 18/12/2026
function dateLisible(date) {
  return date.split('-').reverse().join('/');
}

function afficherHistorique() {
  const liste = lireHistorique();
  listeParcours.innerHTML = '';

  if (liste.length === 0) {
    const vide = document.createElement('li');
    vide.className = 'vide';
    vide.textContent = 'Aucun parcours pour l\'instant. Une boucle s\'ajoute ici quand tu télécharges son GPX.';
    listeParcours.appendChild(vide);
    return;
  }

  for (const parcours of liste) {
    const li = document.createElement('li');

    // Toucher le parcours l'affiche sur la carte
    const ouvrir = document.createElement('button');
    ouvrir.type = 'button';
    ouvrir.className = 'parcours';
    const titre = document.createElement('strong');
    titre.textContent = `${SPORTS[parcours.sport].nom} · ${formaterKm(parcours.distance)} km · ${parcours.deniv} m D+`;
    const details = document.createElement('span');
    details.textContent = `${dateLisible(parcours.date)}${parcours.depart ? ` · ${parcours.depart}` : ''}`;
    ouvrir.append(titre, details);
    ouvrir.addEventListener('click', () => revoirParcours(parcours));

    // Étoile : favori (jamais oublié automatiquement)
    const etoile = document.createElement('button');
    etoile.type = 'button';
    etoile.className = 'bouton-icone' + (parcours.favori ? ' actif' : '');
    etoile.setAttribute('aria-label', parcours.favori ? 'Retirer des favoris' : 'Ajouter aux favoris');
    etoile.setAttribute('aria-pressed', parcours.favori);
    etoile.innerHTML = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>';
    etoile.addEventListener('click', () => {
      const tous = lireHistorique();
      const cible = tous.find((p) => p.id === parcours.id);
      if (cible) cible.favori = !cible.favori;
      ecrireHistorique(tous);
      afficherHistorique();
    });

    // Corbeille : suppression, après confirmation
    const corbeille = document.createElement('button');
    corbeille.type = 'button';
    corbeille.className = 'bouton-icone';
    corbeille.setAttribute('aria-label', 'Supprimer ce parcours');
    corbeille.innerHTML = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
    corbeille.addEventListener('click', () => {
      if (!confirm('Supprimer ce parcours de l\'historique ?')) return;
      ecrireHistorique(lireHistorique().filter((p) => p.id !== parcours.id));
      if (boucleActuelle && boucleActuelle.id === parcours.id) boucleActuelle.id = null;
      afficherHistorique();
    });

    li.append(ouvrir, etoile, corbeille);
    listeParcours.appendChild(li);
  }
}

// Réaffiche un parcours de l'historique, avec son sport et sa distance comme réglages
function revoirParcours(parcours) {
  fenetreHistorique.close();
  const [lng, lat] = parcours.points[0];
  deplacerDepart(L.latLng(lat, lng), parcours.depart);
  document.querySelector(`input[name="sport"][value="${parcours.sport}"]`).checked = true;
  curseurDistance.value = Math.round(parcours.distance / 1000);
  afficherDistance();
  afficherBoucle({ ...parcours });
  afficherMessage(`Parcours du ${dateLisible(parcours.date)}.`);
}

document.getElementById('ouvrir-historique').addEventListener('click', () => {
  viderAdresses();
  afficherHistorique();
  fenetreHistorique.showModal();
});

// Au chargement : rappel des options de terrain du sport affiché
afficherOptionsActives();
