/** Données structurées lues par les moteurs de recherche et les assistants IA. */
interface Entreprise {
  nom: string;
  email: string;
}
const contexte = "https://schema.org";

export const organisation = (e: Entreprise, site: string) => ({
  "@context": contexte,
  "@type": "Organization",
  "@id": `${site}#entreprise`,
  name: e.nom,
  legalName: "SLIFER SOLUTIONS",
  url: site,
  logo: `${site}icone-512.png`,
  email: e.email,
  vatID: "FR48953245784",
  address: {
    "@type": "PostalAddress",
    streetAddress: "78 avenue des Champs-Élysées, bureau 326",
    postalCode: "75008",
    addressLocality: "Paris",
    addressCountry: "FR",
  },
});

export const service = (description: string, prix: number, adresse: string, site: string, public_?: string) => ({
  "@context": contexte,
  "@type": "Service",
  serviceType: "Automatisation de tâches répétitives par l'IA",
  description,
  url: adresse,
  provider: { "@id": `${site}#entreprise` },
  areaServed: "FR",
  ...(public_ ? { audience: { "@type": "BusinessAudience", audienceType: public_ } } : {}),
  offers: {
    "@type": "Offer",
    priceSpecification: {
      "@type": "PriceSpecification",
      minPrice: prix,
      priceCurrency: "EUR",
      valueAddedTaxIncluded: false,
    },
  },
});

export const questionsReponses = (liste: { question: string; reponse: string }[]) => ({
  "@context": contexte,
  "@type": "FAQPage",
  mainEntity: liste.map((q) => ({
    "@type": "Question",
    name: q.question,
    acceptedAnswer: { "@type": "Answer", text: q.reponse },
  })),
});
