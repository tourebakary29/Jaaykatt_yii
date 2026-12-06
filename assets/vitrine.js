// Vitrine publique : /b/nom-de-la-boutique
(function () {
  var el = JK.el, vider = JK.vider;
  var sb = JK.client();
  var vitrine = document.getElementById('vitrine');
  var boutique = null, produits = [], panier = {}, categorieActive = null;

  function lireSlug() {
    var m = location.pathname.match(/^\/b\/([a-z0-9-]{3,30})\/?$/);
    if (m) return m[1];
    var q = new URLSearchParams(location.search).get('s');
    return q && /^[a-z0-9-]{3,30}$/.test(q) ? q : null;
  }

  function messagePlein(titre, texte) {
    vider(vitrine).appendChild(el('div', { class: 'message-plein' }, [
      el('h1', { text: titre, style: 'font-size:24px' }),
      texte ? el('p', { class: 'discret', text: texte }) : null,
      el('a', { class: 'propulse', href: '/' }, [el('img', { src: '/assets/symbole.svg', alt: '' }), 'Propulsé par ', el('b', { text: 'Jaaykatt_yii' })])
    ]));
  }

  function cleStockage() { return 'jk_panier_' + boutique.slug; }
  function sauver() { try { localStorage.setItem(cleStockage(), JSON.stringify(panier)); } catch (e) {} }
  function charger() {
    try {
      var p = JSON.parse(localStorage.getItem(cleStockage()) || '{}');
      Object.keys(p).forEach(function (id) {
        if (produits.some(function (x) { return x.id === id; }) && p[id] > 0) panier[id] = Math.min(50, p[id] | 0);
      });
    } catch (e) {}
  }

  function produitParId(id) { for (var i = 0; i < produits.length; i++) if (produits[i].id === id) return produits[i]; return null; }
  function lignes() {
    return Object.keys(panier).filter(function (id) { return panier[id] > 0 && produitParId(id); })
      .map(function (id) { var p = produitParId(id); return { produit: p, qte: panier[id], sous_total: p.prix * panier[id] }; });
  }
  function totalPanier() { return lignes().reduce(function (s, l) { return s + l.sous_total; }, 0); }
  function nbArticles() { return lignes().reduce(function (s, l) { return s + l.qte; }, 0); }

  function changer(id, delta) {
    var n = (panier[id] || 0) + delta;
    if (n <= 0) delete panier[id]; else if (nbArticles() + delta <= 50) panier[id] = n;
    else JK.toast('50 articles au maximum par commande', 'erreur');
    sauver(); afficherProduits(); majBarre();
  }

  function enCours() {
    var fin = new Date(boutique.essai_jusqu_au);
    if (boutique.paye_jusqu_au && new Date(boutique.paye_jusqu_au) > fin) fin = new Date(boutique.paye_jusqu_au);
    return fin > new Date();
  }

  function initiales(nom) {
    return nom.split(/\s+/).filter(Boolean).slice(0, 2).map(function (m) { return m[0]; }).join('').toUpperCase();
  }

  function afficherTout() {
    document.title = boutique.nom + ' · Commander en ligne';
    document.documentElement.style.setProperty('--theme', boutique.theme_couleur);
    if (boutique.theme_mode === 'sombre') document.body.classList.add('sombre');

    var logo = JK.urlImageSure(boutique.logo_url);
    var cats = [];
    produits.forEach(function (p) { if (p.categorie && cats.indexOf(p.categorie) < 0) cats.push(p.categorie); });

    vider(vitrine);
    vitrine.appendChild(el('header', { class: 'entete' }, [
      logo ? el('img', { class: 'logo', src: logo, alt: '' }) : el('div', { class: 'initiales', 'aria-hidden': 'true', text: initiales(boutique.nom) }),
      el('div', null, [el('h1', { text: boutique.nom }), boutique.ville ? el('div', { class: 'ville', text: boutique.ville }) : null])
    ]));
    if (boutique.description) vitrine.appendChild(el('p', { class: 'description', text: boutique.description }));

    if (!enCours()) {
      vitrine.appendChild(el('div', { class: 'vide' }, [el('p', { text: 'Cette boutique ne prend pas de commandes en ligne pour le moment.' }),
        el('a', { class: 'btn btn-theme', href: JK.lienWhatsapp(boutique.whatsapp, 'Bonjour ' + boutique.nom + ', ') , rel: 'noopener' }, ['Écrire sur WhatsApp'])]));
    } else {
      if (cats.length > 1) {
        var barre = el('nav', { class: 'categories', 'aria-label': 'Catégories' });
        var toutes = [null].concat(cats);
        toutes.forEach(function (c) {
          barre.appendChild(el('button', {
            type: 'button', class: c === categorieActive ? 'actif' : '', text: c === null ? 'Tout' : c,
            onclick: function () { categorieActive = c; afficherTout(); }
          }));
        });
        vitrine.appendChild(barre);
      }
      vitrine.appendChild(el('div', { class: 'produits', id: 'liste-produits' }));
      afficherProduits();
    }
    vitrine.appendChild(el('a', { class: 'propulse', href: '/' }, [el('img', { src: '/assets/symbole.svg', alt: '' }), 'Propulsé par ', el('b', { text: 'Jaaykatt_yii' })]));
    majBarre();
  }

  function afficherProduits() {
    var liste = document.getElementById('liste-produits');
    if (!liste) return;
    vider(liste);
    var visibles = produits.filter(function (p) { return !categorieActive || p.categorie === categorieActive; });
    if (!visibles.length) { liste.appendChild(el('p', { class: 'vide', text: 'Aucun produit pour le moment.' })); return; }
    visibles.forEach(function (p) {
      var q = panier[p.id] || 0;
      var photo = JK.urlImageSure(p.photo_url);
      var ctrl = q > 0
        ? el('div', { class: 'qte' }, [
            el('button', { type: 'button', 'aria-label': 'Retirer un ' + p.nom, text: '−', onclick: function () { changer(p.id, -1); } }),
            el('span', { class: 'chiffres', text: String(q) }),
            el('button', { type: 'button', class: 'ajouter', 'aria-label': 'Ajouter un ' + p.nom, text: '+', onclick: function () { changer(p.id, 1); } })])
        : el('div', { class: 'qte' }, [
            el('button', { type: 'button', class: 'ajouter', 'aria-label': 'Ajouter ' + p.nom + ' au panier', text: '+', onclick: function () { changer(p.id, 1); } })]);
      liste.appendChild(el('article', { class: 'produit' }, [
        photo ? el('img', { class: 'photo', src: photo, alt: '', loading: 'lazy' }) : el('div', { class: 'photo', 'aria-hidden': 'true' }),
        el('div', { class: 'infos' }, [
          el('h3', { text: p.nom }),
          p.description ? el('p', { class: 'desc', text: p.description }) : null,
          el('div', { class: 'prix chiffres', text: JK.montant(p.prix, boutique.devise) })
        ]),
        ctrl
      ]));
    });
  }

  function majBarre() {
    var n = nbArticles();
    document.getElementById('barre-panier').classList.toggle('cache', n === 0);
    document.getElementById('barre-texte').textContent = 'Voir le panier · ' + n + (n > 1 ? ' articles' : ' article');
    document.getElementById('barre-total').textContent = JK.montant(totalPanier(), boutique ? boutique.devise : '');
  }

  function ouvrirPanier() {
    var zone = vider(document.getElementById('lignes-panier'));
    lignes().forEach(function (l) {
      zone.appendChild(el('div', { class: 'ligne-panier' }, [
        el('span', { text: l.qte + ' × ' + l.produit.nom }),
        el('span', { class: 'chiffres', text: JK.montant(l.sous_total, boutique.devise) })]));
    });
    document.getElementById('total-panier').textContent = JK.montant(totalPanier(), boutique.devise);
    try {
      var c = JSON.parse(localStorage.getItem('jk_client') || '{}');
      ['nom', 'tel', 'adresse'].forEach(function (k) { var i = document.getElementById('c-' + k); if (c[k] && !i.value) i.value = c[k]; });
    } catch (e) {}
    document.getElementById('erreur-commande').classList.add('cache');
    document.getElementById('feuille').classList.remove('cache');
    document.getElementById('c-nom').focus();
  }
  function fermerPanier() { document.getElementById('feuille').classList.add('cache'); }

  function composerMessage(numero, articles, total, nom, tel, adresse, note) {
    var t = [];
    t.push('Bonjour ' + boutique.nom + ', voici ma commande.');
    t.push('');
    t.push('Commande n° ' + (numero || '(sans numéro)'));
    articles.forEach(function (a) { t.push('- ' + a.qte + ' x ' + a.nom + ' : ' + JK.montant(a.sous_total, boutique.devise)); });
    t.push('');
    t.push('Total : ' + JK.montant(total, boutique.devise));
    t.push('');
    t.push('Nom : ' + nom);
    t.push('Téléphone : ' + tel);
    if (adresse) t.push('Adresse : ' + adresse);
    if (note) t.push('Note : ' + note);
    return t.join('\n');
  }

  function avecDelai(promesse, ms) {
    return Promise.race([promesse, new Promise(function (_, rej) { setTimeout(function () { rej({ delai: true }); }, ms); })]);
  }

  async function commander(ev) {
    ev.preventDefault();
    var nom = document.getElementById('c-nom').value.trim();
    var tel = document.getElementById('c-tel').value.trim();
    var adresse = document.getElementById('c-adresse').value.trim();
    var note = document.getElementById('c-note').value.trim();
    var err = document.getElementById('erreur-commande');
    err.classList.add('cache');
    if (!nom) { err.textContent = 'Écrivez votre nom.'; err.classList.remove('cache'); return; }
    if (tel.replace(/[^\d]/g, '').length < 6) { err.textContent = 'Écrivez votre numéro de téléphone.'; err.classList.remove('cache'); return; }
    var ls = lignes();
    if (!ls.length) { fermerPanier(); return; }
    try { localStorage.setItem('jk_client', JSON.stringify({ nom: nom, tel: tel, adresse: adresse })); } catch (e) {}

    var btn = document.getElementById('btn-commander');
    btn.disabled = true; btn.textContent = 'Envoi de la commande…';

    var articles = ls.map(function (l) { return { id: l.produit.id, qte: l.qte }; });
    var message;
    try {
      var res = await avecDelai(sb.rpc('passer_commande', {
        p_slug: boutique.slug, p_articles: articles, p_nom: nom, p_tel: tel, p_adresse: adresse || null, p_note: note || null
      }), 5000);
      if (res.error) {
        // Erreur métier venant de la base (panier refusé, trop de commandes…) : on l'explique au client.
        if (res.error.code === 'P0001') {
          err.textContent = res.error.message; err.classList.remove('cache');
          btn.disabled = false; btn.textContent = 'Commander sur WhatsApp';
          return;
        }
        throw res.error;
      }
      var d = res.data;
      message = composerMessage(d.numero, d.articles, d.total, nom, tel, adresse, note);
    } catch (e) {
      // La base ne répond pas : on ouvre WhatsApp quand même, on ne perd jamais une vente.
      message = composerMessage(null, ls.map(function (l) { return { nom: l.produit.nom, qte: l.qte, sous_total: l.sous_total }; }),
        totalPanier(), nom, tel, adresse, note);
    }
    panier = {}; sauver(); majBarre(); afficherProduits(); fermerPanier();
    btn.disabled = false; btn.textContent = 'Commander sur WhatsApp';
    document.getElementById('form-commande').reset();
    window.location.href = JK.lienWhatsapp(boutique.whatsapp, message);
  }

  async function demarrer() {
    var slug = lireSlug();
    if (!slug) { messagePlein('Boutique introuvable', 'Vérifiez le lien qu’on vous a envoyé.'); return; }
    var r = await sb.from('boutiques')
      .select('id, slug, nom, whatsapp, devise, description, ville, logo_url, theme_couleur, theme_mode, essai_jusqu_au, paye_jusqu_au')
      .eq('slug', slug).maybeSingle();
    if (r.error) { messagePlein('Connexion difficile', 'Vérifiez votre connexion internet puis rechargez la page.'); return; }
    if (!r.data) { messagePlein('Boutique introuvable', 'Vérifiez le lien qu’on vous a envoyé.'); return; }
    boutique = r.data;
    var p = await sb.from('produits').select('id, nom, description, prix, photo_url, categorie, ordre')
      .eq('boutique_id', boutique.id).eq('actif', true).order('ordre').order('created_at');
    produits = p.data || [];
    charger();
    afficherTout();
  }

  document.getElementById('ouvrir-panier').addEventListener('click', ouvrirPanier);
  document.getElementById('fermer-panier').addEventListener('click', fermerPanier);
  document.getElementById('feuille').addEventListener('click', function (e) { if (e.target.id === 'feuille') fermerPanier(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerPanier(); });
  document.getElementById('form-commande').addEventListener('submit', commander);
  demarrer();
})();
