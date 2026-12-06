# Jaaykatt_yii

Votre boutique en ligne. Les commandes arrivent sur WhatsApp.

Un commerçant crée sa boutique en 2 minutes, ajoute ses produits, partage son lien.
Ses clients commandent depuis ce lien ; la commande arrive sur son WhatsApp et dans son tableau de bord.
Jaaykatt_yii ne touche jamais l'argent des clients. 14 jours gratuits, puis 10 $ par mois.

## Pages

| Fichier | Rôle |
|---|---|
| `index.html` | Page de vente |
| `app.html` | Connexion, création de la boutique, tableau de bord |
| `b.html` | Vitrine publique, servie à `/b/nom-de-la-boutique` (voir `vercel.json`) |
| `assets/config.js` | URL Supabase et clé **publique** uniquement |

## Base de données (Supabase)

- `supabase/migrations/` : tables, RLS, fonction `passer_commande`, stockage, déclencheurs d'e-mails.
- `supabase/functions/notifier/` : envoi des e-mails (bienvenue, nouvelle commande) via Resend.

Secrets à mettre dans Supabase → Edge Functions → Secrets (jamais dans ce dépôt) :

- `RESEND_API_KEY` : la clé Resend
- `RESEND_FROM` (facultatif) : l'expéditeur, ex. `Jaaykatt_yii <commandes@votre-domaine.com>`
- `SITE_URL` (facultatif) : l'adresse du site en ligne

Aucune clé secrète ne doit jamais être ajoutée dans ce dépôt.
