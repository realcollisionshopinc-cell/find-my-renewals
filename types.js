/* Find My Renewals - STARTER TYPES
   ------------------------------------------------------------------
   This is the one file to edit if you want to change the starter types.

   Each type has:
     id        a short code (letters and dashes). Don't change it after you
               have reminders of this type, or they lose their type.
     name      what you see, in English (en) and Spanish (es)
     icon      one of: id, passport, car, shield, home, fish, boat, receipt,
               repeat, award, heart, paw, bill, plus, star, calendar
     main      true = shown in the first grid on the Add screen,
               false = shown under "More types"
     warnings  SUGGESTED warnings before the date. Each one is
               { n: number, unit: 'days' | 'weeks' | 'months' }.
               { n: 0, unit: 'days' } means "on the day itself".
     every     SUGGESTED "renews every": { n: number, unit: 'days' | 'weeks' |
               'months' | 'years' }, or null when you set it yourself.
     due       optional. true = say "Due" instead of "Expires" (bills, checkups).
     note      optional short tip shown on the Add screen.

   These are only suggestions. Rules, fees and lead times differ by place,
   so you can change all of them for each reminder in the app.
   ------------------------------------------------------------------ */
window.FMR_STARTER_TYPES = [
  {
    id: 'drivers-license', icon: 'id', main: true,
    name: { en: "Driver's license", es: 'Licencia de conducir' },
    warnings: [{ n: 90, unit: 'days' }, { n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: null
  },
  {
    id: 'passport', icon: 'passport', main: true,
    name: { en: 'Passport', es: 'Pasaporte' },
    warnings: [{ n: 9, unit: 'months' }, { n: 3, unit: 'months' }, { n: 1, unit: 'months' }, { n: 1, unit: 'weeks' }, { n: 0, unit: 'days' }],
    every: null,
    note: {
      en: 'Many countries ask that a passport stay valid for months after your trip, and renewal takes time. Check the rules for your country.',
      es: 'Muchos países piden que el pasaporte siga vigente meses después del viaje, y renovarlo toma tiempo. Revisa las reglas de tu país.'
    }
  },
  {
    id: 'state-id', icon: 'id', main: true,
    name: { en: 'State ID', es: 'Identificación estatal' },
    warnings: [{ n: 90, unit: 'days' }, { n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: null
  },
  {
    id: 'car-registration', icon: 'car', main: true,
    name: { en: 'Car registration', es: 'Registro del auto' },
    warnings: [{ n: 60, unit: 'days' }, { n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'car-insurance', icon: 'shield', main: true,
    name: { en: 'Car insurance', es: 'Seguro del auto' },
    warnings: [{ n: 30, unit: 'days' }, { n: 14, unit: 'days' }, { n: 3, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 6, unit: 'months' }
  },
  {
    id: 'home-insurance', icon: 'home', main: true,
    name: { en: "Home or renter's insurance", es: 'Seguro de casa o alquiler' },
    warnings: [{ n: 30, unit: 'days' }, { n: 14, unit: 'days' }, { n: 3, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'fishing-boat-license', icon: 'fish', main: true,
    name: { en: 'Fishing or boat license', es: 'Licencia de pesca o de bote' },
    warnings: [{ n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'warranty', icon: 'receipt', main: true,
    name: { en: 'Warranty', es: 'Garantía' },
    warnings: [{ n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 0, unit: 'days' }],
    every: null
  },
  {
    id: 'subscription', icon: 'repeat', main: true,
    name: { en: 'Subscription or membership', es: 'Suscripción o membresía' },
    warnings: [{ n: 14, unit: 'days' }, { n: 3, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'boat-registration', icon: 'boat', main: false,
    name: { en: 'Boat registration', es: 'Registro del bote' },
    warnings: [{ n: 60, unit: 'days' }, { n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'certification', icon: 'award', main: false,
    name: { en: 'Certification or professional license', es: 'Certificación o licencia profesional' },
    warnings: [{ n: 180, unit: 'days' }, { n: 90, unit: 'days' }, { n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 0, unit: 'days' }],
    every: null
  },
  {
    id: 'checkup', icon: 'heart', main: false, due: true,
    name: { en: 'Medical or dental checkup', es: 'Chequeo médico o dental' },
    warnings: [{ n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'pet', icon: 'paw', main: false, due: true,
    name: { en: 'Pet vaccine or license', es: 'Vacuna o licencia de mascota' },
    warnings: [{ n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'years' }
  },
  {
    id: 'bill', icon: 'bill', main: false, due: true,
    name: { en: 'Bill or payment', es: 'Factura o pago' },
    warnings: [{ n: 7, unit: 'days' }, { n: 3, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: { n: 1, unit: 'months' }
  },
  {
    // "Something else" is always shown as its own big button. Keep its id.
    id: 'other', icon: 'plus', main: false,
    name: { en: 'Something else', es: 'Otra cosa' },
    warnings: [{ n: 30, unit: 'days' }, { n: 7, unit: 'days' }, { n: 1, unit: 'days' }, { n: 0, unit: 'days' }],
    every: null
  }
];
