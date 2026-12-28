/* ==========================================================
   GAME INSTANT KEYS — i18n
   Supports: English (en), French (fr), Spanish (es), German (de)
   - Detects the visitor's browser language on first visit
   - Remembers the choice in localStorage (key: gik_lang)
   - Provides t(), list(), apply() and a header language switcher
   ========================================================== */
(function () {
  "use strict";

  var STORAGE_KEY = "gik_lang";

  var META = {
    en: { label: "English", locale: "en-US", htmlLang: "en" },
    fr: { label: "Français", locale: "fr-FR", htmlLang: "fr" },
    es: { label: "Español", locale: "es-ES", htmlLang: "es" },
    de: { label: "Deutsch", locale: "de-DE", htmlLang: "de" }
  };

  var DICT = {
    en: {
      "doc.title": "Checkout · Grand Theft Auto VI · {store}",
      "lang.label": "Language",
      "secure.pill": "256-bit SSL secure checkout",

      "badge.instant": "Instant delivery",
      "badge.digital": "Digital code",
      "badge.mature": "Mature 17+",
      "hero.tagline": "Digital game code · Delivered to your inbox in seconds",
      "step.platform": "1 · Choose your platform",
      "step.edition": "2 · Choose your edition",

      "perk.instant.title": "Instant code",
      "perk.instant.desc": "Emailed right after payment",
      "perk.secure.title": "Secure payment",
      "perk.secure.desc": "Encrypted by our provider",
      "perk.support.title": "24/7 support",
      "perk.support.desc": "Real humans, fast replies",

      "checkout.title": "Checkout",
      "checkout.sub": "Your code is delivered instantly to your email.",
      "pay.card": "Card",
      "pay.crypto": "Crypto",

      "field.email": "Email",
      "field.email.hint": "— your code is sent here",
      "err.email": "Enter a valid email so we can deliver your code.",
      "field.phone": "Phone number",
      "field.phone.hint": "— for SMS confirmation",
      "ph.phone": "+1 555 000 1234",
      "err.phone": "Enter a valid phone number — your confirmation code is sent there.",
      "field.card": "Card details",
      "err.card": "Please check your card details.",
      "field.name": "Name on card",
      "ph.name": "Full name",
      "err.name": "Required.",
      "field.country": "Country",
      "field.address": "Billing address",
      "ph.address": "Street address, apt, suite",
      "err.address": "Please enter your billing address.",
      "field.city": "City",
      "ph.city": "City",
      "field.postal": "Postal code",
      "ph.postal": "ZIP / Postal code",
      "err.postal": "Enter a valid postal code.",

      "crypto.paywith": "Pay with",
      "crypto.send": "Send",
      "crypto.amount": "{amount} in {symbol}",
      "crypto.rate.note": "Use the current market rate — see the live total above",
      "crypto.copy": "Copy",
      "crypto.copied": "Copied!",
      "crypto.copyfail": "Copy failed",
      "field.txid": "Transaction ID / hash",
      "field.txid.hint": "(optional, speeds up verification)",
      "ph.txid": "Paste your tx hash after sending",
      "crypto.note": "Scan the QR code or copy the address above with your wallet app and send the exact amount shown. Your code is emailed once the transaction is confirmed on-chain — this usually takes a few minutes depending on network congestion.",
      "crypto.network": "Send <b>{symbol}</b> on the <b>{network}</b> network only. Sending on any other network (e.g. ERC20, TRC20) will result in permanent loss of funds.",

      "promo.label": "Promo code",
      "ph.promo": "Enter code",
      "promo.apply": "Apply",
      "promo.applied": "✓ {code} applied — {pct}% off",
      "promo.invalid": "That code isn't valid.",

      "sum.discount": "Promo discount",
      "sum.delivery": "Delivery",
      "sum.delivery.value": "Instant · Free",
      "sum.tax": "Estimated tax",
      "sum.tax.pending": "Calculated at payment",
      "sum.total": "Total",
      "sum.saved": "You save {amount} today",

      "pay.button": "🔒 Pay {total} & get my code",
      "pay.button.crypto": "₿ I've sent the payment",
      "fine.card": "Payments are encrypted and processed securely. We never store your card.",
      "guarantee.title": "Code guarantee.",
      "guarantee.body": "If your code doesn't activate, we replace it or refund you in full — no hassle.",
      "sticky.buy": "Buy now",

      "faq.title": "Questions before you buy",
      "faq.q1": "How fast do I get my code?",
      "faq.a1": "Instantly. As soon as your payment is confirmed, your code appears on screen and is emailed to you.",
      "faq.q2": "How do I redeem it?",
      "faq.a2": "Open the store on your console (PlayStation Store or Microsoft Store), choose \"Redeem code\", and enter the code from your email. The game downloads right away.",
      "faq.q3": "Is my region supported?",
      "faq.a3": "Codes are region-matched to the country you select at checkout. Pick the country your console account is registered in.",
      "faq.q4": "What if something goes wrong?",
      "faq.a4": "Our support team is available 24/7. If a code fails to activate, we replace it or refund you in full.",

      "footer.text": "© {year} {store}. Grand Theft Auto and related marks are trademarks of their respective owners.",

      "platform.pc.sub": "Coming later",
      "edition.standard.name": "Standard Edition",
      "edition.standard.p1": "Full base game",
      "edition.standard.p2": "Online access included",
      "edition.deluxe.name": "Deluxe Edition",
      "edition.deluxe.p1": "Full base game",
      "edition.deluxe.p2": "Bonus in-game cash pack",
      "edition.deluxe.p3": "Exclusive vehicles & outfits",
      "edition.best": "Best value",

      "modal.title": "You're in. Welcome to Leonida.",
      "modal.body": "Your order is confirmed. Your code was sent to <b>{email}</b>.",
      "modal.done": "Done",
      "modal.crypto.title": "Thanks — verifying your payment",
      "modal.crypto.body": "We're confirming your {symbol} transaction on-chain. Your code will be emailed to <b>{email}</b> once it's confirmed.",

      "err.payment": "Payment couldn't be completed: {msg}. You have not been charged.",

      "refused.doc.title": "Payment declined · Checkout",
      "refused.title": "Your payment was declined",
      "refused.body": "We couldn't charge your card. No funds were taken and your order has not been placed. This can happen for a few reasons — an incorrect card number, insufficient funds, or your bank blocking the transaction.",
      "refused.reason": "Reason",
      "refused.amount": "Amount",
      "refused.email": "Email",
      "refused.phone": "Phone",
      "refused.tryagain": "Try again",
      "refused.reason.card_declined": "Card declined by issuing bank",
      "refused.reason.insufficient_funds": "Insufficient funds",
      "refused.reason.expired_card": "Card expired",
      "refused.reason.default": "Card declined",

      "countries": ["United States", "United Kingdom", "Canada", "Germany", "France", "Spain", "Italy", "Netherlands", "Australia", "Morocco", "United Arab Emirates", "Other"]
    },

    fr: {
      "doc.title": "Paiement · Grand Theft Auto VI · {store}",
      "lang.label": "Langue",
      "secure.pill": "Paiement sécurisé SSL 256 bits",

      "badge.instant": "Livraison instantanée",
      "badge.digital": "Code numérique",
      "badge.mature": "Déconseillé aux moins de 17 ans",
      "hero.tagline": "Code de jeu numérique · Livré dans votre boîte mail en quelques secondes",
      "step.platform": "1 · Choisissez votre plateforme",
      "step.edition": "2 · Choisissez votre édition",

      "perk.instant.title": "Code immédiat",
      "perk.instant.desc": "Envoyé par e-mail dès le paiement",
      "perk.secure.title": "Paiement sécurisé",
      "perk.secure.desc": "Chiffré par notre prestataire",
      "perk.support.title": "Assistance 24/7",
      "perk.support.desc": "De vrais humains, réponse rapide",

      "checkout.title": "Paiement",
      "checkout.sub": "Votre code est livré instantanément par e-mail.",
      "pay.card": "Carte",
      "pay.crypto": "Crypto",

      "field.email": "E-mail",
      "field.email.hint": "— votre code est envoyé ici",
      "err.email": "Saisissez un e-mail valide pour recevoir votre code.",
      "field.phone": "Numéro de téléphone",
      "field.phone.hint": "— pour la confirmation par SMS",
      "ph.phone": "+33 6 12 34 56 78",
      "err.phone": "Saisissez un numéro de téléphone valide — le code de confirmation y est envoyé.",
      "field.card": "Informations de la carte",
      "err.card": "Veuillez vérifier les informations de votre carte.",
      "field.name": "Nom sur la carte",
      "ph.name": "Nom complet",
      "err.name": "Obligatoire.",
      "field.country": "Pays",
      "field.address": "Adresse de facturation",
      "ph.address": "Numéro et rue, appartement",
      "err.address": "Veuillez saisir votre adresse de facturation.",
      "field.city": "Ville",
      "ph.city": "Ville",
      "field.postal": "Code postal",
      "ph.postal": "Code postal",
      "err.postal": "Saisissez un code postal valide.",

      "crypto.paywith": "Payer en",
      "crypto.send": "Envoyez",
      "crypto.amount": "{amount} en {symbol}",
      "crypto.rate.note": "Utilisez le taux du marché actuel — voir le total ci-dessus",
      "crypto.copy": "Copier",
      "crypto.copied": "Copié !",
      "crypto.copyfail": "Copie impossible",
      "field.txid": "ID de transaction / hash",
      "field.txid.hint": "(facultatif, accélère la vérification)",
      "ph.txid": "Collez le hash après l'envoi",
      "crypto.note": "Scannez le QR code ou copiez l'adresse ci-dessus dans votre application de portefeuille et envoyez le montant exact indiqué. Votre code est envoyé par e-mail dès que la transaction est confirmée sur la blockchain — cela prend généralement quelques minutes selon la congestion du réseau.",
      "crypto.network": "Envoyez <b>{symbol}</b> uniquement sur le réseau <b>{network}</b>. Un envoi sur un autre réseau (par ex. ERC20, TRC20) entraînera une perte définitive des fonds.",

      "promo.label": "Code promo",
      "ph.promo": "Saisir le code",
      "promo.apply": "Appliquer",
      "promo.applied": "✓ {code} appliqué — {pct} % de réduction",
      "promo.invalid": "Ce code n'est pas valide.",

      "sum.discount": "Réduction promo",
      "sum.delivery": "Livraison",
      "sum.delivery.value": "Instantanée · Offerte",
      "sum.tax": "Taxes estimées",
      "sum.tax.pending": "Calculées au paiement",
      "sum.total": "Total",
      "sum.saved": "Vous économisez {amount} aujourd'hui",

      "pay.button": "🔒 Payer {total} & recevoir mon code",
      "pay.button.crypto": "₿ J'ai envoyé le paiement",
      "fine.card": "Les paiements sont chiffrés et traités en toute sécurité. Nous ne stockons jamais votre carte.",
      "guarantee.title": "Garantie du code.",
      "guarantee.body": "Si votre code ne s'active pas, nous le remplaçons ou vous remboursons intégralement — sans complication.",
      "sticky.buy": "Acheter",

      "faq.title": "Questions avant d'acheter",
      "faq.q1": "En combien de temps vais-je recevoir mon code ?",
      "faq.a1": "Immédiatement. Dès que votre paiement est confirmé, votre code s'affiche et vous est envoyé par e-mail.",
      "faq.q2": "Comment l'utiliser ?",
      "faq.a2": "Ouvrez la boutique de votre console (PlayStation Store ou Microsoft Store), choisissez « Utiliser un code » et saisissez le code reçu par e-mail. Le jeu se télécharge aussitôt.",
      "faq.q3": "Ma région est-elle prise en charge ?",
      "faq.a3": "Les codes sont adaptés au pays sélectionné au paiement. Choisissez le pays dans lequel votre compte console est enregistré.",
      "faq.q4": "Et si quelque chose ne va pas ?",
      "faq.a4": "Notre équipe d'assistance est disponible 24/7. Si un code ne s'active pas, nous le remplaçons ou vous remboursons intégralement.",

      "footer.text": "© {year} {store}. Grand Theft Auto et les marques associées appartiennent à leurs propriétaires respectifs.",

      "platform.pc.sub": "Bientôt disponible",
      "edition.standard.name": "Édition Standard",
      "edition.standard.p1": "Jeu de base complet",
      "edition.standard.p2": "Accès en ligne inclus",
      "edition.deluxe.name": "Édition Deluxe",
      "edition.deluxe.p1": "Jeu de base complet",
      "edition.deluxe.p2": "Pack d'argent en jeu offert",
      "edition.deluxe.p3": "Véhicules et tenues exclusifs",
      "edition.best": "Meilleur rapport qualité-prix",

      "modal.title": "C'est fait. Bienvenue à Leonida.",
      "modal.body": "Votre commande est confirmée. Votre code a été envoyé à <b>{email}</b>.",
      "modal.done": "Fermer",
      "modal.crypto.title": "Merci — vérification de votre paiement",
      "modal.crypto.body": "Nous vérifions votre transaction {symbol} sur la blockchain. Votre code sera envoyé à <b>{email}</b> dès confirmation.",

      "err.payment": "Le paiement n'a pas pu aboutir : {msg}. Vous n'avez pas été débité.",

      "refused.doc.title": "Paiement refusé · Commande",
      "refused.title": "Votre paiement a été refusé",
      "refused.body": "Nous n'avons pas pu débiter votre carte. Aucun montant n'a été prélevé et votre commande n'a pas été enregistrée. Cela peut arriver pour plusieurs raisons : numéro de carte incorrect, fonds insuffisants ou blocage de la transaction par votre banque.",
      "refused.reason": "Motif",
      "refused.amount": "Montant",
      "refused.email": "E-mail",
      "refused.phone": "Téléphone",
      "refused.tryagain": "Réessayer",
      "refused.reason.card_declined": "Carte refusée par la banque émettrice",
      "refused.reason.insufficient_funds": "Fonds insuffisants",
      "refused.reason.expired_card": "Carte expirée",
      "refused.reason.default": "Carte refusée",

      "countries": ["États-Unis", "Royaume-Uni", "Canada", "Allemagne", "France", "Espagne", "Italie", "Pays-Bas", "Australie", "Maroc", "Émirats arabes unis", "Autre"]
    },

    es: {
      "doc.title": "Pago · Grand Theft Auto VI · {store}",
      "lang.label": "Idioma",
      "secure.pill": "Pago seguro SSL de 256 bits",

      "badge.instant": "Entrega instantánea",
      "badge.digital": "Código digital",
      "badge.mature": "Mayores de 17 años",
      "hero.tagline": "Código de juego digital · Entregado en tu correo en segundos",
      "step.platform": "1 · Elige tu plataforma",
      "step.edition": "2 · Elige tu edición",

      "perk.instant.title": "Código inmediato",
      "perk.instant.desc": "Enviado por correo tras el pago",
      "perk.secure.title": "Pago seguro",
      "perk.secure.desc": "Cifrado por nuestro proveedor",
      "perk.support.title": "Soporte 24/7",
      "perk.support.desc": "Personas reales, respuestas rápidas",

      "checkout.title": "Pago",
      "checkout.sub": "Tu código se envía al instante a tu correo.",
      "pay.card": "Tarjeta",
      "pay.crypto": "Cripto",

      "field.email": "Correo electrónico",
      "field.email.hint": "— aquí enviamos tu código",
      "err.email": "Introduce un correo válido para poder enviarte el código.",
      "field.phone": "Número de teléfono",
      "field.phone.hint": "— para la confirmación por SMS",
      "ph.phone": "+34 612 34 56 78",
      "err.phone": "Introduce un número de teléfono válido — allí se envía el código de confirmación.",
      "field.card": "Datos de la tarjeta",
      "err.card": "Revisa los datos de tu tarjeta.",
      "field.name": "Nombre en la tarjeta",
      "ph.name": "Nombre completo",
      "err.name": "Obligatorio.",
      "field.country": "País",
      "field.address": "Dirección de facturación",
      "ph.address": "Calle, número, piso",
      "err.address": "Introduce tu dirección de facturación.",
      "field.city": "Ciudad",
      "ph.city": "Ciudad",
      "field.postal": "Código postal",
      "ph.postal": "Código postal",
      "err.postal": "Introduce un código postal válido.",

      "crypto.paywith": "Pagar con",
      "crypto.send": "Envía",
      "crypto.amount": "{amount} en {symbol}",
      "crypto.rate.note": "Usa el tipo de cambio actual — consulta el total arriba",
      "crypto.copy": "Copiar",
      "crypto.copied": "¡Copiado!",
      "crypto.copyfail": "No se pudo copiar",
      "field.txid": "ID de transacción / hash",
      "field.txid.hint": "(opcional, acelera la verificación)",
      "ph.txid": "Pega el hash tras el envío",
      "crypto.note": "Escanea el código QR o copia la dirección de arriba en tu monedero y envía el importe exacto indicado. Tu código se envía por correo cuando la transacción se confirma en la cadena — normalmente tarda unos minutos según la congestión de la red.",
      "crypto.network": "Envía <b>{symbol}</b> solo por la red <b>{network}</b>. Enviarlo por otra red (p. ej. ERC20, TRC20) provocará la pérdida definitiva de los fondos.",

      "promo.label": "Código promo",
      "ph.promo": "Introduce el código",
      "promo.apply": "Aplicar",
      "promo.applied": "✓ {code} aplicado — {pct} % de descuento",
      "promo.invalid": "Ese código no es válido.",

      "sum.discount": "Descuento promo",
      "sum.delivery": "Entrega",
      "sum.delivery.value": "Instantánea · Gratis",
      "sum.tax": "Impuestos estimados",
      "sum.tax.pending": "Se calculan al pagar",
      "sum.total": "Total",
      "sum.saved": "Ahorras {amount} hoy",

      "pay.button": "🔒 Pagar {total} y recibir mi código",
      "pay.button.crypto": "₿ He enviado el pago",
      "fine.card": "Los pagos se cifran y procesan de forma segura. Nunca almacenamos tu tarjeta.",
      "guarantee.title": "Garantía del código.",
      "guarantee.body": "Si tu código no se activa, lo sustituimos o te devolvemos el importe íntegro — sin complicaciones.",
      "sticky.buy": "Comprar",

      "faq.title": "Preguntas antes de comprar",
      "faq.q1": "¿Cuánto tarda en llegar mi código?",
      "faq.a1": "Al instante. En cuanto se confirma el pago, tu código aparece en pantalla y se envía a tu correo.",
      "faq.q2": "¿Cómo lo canjeo?",
      "faq.a2": "Abre la tienda de tu consola (PlayStation Store o Microsoft Store), elige «Canjear código» e introduce el código de tu correo. El juego se descarga al momento.",
      "faq.q3": "¿Mi región es compatible?",
      "faq.a3": "Los códigos se ajustan al país que elijas al pagar. Elige el país donde esté registrada tu cuenta de consola.",
      "faq.q4": "¿Y si algo va mal?",
      "faq.a4": "Nuestro equipo de soporte está disponible 24/7. Si un código no se activa, lo sustituimos o te devolvemos el importe íntegro.",

      "footer.text": "© {year} {store}. Grand Theft Auto y las marcas relacionadas son marcas de sus respectivos propietarios.",

      "platform.pc.sub": "Próximamente",
      "edition.standard.name": "Edición Estándar",
      "edition.standard.p1": "Juego base completo",
      "edition.standard.p2": "Acceso en línea incluido",
      "edition.deluxe.name": "Edición Deluxe",
      "edition.deluxe.p1": "Juego base completo",
      "edition.deluxe.p2": "Paquete de dinero del juego extra",
      "edition.deluxe.p3": "Vehículos y atuendos exclusivos",
      "edition.best": "Mejor valor",

      "modal.title": "Ya estás dentro. Bienvenido a Leonida.",
      "modal.body": "Tu pedido está confirmado. Tu código se ha enviado a <b>{email}</b>.",
      "modal.done": "Listo",
      "modal.crypto.title": "Gracias — verificando tu pago",
      "modal.crypto.body": "Estamos confirmando tu transacción de {symbol} en la cadena. Tu código se enviará a <b>{email}</b> en cuanto se confirme.",

      "err.payment": "No se pudo completar el pago: {msg}. No se te ha cobrado.",

      "refused.doc.title": "Pago rechazado · Pedido",
      "refused.title": "Tu pago ha sido rechazado",
      "refused.body": "No hemos podido cobrar tu tarjeta. No se ha cobrado ningún importe y tu pedido no se ha realizado. Puede ocurrir por varios motivos: número de tarjeta incorrecto, fondos insuficientes o bloqueo de la transacción por tu banco.",
      "refused.reason": "Motivo",
      "refused.amount": "Importe",
      "refused.email": "Correo",
      "refused.phone": "Teléfono",
      "refused.tryagain": "Reintentar",
      "refused.reason.card_declined": "Tarjeta rechazada por el banco emisor",
      "refused.reason.insufficient_funds": "Fondos insuficientes",
      "refused.reason.expired_card": "Tarjeta caducada",
      "refused.reason.default": "Tarjeta rechazada",

      "countries": ["Estados Unidos", "Reino Unido", "Canadá", "Alemania", "Francia", "España", "Italia", "Países Bajos", "Australia", "Marruecos", "Emiratos Árabes Unidos", "Otro"]
    },

    de: {
      "doc.title": "Kasse · Grand Theft Auto VI · {store}",
      "lang.label": "Sprache",
      "secure.pill": "256-Bit-SSL-sichere Kasse",

      "badge.instant": "Sofortige Lieferung",
      "badge.digital": "Digitaler Code",
      "badge.mature": "Ab 17 Jahren",
      "hero.tagline": "Digitaler Spielcode · In Sekunden in deinem Postfach",
      "step.platform": "1 · Plattform wählen",
      "step.edition": "2 · Edition wählen",

      "perk.instant.title": "Sofortiger Code",
      "perk.instant.desc": "Direkt nach der Zahlung per E-Mail",
      "perk.secure.title": "Sichere Zahlung",
      "perk.secure.desc": "Verschlüsselt durch unseren Anbieter",
      "perk.support.title": "Support 24/7",
      "perk.support.desc": "Echte Menschen, schnelle Antworten",

      "checkout.title": "Kasse",
      "checkout.sub": "Dein Code wird sofort an deine E-Mail gesendet.",
      "pay.card": "Karte",
      "pay.crypto": "Krypto",

      "field.email": "E-Mail",
      "field.email.hint": "— hierhin senden wir deinen Code",
      "err.email": "Gib eine gültige E-Mail-Adresse ein, damit wir den Code senden können.",
      "field.phone": "Telefonnummer",
      "field.phone.hint": "— für die SMS-Bestätigung",
      "ph.phone": "+49 151 2345678",
      "err.phone": "Gib eine gültige Telefonnummer ein — dorthin geht der Bestätigungscode.",
      "field.card": "Kartendaten",
      "err.card": "Bitte prüfe deine Kartendaten.",
      "field.name": "Name auf der Karte",
      "ph.name": "Vollständiger Name",
      "err.name": "Erforderlich.",
      "field.country": "Land",
      "field.address": "Rechnungsadresse",
      "ph.address": "Straße, Hausnummer, Wohnung",
      "err.address": "Bitte gib deine Rechnungsadresse ein.",
      "field.city": "Stadt",
      "ph.city": "Stadt",
      "field.postal": "Postleitzahl",
      "ph.postal": "PLZ",
      "err.postal": "Gib eine gültige Postleitzahl ein.",

      "crypto.paywith": "Zahlen mit",
      "crypto.send": "Sende",
      "crypto.amount": "{amount} in {symbol}",
      "crypto.rate.note": "Nutze den aktuellen Marktkurs — siehe Gesamtbetrag oben",
      "crypto.copy": "Kopieren",
      "crypto.copied": "Kopiert!",
      "crypto.copyfail": "Kopieren fehlgeschlagen",
      "field.txid": "Transaktions-ID / Hash",
      "field.txid.hint": "(optional, beschleunigt die Prüfung)",
      "ph.txid": "Hash nach dem Senden einfügen",
      "crypto.note": "Scanne den QR-Code oder kopiere die Adresse oben in deine Wallet-App und sende den exakt angezeigten Betrag. Dein Code wird per E-Mail verschickt, sobald die Transaktion on-chain bestätigt ist — je nach Netzauslastung dauert das meist einige Minuten.",
      "crypto.network": "Sende <b>{symbol}</b> ausschließlich im Netzwerk <b>{network}</b>. Eine Überweisung über ein anderes Netzwerk (z. B. ERC20, TRC20) führt zum endgültigen Verlust der Gelder.",

      "promo.label": "Aktionscode",
      "ph.promo": "Code eingeben",
      "promo.apply": "Anwenden",
      "promo.applied": "✓ {code} angewendet — {pct} % Rabatt",
      "promo.invalid": "Dieser Code ist ungültig.",

      "sum.discount": "Rabatt",
      "sum.delivery": "Lieferung",
      "sum.delivery.value": "Sofort · Kostenlos",
      "sum.tax": "Geschätzte Steuern",
      "sum.tax.pending": "Wird bei Zahlung berechnet",
      "sum.total": "Gesamt",
      "sum.saved": "Du sparst heute {amount}",

      "pay.button": "🔒 {total} zahlen & Code erhalten",
      "pay.button.crypto": "₿ Ich habe bezahlt",
      "fine.card": "Zahlungen werden verschlüsselt und sicher verarbeitet. Wir speichern deine Karte nie.",
      "guarantee.title": "Code-Garantie.",
      "guarantee.body": "Wenn dein Code nicht aktiviert werden kann, ersetzen wir ihn oder erstatten dir den vollen Betrag — unkompliziert.",
      "sticky.buy": "Jetzt kaufen",

      "faq.title": "Fragen vor dem Kauf",
      "faq.q1": "Wie schnell erhalte ich meinen Code?",
      "faq.a1": "Sofort. Sobald die Zahlung bestätigt ist, erscheint dein Code auf dem Bildschirm und wird dir per E-Mail zugesandt.",
      "faq.q2": "Wie löse ich ihn ein?",
      "faq.a2": "Öffne den Store deiner Konsole (PlayStation Store oder Microsoft Store), wähle „Code einlösen“ und gib den Code aus deiner E-Mail ein. Das Spiel wird sofort heruntergeladen.",
      "faq.q3": "Wird meine Region unterstützt?",
      "faq.a3": "Codes sind auf das beim Kauf gewählte Land abgestimmt. Wähle das Land, in dem dein Konsolenkonto registriert ist.",
      "faq.q4": "Was, wenn etwas schiefgeht?",
      "faq.a4": "Unser Support ist rund um die Uhr erreichbar. Wenn ein Code nicht funktioniert, ersetzen wir ihn oder erstatten dir den vollen Betrag.",

      "footer.text": "© {year} {store}. Grand Theft Auto und zugehörige Marken sind Marken ihrer jeweiligen Inhaber.",

      "platform.pc.sub": "Später verfügbar",
      "edition.standard.name": "Standard Edition",
      "edition.standard.p1": "Vollständiges Basisspiel",
      "edition.standard.p2": "Online-Zugang inklusive",
      "edition.deluxe.name": "Deluxe Edition",
      "edition.deluxe.p1": "Vollständiges Basisspiel",
      "edition.deluxe.p2": "Bonus-Paket mit Ingame-Geld",
      "edition.deluxe.p3": "Exklusive Fahrzeuge & Outfits",
      "edition.best": "Bestes Angebot",

      "modal.title": "Du bist dabei. Willkommen in Leonida.",
      "modal.body": "Deine Bestellung ist bestätigt. Dein Code wurde an <b>{email}</b> gesendet.",
      "modal.done": "Fertig",
      "modal.crypto.title": "Danke — wir prüfen deine Zahlung",
      "modal.crypto.body": "Wir bestätigen deine {symbol}-Transaktion on-chain. Dein Code wird an <b>{email}</b> gesendet, sobald sie bestätigt ist.",

      "err.payment": "Die Zahlung konnte nicht abgeschlossen werden: {msg}. Es wurde nichts belastet.",

      "refused.doc.title": "Zahlung abgelehnt · Bestellung",
      "refused.title": "Deine Zahlung wurde abgelehnt",
      "refused.body": "Wir konnten deine Karte nicht belasten. Es wurde kein Betrag abgebucht und deine Bestellung wurde nicht aufgegeben. Das kann mehrere Gründe haben — eine falsche Kartennummer, unzureichende Deckung oder eine Sperre durch deine Bank.",
      "refused.reason": "Grund",
      "refused.amount": "Betrag",
      "refused.email": "E-Mail",
      "refused.phone": "Telefon",
      "refused.tryagain": "Erneut versuchen",
      "refused.reason.card_declined": "Karte von der ausstellenden Bank abgelehnt",
      "refused.reason.insufficient_funds": "Unzureichende Deckung",
      "refused.reason.expired_card": "Karte abgelaufen",
      "refused.reason.default": "Karte abgelehnt",

      "countries": ["USA", "Vereinigtes Königreich", "Kanada", "Deutschland", "Frankreich", "Spanien", "Italien", "Niederlande", "Australien", "Marokko", "Vereinigte Arabische Emirate", "Andere"]
    }
  };

  var listeners = [];
  var lang = "en";

  function normalize(code) {
    if (!code) return null;
    var primary = String(code).toLowerCase().replace("_", "-").split("-")[0];
    return Object.prototype.hasOwnProperty.call(DICT, primary) ? primary : null;
  }

  function readSaved() {
    try { return normalize(localStorage.getItem(STORAGE_KEY)); } catch (e) { return null; }
  }

  function detectBrowser() {
    var list = (navigator.languages && navigator.languages.length)
      ? navigator.languages
      : [navigator.language || navigator.userLanguage];
    for (var i = 0; i < list.length; i++) {
      var hit = normalize(list[i]);
      if (hit) return hit;
    }
    return "en";
  }

  function t(key, vars) {
    var table = DICT[lang] || DICT.en;
    var out = table[key];
    if (out === undefined) out = DICT.en[key];
    if (out === undefined) return key;
    if (typeof out !== "string") return out;
    if (!vars) return out;
    return out.replace(/\{(\w+)\}/g, function (m, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m;
    });
  }

  function list(key) {
    var table = DICT[lang] || DICT.en;
    var out = table[key] !== undefined ? table[key] : DICT.en[key];
    return Array.isArray(out) ? out.slice() : null;
  }

  function apply(root) {
    var scope = root || document;
    document.documentElement.lang = META[lang].htmlLang;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n]"), function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n-html]"), function (el) {
      el.innerHTML = t(el.getAttribute("data-i18n-html"));
    });
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n-ph]"), function (el) {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-ph")));
    });
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n-aria]"), function (el) {
      el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria")));
    });
  }

  function setLang(code, persist) {
    var next = normalize(code) || "en";
    var changed = next !== lang;
    lang = next;
    if (persist !== false) {
      try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* private mode */ }
    }
    try { document.documentElement.lang = META[lang].htmlLang; } catch (e) {}
    if (changed) {
      apply(document);
      listeners.forEach(function (fn) { try { fn(lang); } catch (e) { console.error(e); } });
    }
    return lang;
  }

  function onChange(fn) {
    if (typeof fn === "function") listeners.push(fn);
  }

  function meta(code) { return META[normalize(code) || "en"]; }

  function mountSwitcher(select) {
    if (!select) return;
    select.innerHTML = Object.keys(META).map(function (code) {
      return '<option value="' + code + '">' + META[code].label + "</option>";
    }).join("");
    select.value = lang;
    select.addEventListener("change", function () { setLang(select.value, true); });
    onChange(function (next) { select.value = next; });
  }

  // Decide the language before anything renders.
  lang = readSaved() || detectBrowser();

  window.I18n = {
    t: t,
    list: list,
    apply: apply,
    setLang: setLang,
    get lang() { return lang; },
    languages: function () { return Object.keys(META); },
    meta: meta,
    onChange: onChange,
    mountSwitcher: mountSwitcher,
    storageKey: STORAGE_KEY
  };
})();
