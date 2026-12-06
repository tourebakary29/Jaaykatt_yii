// Outils partagés par toutes les pages.
(function () {
  var DEVISES = {
    CDF: { court: 'FC', nom: 'Franc congolais' },
    USD: { court: '$', nom: 'Dollar américain' },
    XAF: { court: 'FCFA', nom: 'Franc CFA (Afrique centrale)' },
    XOF: { court: 'FCFA', nom: 'Franc CFA (Afrique de l’Ouest)' },
    KES: { court: 'KSh', nom: 'Shilling kényan' },
    RWF: { court: 'FRw', nom: 'Franc rwandais' },
    UGX: { court: 'USh', nom: 'Shilling ougandais' },
    TZS: { court: 'TSh', nom: 'Shilling tanzanien' },
    BIF: { court: 'FBu', nom: 'Franc burundais' },
    NGN: { court: '₦', nom: 'Naira nigérian' },
    GHS: { court: 'GH₵', nom: 'Cedi ghanéen' }
  };

  // 36000 -> "36 000" (espace insécable fine)
  function nombre(n) {
    n = Math.round(Number(n) || 0);
    var s = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (n < 0 ? '-' : '') + s;
  }
  // 36000, 'CDF' -> "36 000 FC"
  function montant(n, devise) {
    var d = DEVISES[devise] || { court: devise || '' };
    return nombre(n) + ' ' + d.court;
  }

  // Crée un élément DOM. Le texte est toujours inséré comme TEXTE, jamais comme HTML.
  function el(tag, attrs, enfants) {
    var e = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    (enfants || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }

  function vider(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }

  // N'accepte que les liens d'images de notre propre stockage Supabase.
  function urlImageSure(url) {
    if (!url) return null;
    try {
      var u = new URL(url);
      var base = new URL(window.JK_CONFIG.supabaseUrl);
      if (u.protocol === 'https:' && u.host === base.host && u.pathname.indexOf('/storage/v1/object/public/') === 0) return u.href;
    } catch (e) {}
    return null;
  }

  function slugifier(t) {
    return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  }

  function normaliserWhatsapp(t) {
    var s = (t || '').replace(/[^\d+]/g, '');
    if (s.indexOf('00') === 0) s = '+' + s.slice(2);
    if (s && s[0] !== '+') s = '+' + s;
    return s;
  }

  function lienWhatsapp(numero, message) {
    return 'https://wa.me/' + String(numero || '').replace(/[^\d]/g, '') + '?text=' + encodeURIComponent(message);
  }

  function client() {
    return window.supabase.createClient(window.JK_CONFIG.supabaseUrl, window.JK_CONFIG.supabaseKey);
  }

  function toast(msg, type) {
    var t = document.createElement('div');
    t.className = 'toast' + (type === 'erreur' ? ' toast-erreur' : '');
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('visible'); }, 10);
    setTimeout(function () { t.classList.remove('visible'); setTimeout(function () { t.remove(); }, 300); }, 3200);
  }

  window.JK = {
    DEVISES: DEVISES, nombre: nombre, montant: montant, el: el, vider: vider,
    urlImageSure: urlImageSure, slugifier: slugifier, normaliserWhatsapp: normaliserWhatsapp,
    lienWhatsapp: lienWhatsapp, client: client, toast: toast
  };
})();
