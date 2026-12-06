// Edge Function "notifier" : envoie les e-mails Jaaykatt_yii via Resend.
// Appelée par la base (déclencheurs) avec seulement { type, id }.
// Elle relit tout dans la base et n'envoie qu'UNE fois par boutique / commande :
// un appel répété ou malveillant ne peut donc rien envoyer de plus.
// La clé Resend vient du secret RESEND_API_KEY (jamais dans le code).
import { createClient } from "jsr:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EXPEDITEUR = Deno.env.get("RESEND_FROM") ?? "Jaaykatt_yii <onboarding@resend.dev>";
const SITE = Deno.env.get("SITE_URL") ?? "https://jaaykattyii.vercel.app";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const DEVISES: Record<string, string> = {
  CDF: "FC", USD: "$", XAF: "FCFA", XOF: "FCFA", KES: "KSh", RWF: "FRw",
  UGX: "USh", TZS: "TSh", BIF: "FBu", NGN: "₦", GHS: "GH₵",
};
const montant = (n: number, d: string) =>
  Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " " + (DEVISES[d] ?? d);

const echapper = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function gabarit(titre: string, lignes: string[], bouton: { texte: string; lien: string }) {
  return `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#F6F1E9;font-family:Arial,Helvetica,sans-serif;color:#14110F">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1E9;padding:24px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E5DED3;border-radius:12px">
<tr><td style="padding:24px 24px 8px"><img src="${SITE}/assets/symbole.png" width="36" height="36" alt="" style="vertical-align:middle;border-radius:8px">
<span style="font-weight:bold;font-size:18px;vertical-align:middle;margin-left:8px">Jaaykatt_yii</span></td></tr>
<tr><td style="padding:16px 24px 0"><h1 style="font-size:22px;margin:0 0 12px">${titre}</h1>
${lignes.map((l) => `<p style="font-size:15px;line-height:1.55;margin:0 0 10px">${l}</p>`).join("")}</td></tr>
<tr><td style="padding:12px 24px 28px"><a href="${bouton.lien}" style="display:inline-block;background:#0B6B4F;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:10px">${bouton.texte}</a></td></tr>
</table></td></tr></table></body></html>`;
}

async function envoyer(a: string, sujet: string, html: string, texte: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EXPEDITEUR, to: [a], subject: sujet, html, text: texte }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

async function emailProprietaire(proprietaire: string) {
  const { data } = await db.auth.admin.getUserById(proprietaire);
  return data?.user?.email ?? null;
}

async function bienvenue(id: string) {
  // On "réserve" l'envoi : une seule fois, même si on nous appelle plusieurs fois.
  const { data: b } = await db.from("boutiques").update({ bienvenue_envoyee_at: new Date().toISOString() })
    .eq("id", id).is("bienvenue_envoyee_at", null).select("id, nom, slug, proprietaire, essai_jusqu_au").maybeSingle();
  if (!b) return "deja";
  try {
    const email = await emailProprietaire(b.proprietaire);
    if (!email) return "sans-email";
    const lien = `${SITE}/b/${b.slug}`;
    await envoyer(email, `Bienvenue sur Jaaykatt_yii, ${b.nom}`,
      gabarit(`Votre boutique est en ligne`, [
        `Bonjour, <strong>${echapper(b.nom)}</strong> est prête.`,
        `Votre lien à partager : <a href="${lien}" style="color:#0B6B4F">${echapper(lien)}</a>`,
        `Ajoutez vos produits avec une photo et un prix, puis partagez ce lien dans vos statuts WhatsApp. Vous avez 14 jours gratuits.`,
      ], { texte: "Ajouter mes produits", lien: `${SITE}/app.html` }),
      `Votre boutique ${b.nom} est en ligne.\nVotre lien : ${lien}\nAjoutez vos produits : ${SITE}/app.html\n\nJaaykatt_yii`);
    return "envoye";
  } catch (e) {
    await db.from("boutiques").update({ bienvenue_envoyee_at: null }).eq("id", id);
    throw e;
  }
}

async function commande(id: string) {
  const { data: c } = await db.from("commandes").update({ notifiee_at: new Date().toISOString() })
    .eq("id", id).is("notifiee_at", null).select("id, numero, total, client_nom, adresse, articles, boutique_id").maybeSingle();
  if (!c) return "deja";
  try {
    const { data: b } = await db.from("boutiques").select("nom, devise, proprietaire").eq("id", c.boutique_id).single();
    if (!b) return "sans-boutique";
    const email = await emailProprietaire(b.proprietaire);
    if (!email) return "sans-email";
    const total = montant(Number(c.total), b.devise);
    const articles = (Array.isArray(c.articles) ? c.articles : []) as { nom: string; qte: number; sous_total: number }[];
    const liste = articles.map((a) => `${echapper(a.qte)} × ${echapper(a.nom)} : ${montant(Number(a.sous_total), b.devise)}`).join("<br>");
    await envoyer(email, `Nouvelle commande ${c.numero} · ${total}`,
      gabarit(`Nouvelle commande <span style="font-family:'Courier New',monospace">${echapper(c.numero)}</span>`, [
        `Client : <strong>${echapper(c.client_nom)}</strong>${c.adresse ? "<br>Adresse : " + echapper(c.adresse) : ""}`,
        liste,
        `<strong>Total : ${total}</strong>`,
      ], { texte: "Voir la commande", lien: `${SITE}/app.html` }),
      `Nouvelle commande ${c.numero} · ${total}\nClient : ${c.client_nom}\n\n` +
        articles.map((a) => `${a.qte} x ${a.nom} : ${montant(Number(a.sous_total), b.devise)}`).join("\n") +
        `\n\nVoir : ${SITE}/app.html`);
    return "envoye";
  } catch (e) {
    await db.from("commandes").update({ notifiee_at: null }).eq("id", id);
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  if (!RESEND_API_KEY) return new Response(JSON.stringify({ ok: false, raison: "RESEND_API_KEY manquante" }), { status: 503 });
  let corps: { type?: string; id?: string };
  try { corps = await req.json(); } catch { return new Response("JSON invalide", { status: 400 }); }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!corps.id || !uuid.test(corps.id)) return new Response("id invalide", { status: 400 });
  try {
    let resultat;
    if (corps.type === "bienvenue") resultat = await bienvenue(corps.id);
    else if (corps.type === "commande") resultat = await commande(corps.id);
    else return new Response("type invalide", { status: 400 });
    return new Response(JSON.stringify({ ok: true, resultat }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
