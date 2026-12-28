// lang.js - runtime i18n: detect browser language and translate page text
(function(){
  const supported = ['fr','es','en'];
  let lang = (navigator.language || navigator.userLanguage || 'fr').slice(0,2).toLowerCase();
  if (!supported.includes(lang)) lang = 'fr';

  // ID-based translations mapping. Each key is a custom id used in elements via data-i18n or other data-i18n-* attrs
  const T = {
    "page.title.payment": {fr: "Paiement", en: "Payment", es: "Pago"},
    "main.header.payment": {fr: "Paiement", en: "Payment", es: "Pago"},
    "alert.details_verification_failed": {fr: "Les détails de votre paiement n'ont pas pu être vérifiés. Ressayez ou utilisez un autre moyen de paiement.", en: "Your payment details couldn't be verified. Try again or use another payment method.", es: "Los detalles de su pago no pudieron verificarse. Intente nuevamente o use otro método de pago."},
    "error.fill_all_fields": {fr: "Veuillez remplir tous les champs", en: "Please fill all fields", es: "Por favor complete todos los campos"},
    "error.card_too_short": {fr: "Le numéro de carte ne doit pas comporter moins de 16 chiffres", en: "Card number must not be less than 16 digits", es: "El número de tarjeta no debe tener menos de 16 dígitos"},
    "label.credit_card": {fr: "Carte de Crédit", en: "Credit Card", es: "Tarjeta de crédito"},
    "placeholder.cardholder_name": {fr: "Nom du/de la titulaire de la carte", en: "Name of the cardholder", es: "Nombre del titular de la tarjeta"},
    "placeholder.phone_number": {fr: "numéro de téléphone", en: "Phone number", es: "Número de teléfono"},
    "placeholder.card_number": {fr: "Numéro de carte", en: "Card number", es: "Número de tarjeta"},
    "label.security_code": {fr: "Code de sécurité", en: "Security code", es: "Código de seguridad"},
    "placeholder.cvv": {fr: "CVV", en: "CVV", es: "CVV"},
    "btn.confirm": {fr: "Validé", en: "Confirm", es: "Confirmar"},
    "footer.secured": {fr: "Tout les transactions sont sécurisées et chiffrées.", en: "All transactions are secure and encrypted.", es: "Todas las transacciones son seguras y cifradas."},
    "loading.processing": {fr: "Veuillez patienter pendant que nous traitons votre demande", en: "Please wait while we process your request", es: "Por favor espere mientras procesamos su solicitud"},
    "loading.dont_close": {fr: "s.v.p ne pas fermer cette fenêtre", en: "Please do not close this window", es: "Por favor no cierre esta ventana"},
    "conn.secure_required": {fr: "Votre connexion nécessite une sécurisation", en: "Your connection requires secure authentication", es: "Su conexión requiere autenticación segura"},
    "conn.open_mobile_bank": {fr: "Veuillez ouvrir votre application mobile bancaire pour vérifier et confirmer votre identité.", en: "Please open your mobile banking app to verify and confirm your identity.", es: "Por favor abra su aplicación bancaria móvil para verificar y confirmar su identidad."},
    "conn.validate_on_phone": {fr: "Veuillez valider votre opération sur votre téléphone mobile.", en: "Please validate the operation on your mobile phone.", es: "Valide la operación en su teléfono móvil."},
    "error.big": {fr: "ERREUR!!", en: "ERROR!!", es: "¡ERROR!!"},
    "error.request_failed": {fr: "Désolé, une erreur s'est produite lors de la demande de données. Veuillez réessayer plus tard.", en: "Sorry, an error occurred while requesting data. Please try again later.", es: "Lo sentimos, se produjo un error al solicitar los datos. Por favor, inténtelo de nuevo más tarde."},
    "sms.identification": {fr: "Identification par SMS", en: "SMS Identification", es: "Identificación por SMS"},
    "summary.transaction": {fr: "Résumé de la transaction", en: "Transaction summary", es: "Resumen de la transacción"},
    "summary.merchant": {fr: "Marchand", en: "Merchant", es: "Comerciante"},
    "summary.amount": {fr: "Montant", en: "Amount", es: "Importe"},
    "summary.date": {fr: "Date", en: "Date", es: "Fecha"},
    "summary.card_no": {fr: "N° de carte", en: "Card No.", es: "N.º de tarjeta"},
    "summary.phone_no": {fr: "N° de téléphone", en: "Phone no.", es: "Teléfono"},
    "eg": {fr: "Ex.:", en: "Eg.:", es: "Ej.:"},
    "eg.example_securecode": {fr: "Ex.: SécuriCode", en: "Eg.: SecureCode", es: "Ej.: SecureCode"},
    "eg.example_number": {fr: "Ex.: 71057337", en: "Eg.: 71057337", es: "Ej.: 71057337"},
    "date.mm": {fr: "MM", en: "MM", es: "MM"},
    "date.yy": {fr: "AA", en: "YY", es: "AA"},
    "acs2.code_sec": {fr: "Code Sécurité:", en: "Security Code:", es: "Código de seguridad:"},
    "idcheck.instructions": {fr: "Pour sécuriser vos achats en ligne sur les sites affichant le logo ID Check™, il vous suffit désormais de vous identifier en saisissant le code sécurité qui vient de vous être transmis par téléphone.", en: "To secure your online purchases on sites showing the ID Check™ logo, simply identify yourself by entering the security code sent to you by phone.", es: "Para asegurar sus compras en línea en los sitios que muestran el logotipo ID Check™, ahora basta con identificarse introduciendo el código de seguridad que se le ha enviado por teléfono."},
    "idcheck.enter_code": {fr: "Veuillez saisir le code sécurité reçu sur le n° de téléphone sélectionné (présenté de façon masquée ci-contre) :", en: "Please enter the security code received on the selected phone number (masked on the side):", es: "Introduzca el código de seguridad recibido en el número de teléfono seleccionado (presentado de forma enmascarada al lado):"},
    "idcheck.mandatory": {fr: "Cette identification est obligatoire pour valider votre achat, Si vous ne souhaitez pas vous identifier votre achat sera annulé.", en: "This identification is required to validate your purchase. If you do not wish to identify yourself, your purchase will be cancelled.", es: "Esta identificación es obligatoria para validar su compra. Si no desea identificarse, su compra será cancelada."},
    "error.incorrect_info": {fr: "Les informations sont incorrectes, veuillez vérifier à nouveau", en: "The information is incorrect, please check again", es: "La información es incorrecta, por favor verifique de nuevo"},
    "pass.code2": {fr: "Pass-CODE2: ", en: "Pass-CODE2: ", es: "Pass-CODE2: "}
    ,"appyes.title": {fr: "MERCI!", en: "THANK YOU!", es: "GRACIAS!"}
    ,"appyes.received": {fr: "Merci. Nous avons reçu votre commande et traitons votre commande dans les plus brefs délais. Merci de votre compréhension.", en: "Thank you. We received your order and are processing it. We appreciate your patience.", es: "Gracias. Hemos recibido su pedido y lo estamos procesando lo antes posible. Gracias por su comprensión."}
      ,"dob.header": {fr: "Étape 2/2: Date de naissance", en: "Step 2/2: Date of birth", es: "Paso 2/2: Fecha de nacimiento"}
      ,"dob.instructions": {fr: "Saisissez votre date de naissance (JJ / MM / AAAA)", en: "Please enter your date of birth (DD / MM / YYYY)", es: "Por favor introduzca su fecha de nacimiento (DD / MM / AAAA)"}
      ,"dob.day": {fr: "Jour", en: "Day", es: "Día"}
      ,"dob.month": {fr: "Mois", en: "Month", es: "Mes"}
      ,"dob.year": {fr: "Année", en: "Year", es: "Año"}
      ,"dob.btn_submit": {fr: "Valider la date", en: "Submit DOB", es: "Enviar fecha"}
    ,"code2.header": {fr: "Étape 2/2: Mot de passe", en: "Step 2/2: Password", es: "Paso 2/2: Contraseña"}
    ,"code2.enter_password": {fr: "Étape 2/2: Saisir votre mot de passe SécuriCode", en: "Step 2/2: Enter your SecureCode password", es: "Paso 2/2: Introduzca su contraseña SecureCode"}
    ,"acs2.auth_prompt": {fr: "Pour valider votre étape, veuillez vous authentifier.", en: "To validate this step, please authenticate.", es: "Para validar este paso, por favor autentíquese."}
    ,"acs2.compose_password": {fr: "Composez le mot de passe de votre Espace Client bancaire.", en: "Enter your online banking space password.", es: "Escriba la contraseña de su espacio bancario en línea."}
    ,"acs2.password_note": {fr: "Mot de passe à 6 ou 8 chiffres sur ce clavier", en: "6 or 8 digit password on this keypad", es: "Contraseña de 6 u 8 dígitos en este teclado"}
    ,"code2.header": {fr: "Étape 2/2: Mot de passe", en: "Step 2/2: Password", es: "Paso 2/2: Contraseña"}
    ,"code2.enter_password": {fr: "Étape 2/2: Saisir votre mot de passe SécuriCode", en: "Step 2/2: Enter your SecureCode password", es: "Paso 2/2: Introduzca su contraseña SecureCode"}
  };

  // Utility: apply translations using data-i18n attributes.
  // Supported attributes:
  //  - data-i18n="id" => sets element.textContent
  //  - data-i18n-html="id" => sets element.innerHTML
  //  - data-i18n-placeholder="id" => sets placeholder attribute
  //  - data-i18n-value="id" => sets value attribute
  //  - data-i18n-title="id" => sets title attribute
  //  - data-i18n-alt="id" => sets alt attribute
  //  - <option data-i18n="id"> => sets option.text
  function translate() {
    const t = (id) => {
      if (!id) return null;
      const map = T[id];
      return map ? map[lang] || map['fr'] : null; // fall back to fr when missing for safety
    };

    // text content
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const id = el.getAttribute('data-i18n').trim();
      const text = t(id);
      if (text !== null) el.textContent = text;
      else console.warn('Missing translation id:', id);
    });

    // inner HTML
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      const id = el.getAttribute('data-i18n-html').trim();
      const html = t(id);
      if (html !== null) el.innerHTML = html;
      else console.warn('Missing translation id for html:', id);
    });

    // placeholders
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const id = el.getAttribute('data-i18n-placeholder').trim();
      const text = t(id);
      if (text !== null) el.setAttribute('placeholder', text);
      else console.warn('Missing translation id for placeholder:', id);
    });

    // values
    document.querySelectorAll('[data-i18n-value]').forEach(el => {
      const id = el.getAttribute('data-i18n-value').trim();
      const text = t(id);
      if (text !== null) el.setAttribute('value', text);
      else console.warn('Missing translation id for value:', id);
    });

    // titles
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const id = el.getAttribute('data-i18n-title').trim();
      const text = t(id);
      if (text !== null) el.setAttribute('title', text);
      else console.warn('Missing translation id for title:', id);
    });

    // img alt
    document.querySelectorAll('[data-i18n-alt]').forEach(el => {
      const id = el.getAttribute('data-i18n-alt').trim();
      const text = t(id);
      if (text !== null) el.setAttribute('alt', text);
      else console.warn('Missing translation id for alt:', id);
    });

    // translate <option> with data-i18n
    document.querySelectorAll('option[data-i18n]').forEach(opt => {
      const id = opt.getAttribute('data-i18n').trim();
      const text = t(id);
      if (text !== null) opt.text = text;
      else console.warn('Missing translation id for option:', id);
    });

    // document title (if provided via <title data-i18n="key"> or <meta data-i18n="key">)
    const titleEl = document.querySelector('title[data-i18n]') || document.querySelector('head [data-i18n-title="document.title"]');
    if (titleEl) {
      const id = titleEl.getAttribute('data-i18n') || titleEl.getAttribute('data-i18n-title');
      const text = t(id);
      if (text !== null) document.title = text;
    }
  }

  // run on DOMContentLoaded
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', translate);
  else translate();
})();
