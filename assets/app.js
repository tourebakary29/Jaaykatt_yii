// Espace commerçant : connexion, assistant, tableau de bord.
(function () {
  var el = JK.el, vider = JK.vider, $ = function (id) { return document.getElementById(id); };
  var sb = JK.client();
  var COULEURS = ['#0B6B4F', '#14110F', '#8A3B12', '#B3261E', '#1F4E8C', '#C2410C', '#6B7F1A', '#0E7490'];
  var STATUTS = { nouvelle: 'Nouvelle', en_preparation: 'En préparation', livree: 'Livrée', annulee: 'Annulée' };

  var etat = {
    user: null, boutique: null, produits: [], commandes: [], canal: null,
    modeAuth: 'connexion', filtre: 'toutes', section: 'apercu', produitEdite: null, recuperation: false,
    couleur: null, logoFichier: null, logoRetire: false, photoFichier: null, demarre: false
  };

  // ---------- Vues ----------
  function montrerVue(id) {
    ['vue-chargement', 'vue-auth', 'vue-assistant', 'vue-tableau'].forEach(function (v) { $(v).classList.toggle('cache', v !== id); });
    window.scrollTo(0, 0);
  }
  function montrerBlocAuth(id) {
    ['bloc-connexion', 'bloc-oubli', 'bloc-nouveau-mdp', 'bloc-message'].forEach(function (b) { $(b).classList.toggle('cache', b !== id); });
  }
  function erreur(id, msg) { var e = $(id); e.textContent = msg || ''; e.classList.toggle('cache', !msg); }
  function occupe(btn, oui, texte) {
    if (oui) { btn.dataset.texte = btn.textContent; btn.textContent = texte || 'Patientez…'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.texte || btn.textContent; btn.disabled = false; }
  }
  function urlSite() { return location.origin; }
  function lienVitrine() { return urlSite() + '/b/' + etat.boutique.slug; }

  // ---------- Connexion ----------
  function choisirModeAuth(mode) {
    etat.modeAuth = mode;
    var ins = mode === 'inscription';
    $('onglet-connexion').classList.toggle('actif', !ins); $('onglet-connexion').setAttribute('aria-selected', !ins);
    $('onglet-inscription').classList.toggle('actif', ins); $('onglet-inscription').setAttribute('aria-selected', ins);
    $('titre-auth').textContent = ins ? 'Créez votre compte' : 'Content de vous revoir';
    $('btn-auth').textContent = ins ? 'Créer mon compte' : 'Se connecter';
    $('a-mdp').setAttribute('autocomplete', ins ? 'new-password' : 'current-password');
    $('aide-mdp').classList.toggle('cache', !ins);
    $('lien-oubli').classList.toggle('cache', ins);
    erreur('erreur-auth', '');
  }

  function traduireErreurAuth(e) {
    var m = (e && e.message || '').toLowerCase();
    if (m.indexOf('invalid login') >= 0) return 'E-mail ou mot de passe incorrect.';
    if (m.indexOf('already registered') >= 0 || m.indexOf('already been registered') >= 0) return 'Ce compte existe déjà. Connectez-vous.';
    if (m.indexOf('not confirmed') >= 0) return 'Confirmez d’abord votre e-mail : ouvrez le lien reçu dans votre boîte mail.';
    if (m.indexOf('password') >= 0 && m.indexOf('least') >= 0) return 'Le mot de passe doit avoir 8 caractères au moins.';
    if (m.indexOf('rate') >= 0 || m.indexOf('security purposes') >= 0) return 'Trop d’essais. Attendez une minute puis réessayez.';
    if (m.indexOf('fetch') >= 0 || m.indexOf('network') >= 0) return 'Pas de connexion internet. Réessayez.';
    return 'Une erreur est survenue. Réessayez.';
  }

  async function soumettreAuth(ev) {
    ev.preventDefault();
    var email = $('a-email').value.trim(), mdp = $('a-mdp').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erreur('erreur-auth', 'Écrivez une adresse e-mail valide.');
    if (mdp.length < 8) return erreur('erreur-auth', 'Le mot de passe doit avoir 8 caractères au moins.');
    erreur('erreur-auth', '');
    var btn = $('btn-auth'); occupe(btn, true);
    var r;
    if (etat.modeAuth === 'inscription') {
      r = await sb.auth.signUp({ email: email, password: mdp, options: { emailRedirectTo: urlSite() + '/app.html' } });
      occupe(btn, false);
      if (r.error) return erreur('erreur-auth', traduireErreurAuth(r.error));
      if (!r.data.session) {
        $('message-titre').textContent = 'Vérifiez votre e-mail';
        $('message-texte').textContent = 'Nous avons envoyé un lien à ' + email + '. Ouvrez-le pour activer votre compte, puis revenez ici.';
        montrerBlocAuth('bloc-message');
      }
    } else {
      r = await sb.auth.signInWithPassword({ email: email, password: mdp });
      occupe(btn, false);
      if (r.error) return erreur('erreur-auth', traduireErreurAuth(r.error));
    }
  }

  async function soumettreOubli(ev) {
    ev.preventDefault();
    var email = $('o-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erreur('erreur-oubli', 'Écrivez une adresse e-mail valide.');
    var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: urlSite() + '/app.html' });
    if (r.error) return erreur('erreur-oubli', traduireErreurAuth(r.error));
    $('message-titre').textContent = 'Lien envoyé';
    $('message-texte').textContent = 'Si un compte existe pour ' + email + ', vous allez recevoir un e-mail. Ouvrez le lien pour choisir un nouveau mot de passe.';
    montrerBlocAuth('bloc-message');
  }

  async function soumettreNouveauMdp(ev) {
    ev.preventDefault();
    var mdp = $('n-mdp').value;
    if (mdp.length < 8) return erreur('erreur-nouveau', 'Le mot de passe doit avoir 8 caractères au moins.');
    var r = await sb.auth.updateUser({ password: mdp });
    if (r.error) return erreur('erreur-nouveau', traduireErreurAuth(r.error));
    etat.recuperation = false;
    JK.toast('Mot de passe enregistré');
    history.replaceState(null, '', '/app.html');
    chargerCompte();
  }

  // ---------- Après connexion ----------
  async function chargerCompte() {
    var s = await sb.auth.getSession();
    etat.user = s.data.session ? s.data.session.user : null;
    if (!etat.user) { montrerVue('vue-auth'); montrerBlocAuth('bloc-connexion'); return; }
    var r = await sb.from('boutiques').select('*').eq('proprietaire', etat.user.id).maybeSingle();
    if (r.error) { JK.toast('Connexion difficile. Rechargez la page.', 'erreur'); return; }
    if (!r.data) { preparerAssistant(); montrerVue('vue-assistant'); return; }
    etat.boutique = r.data;
    await demarrerTableau();
  }

  // ---------- Assistant ----------
  function remplirDevises(select, valeur) {
    vider(select);
    Object.keys(JK.DEVISES).forEach(function (code) {
      var o = el('option', { value: code, text: JK.DEVISES[code].nom + ' (' + JK.DEVISES[code].court + ')' });
      if (code === valeur) o.selected = true;
      select.appendChild(o);
    });
  }
  var slugTouche = false;
  function majLienAssistant() {
    if (!slugTouche) $('s-slug').value = JK.slugifier($('s-nom').value);
    $('s-lien').textContent = location.host + '/b/' + ($('s-slug').value || '…');
  }
  function preparerAssistant() {
    remplirDevises($('s-devise'), 'CDF');
    majLienAssistant();
  }
  async function soumettreAssistant(ev) {
    ev.preventDefault();
    var nom = $('s-nom').value.trim();
    var slug = JK.slugifier($('s-slug').value || nom);
    var wa = JK.normaliserWhatsapp($('s-whatsapp').value);
    if (nom.length < 2) return erreur('erreur-assistant', 'Écrivez le nom de votre boutique.');
    if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(slug)) return erreur('erreur-assistant', 'Le lien doit avoir 3 à 30 caractères : lettres minuscules, chiffres et tirets.');
    if (!/^\+[1-9][0-9]{7,14}$/.test(wa)) return erreur('erreur-assistant', 'Écrivez le numéro WhatsApp avec l’indicatif du pays. Ex. +243971000000');
    erreur('erreur-assistant', '');
    var btn = $('btn-assistant'); occupe(btn, true, 'Création…');
    var r = await sb.from('boutiques').insert({ nom: nom, slug: slug, whatsapp: wa, devise: $('s-devise').value }).select('*').single();
    occupe(btn, false);
    if (r.error) {
      if (r.error.code === '23505' && /slug/.test(r.error.message)) {
        slugTouche = true; $('s-slug').value = (slug.slice(0, 26) + '-' + Math.floor(100 + Math.random() * 900));
        $('s-slug-zone').classList.remove('cache'); majLienAssistant();
        return erreur('erreur-assistant', 'Ce lien est déjà pris. Nous vous en proposons un autre, vérifiez-le puis validez.');
      }
      if (r.error.code === '23505') return erreur('erreur-assistant', 'Vous avez déjà une boutique. Rechargez la page.');
      return erreur('erreur-assistant', 'La boutique n’a pas pu être créée. Vérifiez les informations et réessayez.');
    }
    etat.boutique = r.data;
    JK.toast('Votre boutique est en ligne');
    await demarrerTableau();
    allerA('produits');
  }

  // ---------- Tableau de bord ----------
  async function demarrerTableau() {
    montrerVue('vue-tableau');
    var resultats = await Promise.all([
      sb.from('produits').select('*').eq('boutique_id', etat.boutique.id).order('ordre').order('created_at'),
      sb.from('commandes').select('id, numero, client_nom, client_tel, adresse, note, articles, total, statut, created_at')
        .eq('boutique_id', etat.boutique.id).order('created_at', { ascending: false }).limit(500)
    ]);
    etat.produits = resultats[0].data || [];
    etat.commandes = resultats[1].data || [];
    if (!etat.demarre) { etat.demarre = true; ecouterCommandes(); }
    toutAfficher();
  }

  function ecouterCommandes() {
    if (etat.canal) sb.removeChannel(etat.canal);
    etat.canal = sb.channel('commandes-' + etat.boutique.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'commandes', filter: 'boutique_id=eq.' + etat.boutique.id }, function (p) {
        if (etat.commandes.some(function (c) { return c.id === p.new.id; })) return;
        p.new._neuve = true;
        etat.commandes.unshift(p.new);
        JK.toast('Nouvelle commande ' + p.new.numero + ' · ' + JK.montant(p.new.total, etat.boutique.devise));
        bip();
        toutAfficher();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commandes', filter: 'boutique_id=eq.' + etat.boutique.id }, function (p) {
        etat.commandes = etat.commandes.map(function (c) { return c.id === p.new.id ? Object.assign(c, p.new) : c; });
        toutAfficher();
      })
      .subscribe();
  }

  function bip() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.18);
    } catch (e) {}
  }

  function toutAfficher() {
    afficherBandeau(); afficherApercu(); afficherCommandes(); afficherProduits(); afficherBoutique(); afficherAbonnement();
  }

  function allerA(section) {
    etat.section = section;
    document.querySelectorAll('.menu nav button').forEach(function (b) { b.classList.toggle('actif', b.dataset.section === section); });
    document.querySelectorAll('.section').forEach(function (s) { s.classList.toggle('cache', s.id !== 'section-' + section); });
    window.scrollTo(0, 0);
  }

  // ----- Abonnement / essai -----
  function finAcces() {
    var b = etat.boutique, fin = new Date(b.essai_jusqu_au);
    if (b.paye_jusqu_au && new Date(b.paye_jusqu_au) > fin) fin = new Date(b.paye_jusqu_au);
    return fin;
  }
  function joursRestants() { return Math.max(0, Math.ceil((finAcces() - new Date()) / 86400000)); }
  function estPaye() { var b = etat.boutique; return b.paye_jusqu_au && new Date(b.paye_jusqu_au) > new Date(); }
  function dateCourte(d) { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }

  function afficherBandeau() {
    var ban = $('bandeau-essai'), j = joursRestants();
    vider(ban); ban.classList.remove('fini');
    if (estPaye() && j > 7) { ban.classList.add('cache'); return; }
    if (j <= 0) {
      ban.classList.add('fini');
      ban.appendChild(el('span', { text: 'Votre essai est terminé. Votre boutique ne prend plus de commandes.' }));
    } else if (!estPaye() && j > 3) { ban.classList.add('cache'); return; }
    else ban.appendChild(el('span', { text: 'Il vous reste ' + j + (j > 1 ? ' jours' : ' jour') + (estPaye() ? ' d’abonnement.' : ' d’essai gratuit.') }));
    ban.appendChild(el('button', { type: 'button', class: 'btn btn-action btn-petit', text: 'Payer mon abonnement', onclick: function () { allerA('abonnement'); } }));
    ban.classList.remove('cache');
  }

  function afficherAbonnement() {
    var j = joursRestants();
    $('abo-etat-titre').textContent = estPaye() ? 'Abonnement actif' : (j > 0 ? 'Essai gratuit' : 'Essai terminé');
    $('abo-jours').textContent = j > 0 ? j + (j > 1 ? ' jours restants' : ' jour restant') : '0 jour';
    $('abo-texte').textContent = j > 0
      ? 'Votre boutique prend des commandes jusqu’au ' + dateCourte(finAcces()) + '.'
      : 'Payez votre abonnement pour que vos clients puissent de nouveau commander.';
    var msg = 'Bonjour Jaaykatt_yii, je veux payer mon abonnement.\nBoutique : ' + etat.boutique.nom +
      '\nLien : ' + lienVitrine() + '\nE-mail : ' + (etat.user.email || '');
    $('payer-abonnement').href = JK.lienWhatsapp(window.JK_CONFIG.whatsappAbonnement, msg);
  }

  // ----- Vue d'ensemble -----
  function debutJour(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function valides() { return etat.commandes.filter(function (c) { return c.statut !== 'annulee'; }); }

  function afficherApercu() {
    var dev = etat.boutique.devise, auj = debutJour(new Date()).getTime();
    var duJour = valides().filter(function (c) { return debutJour(c.created_at).getTime() === auj; });
    var ventes = duJour.reduce(function (s, c) { return s + Number(c.total); }, 0);
    var toutes = valides();
    var moyen = toutes.length ? Math.round(toutes.reduce(function (s, c) { return s + Number(c.total); }, 0) / toutes.length) : 0;
    $('stat-commandes').textContent = JK.nombre(duJour.length);
    $('stat-ventes').textContent = JK.montant(ventes, dev);
    $('stat-panier').textContent = JK.montant(moyen, dev);
    $('bonjour').textContent = etat.boutique.nom;
    $('voir-vitrine').href = lienVitrine();

    // Graphique 7 jours
    var jours = [];
    for (var i = 6; i >= 0; i--) { var d = debutJour(new Date()); d.setDate(d.getDate() - i); jours.push({ d: d, total: 0 }); }
    valides().forEach(function (c) {
      var t = debutJour(c.created_at).getTime();
      jours.forEach(function (j) { if (j.d.getTime() === t) j.total += Number(c.total); });
    });
    dessinerGraphique(jours, dev);

    // Dernières commandes
    var zone = vider($('dernieres'));
    var dernieres = etat.commandes.slice(0, 5);
    if (!dernieres.length) zone.appendChild(el('p', { class: 'vide-texte', text: 'Pas encore de commande. Partagez votre lien pour recevoir les premières.' }));
    dernieres.forEach(function (c) {
      zone.appendChild(el('div', { class: 'ligne-courte' }, [
        el('div', null, [el('span', { class: 'mono', text: c.numero }), ' ', el('span', { class: 'discret petit', text: '· ' + c.client_nom })]),
        el('div', { style: 'display:flex;gap:10px;align-items:center' }, [
          el('span', { class: 'chiffres', text: JK.montant(c.total, dev) }),
          el('span', { class: 'statut statut-' + c.statut, text: STATUTS[c.statut] })])
      ]));
    });
    $('demarrage').classList.toggle('cache', etat.produits.length > 0);
  }

  function dessinerGraphique(jours, dev) {
    var NS = 'http://www.w3.org/2000/svg';
    var L = 560, H = 200, bas = 170, haut = 24, larg = L / 7;
    var max = Math.max.apply(null, jours.map(function (j) { return j.total; })) || 1;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + L + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Ventes des 7 derniers jours');
    function n(tag, attrs, texte) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (texte) e.textContent = texte; svg.appendChild(e); return e; }
    n('line', { x1: 0, x2: L, y1: bas, y2: bas, stroke: 'rgba(20,17,15,.15)' });
    var noms = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
    jours.forEach(function (j, i) {
      var h = j.total ? Math.max(4, (j.total / max) * (bas - haut)) : 2;
      var x = i * larg + larg * 0.2, w = larg * 0.6;
      var dernier = i === 6;
      n('rect', { x: x, y: bas - h, width: w, height: h, rx: 4, fill: dernier ? '#0B6B4F' : 'rgba(11,107,79,.35)' });
      n('text', { x: x + w / 2, y: bas + 18, 'text-anchor': 'middle' }, dernier ? 'auj.' : noms[j.d.getDay()]);
      if (j.total) n('text', { x: x + w / 2, y: bas - h - 6, 'text-anchor': 'middle' }, abrege(j.total));
    });
    var titre = document.createElementNS(NS, 'title');
    titre.textContent = jours.map(function (j) { return j.d.toLocaleDateString('fr-FR') + ' : ' + JK.montant(j.total, dev); }).join(', ');
    svg.insertBefore(titre, svg.firstChild);
    vider($('graphique')).appendChild(svg);
  }
  function abrege(v) {
    if (v >= 1e6) return (Math.round(v / 1e5) / 10).toString().replace('.', ',') + ' M';
    if (v >= 1e4) return Math.round(v / 1e3) + ' k';
    return JK.nombre(v);
  }

  // ----- Commandes -----
  function afficherCommandes() {
    var filtres = vider($('filtres-commandes'));
    var compte = { toutes: etat.commandes.length };
    Object.keys(STATUTS).forEach(function (s) { compte[s] = etat.commandes.filter(function (c) { return c.statut === s; }).length; });
    [['toutes', 'Toutes']].concat(Object.keys(STATUTS).map(function (s) { return [s, STATUTS[s]]; })).forEach(function (f) {
      filtres.appendChild(el('button', {
        type: 'button', class: etat.filtre === f[0] ? 'actif' : '', 'aria-pressed': String(etat.filtre === f[0]),
        text: f[1] + ' · ' + compte[f[0]], onclick: function () { etat.filtre = f[0]; afficherCommandes(); }
      }));
    });
    var badge = $('badge-nouvelles');
    badge.textContent = compte.nouvelle; badge.classList.toggle('cache', !compte.nouvelle);

    var liste = vider($('liste-commandes'));
    var cmd = etat.commandes.filter(function (c) { return etat.filtre === 'toutes' || c.statut === etat.filtre; });
    if (!cmd.length) { liste.appendChild(el('p', { class: 'vide-texte', text: 'Aucune commande ici pour le moment.' })); return; }
    var dev = etat.boutique.devise;
    cmd.forEach(function (c) {
      var articles = Array.isArray(c.articles) ? c.articles : [];
      var actions = el('div', { class: 'commande-actions' });
      [['en_preparation', 'En préparation'], ['livree', 'Livrée'], ['annulee', 'Annulée']].forEach(function (a) {
        if (c.statut === a[0]) return;
        actions.appendChild(el('button', {
          type: 'button', class: 'btn btn-petit ' + (a[0] === 'annulee' ? 'btn-texte' : (a[0] === 'livree' ? 'btn-action' : 'btn-ligne')),
          text: a[1], onclick: function (ev) { changerStatut(c, a[0], ev.currentTarget); }
        }));
      });
      var telPropre = String(c.client_tel || '').replace(/[^\d+]/g, '');
      liste.appendChild(el('article', { class: 'commande' + (c._neuve ? ' neuve' : '') }, [
        el('div', { class: 'commande-haut' }, [
          el('div', null, [el('div', { class: 'commande-num', text: c.numero }),
            el('div', { class: 'commande-date', text: new Date(c.created_at).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })]),
          el('span', { class: 'statut statut-' + c.statut, text: STATUTS[c.statut] })
        ]),
        el('div', { class: 'commande-client', text: c.client_nom }),
        el('p', { class: 'commande-detail' }, [el('a', { href: 'tel:' + telPropre, text: c.client_tel }), ' · ',
          el('a', { href: JK.lienWhatsapp(telPropre, 'Bonjour ' + c.client_nom + ', votre commande ' + c.numero + ' : '), target: '_blank', rel: 'noopener', text: 'WhatsApp' })]),
        c.adresse ? el('p', { class: 'commande-detail', text: c.adresse }) : null,
        c.note ? el('p', { class: 'commande-detail', text: 'Note : ' + c.note }) : null,
        el('ul', { class: 'commande-articles' }, articles.map(function (a) {
          return el('li', null, [el('span', { text: a.qte + ' × ' + a.nom }), el('span', { class: 'chiffres', text: JK.montant(a.sous_total, dev) })]);
        })),
        el('div', { class: 'commande-total' }, [el('span', { text: 'Total' }), el('span', { class: 'chiffres', text: JK.montant(c.total, dev) })]),
        actions
      ]));
    });
  }

  async function changerStatut(c, statut, btn) {
    btn.disabled = true;
    var r = await sb.from('commandes').update({ statut: statut }).eq('id', c.id).select('id, statut').single();
    if (r.error) { btn.disabled = false; JK.toast('Le statut n’a pas pu être changé.', 'erreur'); return; }
    c.statut = r.data.statut; c._neuve = false;
    toutAfficher();
  }

  // ----- Produits -----
  function afficherProduits() {
    var liste = vider($('liste-produits')), dev = etat.boutique.devise;
    if (!etat.produits.length) {
      liste.appendChild(el('div', { class: 'carte', style: 'text-align:center' }, [
        el('p', { class: 'discret', text: 'Vous n’avez pas encore de produit. Ajoutez le premier : une photo, un nom, un prix.' }),
        el('button', { type: 'button', class: 'btn btn-action', text: 'Ajouter un produit', onclick: function () { ouvrirProduit(null); } })]));
    }
    etat.produits.forEach(function (p) {
      var photo = JK.urlImageSure(p.photo_url);
      liste.appendChild(el('div', { class: 'produit-ligne' + (p.actif ? '' : ' masque') }, [
        photo ? el('img', { src: photo, alt: '', loading: 'lazy' }) : el('div', { class: 'sans-photo', 'aria-hidden': 'true' }),
        el('div', { class: 'infos' }, [
          el('div', { class: 'nom', text: p.nom }),
          el('div', { class: 'meta chiffres', text: JK.montant(p.prix, dev) + (p.categorie ? ' · ' + p.categorie : '') + (p.actif ? '' : ' · Masqué') })
        ]),
        el('div', { class: 'actions' }, [
          el('button', { type: 'button', class: 'btn btn-ligne btn-petit', text: 'Modifier', onclick: function () { ouvrirProduit(p); } }),
          el('button', { type: 'button', class: 'btn btn-texte btn-petit', text: p.actif ? 'Masquer' : 'Afficher', onclick: function (ev) { basculerProduit(p, ev.currentTarget); } })
        ])
      ]));
    });
    var dl = vider($('liste-categories'));
    var cats = [];
    etat.produits.forEach(function (p) { if (p.categorie && cats.indexOf(p.categorie) < 0) cats.push(p.categorie); });
    cats.forEach(function (c) { dl.appendChild(el('option', { value: c })); });
  }

  async function basculerProduit(p, btn) {
    btn.disabled = true;
    var r = await sb.from('produits').update({ actif: !p.actif }).eq('id', p.id).select('*').single();
    if (r.error) { btn.disabled = false; JK.toast('Modification impossible.', 'erreur'); return; }
    Object.assign(p, r.data); toutAfficher();
  }

  function ouvrirProduit(p) {
    etat.produitEdite = p; etat.photoFichier = null;
    $('titre-produit').textContent = p ? 'Modifier le produit' : 'Ajouter un produit';
    $('p-nom').value = p ? p.nom : '';
    $('p-prix').value = p ? String(p.prix) : '';
    $('p-categorie').value = p && p.categorie ? p.categorie : '';
    $('p-description').value = p && p.description ? p.description : '';
    $('p-actif').checked = p ? p.actif : true;
    $('p-photo').value = '';
    $('p-devise').textContent = '(' + JK.DEVISES[etat.boutique.devise].court + ')';
    var photo = p && JK.urlImageSure(p.photo_url);
    $('p-photo-apercu').classList.toggle('cache', !photo);
    if (photo) $('p-photo-apercu').src = photo;
    $('supprimer-produit').classList.toggle('cache', !p);
    erreur('erreur-produit', '');
    $('fenetre-produit').classList.remove('cache');
    $('p-nom').focus();
  }
  function fermerProduit() { $('fenetre-produit').classList.add('cache'); }

  // Réduit la photo (1200 px max, JPEG) pour qu'elle charge vite sur mobile.
  function compresser(fichier, taille) {
    return new Promise(function (ok, ko) {
      if (!/^image\/(jpeg|png|webp)$/.test(fichier.type)) return ko(new Error('format'));
      var img = new Image(), url = URL.createObjectURL(fichier);
      img.onload = function () {
        var r = Math.min(1, taille / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok(b) : ko(new Error('compression')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('lecture')); };
      img.src = url;
    });
  }
  async function envoyerImage(fichier, taille) {
    var blob = await compresser(fichier, taille);
    var chemin = etat.user.id + '/' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.jpg';
    var r = await sb.storage.from('produits').upload(chemin, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (r.error) throw r.error;
    return sb.storage.from('produits').getPublicUrl(chemin).data.publicUrl;
  }
  function cheminDepuisUrl(url) {
    var m = String(url || '').match(/\/storage\/v1\/object\/public\/produits\/(.+)$/);
    return m && m[1].indexOf(etat.user.id + '/') === 0 ? decodeURIComponent(m[1]) : null;
  }

  async function soumettreProduit(ev) {
    ev.preventDefault();
    var nom = $('p-nom').value.trim();
    var prixTexte = $('p-prix').value.replace(/[\s  ]/g, '');
    if (!nom) return erreur('erreur-produit', 'Écrivez le nom du produit.');
    if (!/^\d{1,13}$/.test(prixTexte)) return erreur('erreur-produit', 'Écrivez le prix en chiffres, sans virgule ni point. Ex. 25000');
    erreur('erreur-produit', '');
    var btn = $('btn-produit'); occupe(btn, true, 'Enregistrement…');
    try {
      var donnees = {
        nom: nom, prix: parseInt(prixTexte, 10),
        categorie: $('p-categorie').value.trim() || null,
        description: $('p-description').value.trim() || null,
        actif: $('p-actif').checked
      };
      var ancienne = etat.produitEdite && etat.produitEdite.photo_url;
      if (etat.photoFichier) donnees.photo_url = await envoyerImage(etat.photoFichier, 1200);
      var r;
      if (etat.produitEdite) {
        r = await sb.from('produits').update(donnees).eq('id', etat.produitEdite.id).select('*').single();
        if (r.error) throw r.error;
        Object.assign(etat.produitEdite, r.data);
        if (donnees.photo_url && ancienne) { var ch = cheminDepuisUrl(ancienne); if (ch) sb.storage.from('produits').remove([ch]); }
      } else {
        donnees.boutique_id = etat.boutique.id;
        donnees.ordre = etat.produits.length;
        r = await sb.from('produits').insert(donnees).select('*').single();
        if (r.error) throw r.error;
        etat.produits.push(r.data);
      }
      occupe(btn, false); fermerProduit(); toutAfficher();
      JK.toast('Produit enregistré');
    } catch (e) {
      occupe(btn, false);
      erreur('erreur-produit', e && e.message === 'format' ? 'Choisissez une photo en JPG, PNG ou WEBP.' : 'L’enregistrement n’a pas marché. Vérifiez votre connexion et réessayez.');
    }
  }

  async function supprimerProduit() {
    var p = etat.produitEdite;
    if (!p || !confirm('Supprimer « ' + p.nom + ' » ? Les anciennes commandes ne changent pas.')) return;
    var r = await sb.from('produits').delete().eq('id', p.id);
    if (r.error) { JK.toast('Suppression impossible.', 'erreur'); return; }
    var ch = cheminDepuisUrl(p.photo_url); if (ch) sb.storage.from('produits').remove([ch]);
    etat.produits = etat.produits.filter(function (x) { return x.id !== p.id; });
    fermerProduit(); toutAfficher(); JK.toast('Produit supprimé');
  }

  // ----- Ma boutique -----
  var formulaireBoutiqueRempli = false;
  function afficherBoutique() {
    var b = etat.boutique;
    $('lien-vitrine').textContent = lienVitrine();
    $('qr-lien').textContent = location.host + '/b/' + b.slug;
    $('qr-nom').textContent = b.nom;
    $('partager-lien').href = 'https://wa.me/?text=' + encodeURIComponent('Commandez chez ' + b.nom + ' ici : ' + lienVitrine());
    try {
      var qr = qrcode(0, 'M'); qr.addData(lienVitrine()); qr.make();
      $('image-qr').src = qr.createDataURL(8, 16);
    } catch (e) {}
    if (!formulaireBoutiqueRempli) {
      formulaireBoutiqueRempli = true;
      $('b-nom').value = b.nom; $('b-description').value = b.description || ''; $('b-ville').value = b.ville || '';
      $('b-whatsapp').value = b.whatsapp; remplirDevises($('b-devise'), b.devise);
      etat.couleur = b.theme_couleur; etat.logoFichier = null; etat.logoRetire = false;
      document.querySelectorAll('input[name=b-mode]').forEach(function (r) { r.checked = r.value === b.theme_mode; });
      var logo = JK.urlImageSure(b.logo_url);
      $('b-logo-apercu').classList.toggle('cache', !logo); if (logo) $('b-logo-apercu').src = logo;
      $('b-logo-retirer').classList.toggle('cache', !logo);
      dessinerCouleurs();
    }
    majApercu();
  }

  function dessinerCouleurs() {
    var zone = vider($('b-couleurs'));
    var liste = COULEURS.slice();
    if (etat.couleur && liste.indexOf(etat.couleur.toUpperCase()) < 0) liste[0] = etat.couleur;
    liste.forEach(function (c) {
      zone.appendChild(el('button', {
        type: 'button', style: 'background:' + c, 'aria-label': 'Couleur ' + c, 'aria-pressed': String(c.toUpperCase() === String(etat.couleur).toUpperCase()),
        onclick: function () { etat.couleur = c; dessinerCouleurs(); majApercu(); }
      }));
    });
  }

  var logoApercuUrl = null;
  function majApercu() {
    var ecran = document.querySelector('.mini-ecran');
    var mode = (document.querySelector('input[name=b-mode]:checked') || {}).value || etat.boutique.theme_mode;
    ecran.style.setProperty('--t', etat.couleur || etat.boutique.theme_couleur);
    ecran.classList.toggle('sombre', mode === 'sombre');
    var nom = $('b-nom').value.trim() || etat.boutique.nom;
    $('ap-nom').textContent = nom;
    $('ap-ville').textContent = $('b-ville').value.trim();
    var zoneLogo = vider($('ap-logo'));
    var src = logoApercuUrl || (!etat.logoRetire && JK.urlImageSure(etat.boutique.logo_url));
    if (src) zoneLogo.appendChild(el('img', { src: src, alt: '' }));
    else zoneLogo.textContent = nom.split(/\s+/).filter(Boolean).slice(0, 2).map(function (m) { return m[0]; }).join('').toUpperCase();
    var zp = vider($('ap-produits')), dev = $('b-devise').value || etat.boutique.devise;
    var exemples = etat.produits.filter(function (p) { return p.actif; }).slice(0, 4);
    if (!exemples.length) exemples = [{ nom: 'Votre produit', prix: 25000 }, { nom: 'Un autre produit', prix: 9000 }];
    exemples.forEach(function (p) {
      var ph = JK.urlImageSure(p.photo_url);
      zp.appendChild(el('div', { class: 'mini-art' }, [
        ph ? el('img', { class: 'ph', src: ph, alt: '' }) : el('span', { class: 'ph' }),
        el('div', null, [el('b', { text: p.nom }), el('i', { class: 'chiffres', text: JK.montant(p.prix, dev) })])
      ]));
    });
  }

  async function soumettreBoutique(ev) {
    ev.preventDefault();
    var wa = JK.normaliserWhatsapp($('b-whatsapp').value);
    var nom = $('b-nom').value.trim();
    if (nom.length < 2) return erreur('erreur-boutique', 'Écrivez le nom de la boutique.');
    if (!/^\+[1-9][0-9]{7,14}$/.test(wa)) return erreur('erreur-boutique', 'Écrivez le numéro WhatsApp avec l’indicatif du pays. Ex. +243971000000');
    erreur('erreur-boutique', '');
    var btn = $('btn-boutique'); occupe(btn, true, 'Enregistrement…');
    try {
      var donnees = {
        nom: nom, whatsapp: wa, devise: $('b-devise').value,
        description: $('b-description').value.trim() || null, ville: $('b-ville').value.trim() || null,
        theme_couleur: etat.couleur, theme_mode: (document.querySelector('input[name=b-mode]:checked') || {}).value || 'clair'
      };
      var ancien = etat.boutique.logo_url;
      if (etat.logoFichier) donnees.logo_url = await envoyerImage(etat.logoFichier, 400);
      else if (etat.logoRetire) donnees.logo_url = null;
      var r = await sb.from('boutiques').update(donnees).eq('id', etat.boutique.id).select('*').single();
      if (r.error) throw r.error;
      if ((etat.logoFichier || etat.logoRetire) && ancien) { var ch = cheminDepuisUrl(ancien); if (ch) sb.storage.from('produits').remove([ch]); }
      etat.boutique = r.data; etat.logoFichier = null; etat.logoRetire = false; logoApercuUrl = null;
      formulaireBoutiqueRempli = false;
      occupe(btn, false); toutAfficher(); JK.toast('Boutique enregistrée');
    } catch (e) {
      occupe(btn, false);
      erreur('erreur-boutique', e && e.message === 'format' ? 'Choisissez une image en JPG, PNG ou WEBP.' : 'L’enregistrement n’a pas marché. Réessayez.');
    }
  }

  async function copierLien() {
    try { await navigator.clipboard.writeText(lienVitrine()); JK.toast('Lien copié'); }
    catch (e) {
      var r = document.createRange(); r.selectNodeContents($('lien-vitrine'));
      var s = getSelection(); s.removeAllRanges(); s.addRange(r); JK.toast('Lien sélectionné : faites Copier');
    }
  }

  // ---------- Événements ----------
  function brancher() {
    $('onglet-connexion').addEventListener('click', function () { choisirModeAuth('connexion'); });
    $('onglet-inscription').addEventListener('click', function () { choisirModeAuth('inscription'); });
    $('form-auth').addEventListener('submit', soumettreAuth);
    $('lien-oubli').addEventListener('click', function () { $('o-email').value = $('a-email').value; erreur('erreur-oubli', ''); montrerBlocAuth('bloc-oubli'); });
    $('retour-connexion').addEventListener('click', function () { montrerBlocAuth('bloc-connexion'); });
    $('message-retour').addEventListener('click', function () { choisirModeAuth('connexion'); montrerBlocAuth('bloc-connexion'); });
    $('form-oubli').addEventListener('submit', soumettreOubli);
    $('form-nouveau-mdp').addEventListener('submit', soumettreNouveauMdp);

    $('s-nom').addEventListener('input', majLienAssistant);
    $('s-slug').addEventListener('input', function () { slugTouche = true; majLienAssistant(); });
    $('s-modifier-slug').addEventListener('click', function () { $('s-slug-zone').classList.remove('cache'); $('s-slug').focus(); });
    $('form-assistant').addEventListener('submit', soumettreAssistant);

    document.querySelectorAll('[data-deconnexion]').forEach(function (b) {
      b.addEventListener('click', async function () { await sb.auth.signOut(); location.href = '/app.html'; });
    });
    document.querySelectorAll('.menu nav button').forEach(function (b) { b.addEventListener('click', function () { allerA(b.dataset.section); }); });
    document.querySelectorAll('[data-aller]').forEach(function (b) { b.addEventListener('click', function () { allerA(b.dataset.aller); }); });

    $('ajouter-produit').addEventListener('click', function () { ouvrirProduit(null); });
    $('annuler-produit').addEventListener('click', fermerProduit);
    $('fenetre-produit').addEventListener('click', function (e) { if (e.target.id === 'fenetre-produit') fermerProduit(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerProduit(); });
    $('form-produit').addEventListener('submit', soumettreProduit);
    $('supprimer-produit').addEventListener('click', supprimerProduit);
    $('p-photo').addEventListener('change', function () {
      var f = this.files[0]; etat.photoFichier = f || null;
      if (f) { $('p-photo-apercu').src = URL.createObjectURL(f); $('p-photo-apercu').classList.remove('cache'); }
    });

    $('form-boutique').addEventListener('submit', soumettreBoutique);
    ['b-nom', 'b-ville', 'b-devise'].forEach(function (id) { $(id).addEventListener('input', majApercu); });
    document.querySelectorAll('input[name=b-mode]').forEach(function (r) { r.addEventListener('change', majApercu); });
    $('b-logo').addEventListener('change', function () {
      var f = this.files[0]; etat.logoFichier = f || null;
      if (f) { logoApercuUrl = URL.createObjectURL(f); etat.logoRetire = false; $('b-logo-apercu').src = logoApercuUrl; $('b-logo-apercu').classList.remove('cache'); $('b-logo-retirer').classList.remove('cache'); majApercu(); }
    });
    $('b-logo-retirer').addEventListener('click', function () {
      etat.logoRetire = true; etat.logoFichier = null; logoApercuUrl = null; $('b-logo').value = '';
      $('b-logo-apercu').classList.add('cache'); this.classList.add('cache'); majApercu();
    });
    $('copier-lien').addEventListener('click', copierLien);
    $('imprimer-qr').addEventListener('click', function () {
      document.body.classList.add('impression-qr'); window.print();
      setTimeout(function () { document.body.classList.remove('impression-qr'); }, 500);
    });
  }

  // ---------- Démarrage ----------
  brancher();
  if (new URLSearchParams(location.search).get('inscription')) choisirModeAuth('inscription');
  if (/type=recovery/.test(location.hash)) etat.recuperation = true;

  sb.auth.onAuthStateChange(function (evenement) {
    if (evenement === 'PASSWORD_RECOVERY') {
      etat.recuperation = true; montrerVue('vue-auth'); montrerBlocAuth('bloc-nouveau-mdp'); return;
    }
    if (etat.recuperation) return;
    if (evenement === 'SIGNED_IN') setTimeout(function () { if (!etat.boutique) chargerCompte(); }, 0);
    if (evenement === 'SIGNED_OUT') { etat.user = null; etat.boutique = null; montrerVue('vue-auth'); montrerBlocAuth('bloc-connexion'); }
  });
  if (!etat.recuperation) chargerCompte();
  else { montrerVue('vue-auth'); montrerBlocAuth('bloc-nouveau-mdp'); }
})();
