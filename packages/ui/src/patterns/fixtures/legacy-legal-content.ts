export type LegalSection = {
  title: string;
  paragraphs: string[];
  listItems?: string[];
};

export type LegalPageContent = {
  slug: "cgu" | "privacy" | "mentions";
  title: string;
  updatedAt: string;
  sections: LegalSection[];
};

export const legacyLegalCguFr: LegalPageContent = {
  slug: "cgu",
  title: "Conditions Générales d’Utilisation",
  updatedAt: "19 mars 2026",
  sections: [
    {
      title: "1. Présentation du service",
      paragraphs: [
        "AllAboard est une plateforme d’entraide étudiante permettant aux utilisateurs de publier des requêtes d’aide, de répondre à celles d’autres étudiants, et de communiquer en temps réel. Le service est accessible à toute personne disposant d’un compte valide.",
      ],
    },
    {
      title: "2. Acceptation des CGU",
      paragraphs: [
        "L’utilisation de AllAboard implique l’acceptation pleine et entière des présentes Conditions Générales d’Utilisation. Tout utilisateur qui s’inscrit sur la plateforme s’engage à les respecter.",
      ],
    },
    {
      title: "3. Inscription et compte utilisateur",
      paragraphs: [
        "Pour accéder aux fonctionnalités de AllAboard, l’utilisateur doit créer un compte en fournissant une adresse e-mail valide et un mot de passe.",
        "Toute utilisation du compte est sous la responsabilité exclusive de l’utilisateur.",
      ],
    },
    {
      title: "4. Règles de conduite",
      paragraphs: ["Les utilisateurs s’engagent à :"],
      listItems: [
        "Adopter un comportement respectueux envers les autres membres",
        "Ne pas publier de contenu offensant, diffamatoire, haineux ou illégal",
        "Ne pas usurper l’identité d’une autre personne",
        "Respecter les droits de propriété intellectuelle des autres utilisateurs",
      ],
    },
    {
      title: "5. Contenu publié",
      paragraphs: [
        "L’utilisateur est seul responsable des contenus qu’il publie sur AllAboard (posts, commentaires, messages).",
        "AllAboard se réserve le droit de supprimer tout contenu ne respectant pas ces CGU, sans préavis.",
      ],
    },
    {
      title: "6. Données personnelles",
      paragraphs: [
        "AllAboard collecte et traite des données personnelles conformément à sa Politique de confidentialité.",
      ],
    },
    {
      title: "7. Suspension et suppression de compte",
      paragraphs: [
        "AllAboard se réserve le droit de suspendre ou supprimer le compte d’un utilisateur en cas de violation des présentes CGU.",
      ],
    },
    {
      title: "8. Limitation de responsabilité",
      paragraphs: [
        "AllAboard est une plateforme d’entraide entre étudiants. Les réponses publiées par les utilisateurs n’engagent pas la responsabilité de AllAboard.",
      ],
    },
    {
      title: "9. Modification des CGU",
      paragraphs: [
        "AllAboard se réserve le droit de modifier les présentes CGU à tout moment.",
      ],
    },
    {
      title: "10. Droit applicable",
      paragraphs: [
        "Les présentes CGU sont soumises au droit français.",
      ],
    },
  ],
};

export const legacyLegalPrivacyFr: LegalPageContent = {
  slug: "privacy",
  title: "Politique de confidentialité",
  updatedAt: "31 décembre 2026",
  sections: [
    {
      title: "1. Responsable du traitement",
      paragraphs: [
        "AllAboard est responsable du traitement de vos données personnelles collectées via la plateforme.",
      ],
    },
    {
      title: "2. Données collectées",
      paragraphs: ["Nous collectons les données suivantes :"],
      listItems: [
        "Données d’identification : nom complet, adresse e-mail",
        "Données de profil : headline, niveau d’études, bio",
        "Contenus publiés : posts, commentaires, messages",
        "Votre équipage : les membres avec qui vous êtes en lien, les demandes envoyées et reçues, et les personnes que vous avez bloquées. Vous seul voyez votre équipage, sauf si vous choisissez de le montrer aux membres qui en font partie. Le mot joint à une demande est effacé si elle est annulée ou reste 30 jours sans réponse ; si elle est acceptée, il devient un message de votre conversation. S’il est signalé, l’équipe de modération en garde une copie",
        "Recherche de membres : si vous y apparaissez, les membres connectés vous trouvent par votre nom, ou par une compétence que votre profil montre déjà comme reconnue (un +1, un projet ou une mission validée), et voient votre photo, votre accroche et ce que vous avez en commun. Un nouveau compte y apparaît, comme l’indique le formulaire d’inscription ; un compte plus ancien n’y apparaît que si vous l’acceptez. Votre adresse e-mail ne sert jamais à la recherche. Vous en sortez quand vous voulez depuis votre profil, et votre équipage vous trouve toujours. Aucun historique des recherches n’est gardé sur votre compte",
        "Alertes de missions, si vous en activez : les compétences choisies et la date de votre dernière visite de la liste des missions. Elles restent privées : l’auteur d’une mission voit seulement combien de membres ont une alerte sur ses compétences, et rien en dessous de 5. Vous les désactivez depuis votre profil",
        "Compte GitHub, si vous le connectez : identifiant et pseudo, pour vérifier les dépôts de vos projets. Ils sont effacés dès que vous le déconnectez depuis votre profil",
      ],
    },
    {
      title: "3. Finalités du traitement",
      paragraphs: [
        "Vos données sont utilisées pour fournir le service, personnaliser votre expérience et assurer la modération.",
        "Quand vous candidatez à une mission, son auteur voit à côté de votre message un résumé de votre profil public : les +1 reçus sur les compétences demandées, vos missions validées et vos projets. Vous voyez le même résumé avant d’envoyer. Il ne contient ni note ni classement : c’est l’auteur qui choisit.",
        "Quand vous proposez des missions, vos missions et votre profil montrent à tous des faits calculés à partir de votre activité : le nombre de missions terminées, le nombre de personnes validées, sans leur nom, et votre délai de réponse habituel aux candidatures des 12 derniers mois. Ce délai ne s’affiche que si vous répondez à la plupart des candidatures ; sinon, vous êtes seul à en connaître la raison.",
        "Quand vous avez participé à une mission, son auteur peut vous inviter à une autre de ses missions. Seuls lui, vous et l’équipe de modération voient cette invitation et votre réponse. Bloquer cette personne annule ses invitations en attente.",
      ],
    },
    {
      title: "4. Aide par IA pour présenter un projet",
      paragraphs: [
        "Dans le formulaire d’un projet, vous pouvez demander une proposition de résumé et de compétences. Rien n’est envoyé tant que vous ne cliquez pas sur le bouton.",
        "Le texte de votre description est alors envoyé à Anthropic, l’entreprise qui fournit l’IA Claude, avec la langue du site et la liste des compétences. Nous n’ajoutons ni votre nom, ni votre e-mail, ni votre identifiant, mais votre texte peut en contenir : relisez-le avant de l’envoyer.",
        "Ce texte est stocké aux États-Unis et peut être traité dans d’autres pays.",
        "AllAboard ne garde pas ce texte tant que vous n’enregistrez pas le projet. Anthropic l’efface en principe sous 30 jours, ou plus tard s’il est signalé comme contraire à ses règles, et ne l’utilise pas pour entraîner ses modèles sans notre accord.",
      ],
    },
  ],
};

export const legacyLegalMentionsFr: LegalPageContent = {
  slug: "mentions",
  title: "Mentions légales",
  updatedAt: "19 mars 2026",
  sections: [
    {
      title: "1. Éditeur du site",
      paragraphs: [
        "AllAboard — plateforme d’entraide étudiante.",
        "Contact : contact@allaboard.dev",
      ],
    },
    {
      title: "2. Hébergement",
      paragraphs: [
        "Le site est hébergé par un prestataire conforme aux exigences de sécurité en vigueur.",
      ],
    },
  ],
};

export const legacyLegalCguEn: LegalPageContent = {
  slug: "cgu",
  title: "Terms of Use",
  updatedAt: "March 19, 2026",
  sections: [
    {
      title: "1. Service overview",
      paragraphs: [
        "AllAboard is a peer-help platform where students post help requests, reply to others and chat in real time.",
      ],
    },
    {
      title: "2. Acceptance of terms",
      paragraphs: [
        "Using AllAboard means you fully accept these Terms of Use. Registration implies compliance.",
      ],
    },
    {
      title: "3. Registration and account",
      paragraphs: [
        "You must create an account with a valid email and password.",
        "You are solely responsible for activity on your account.",
      ],
    },
    {
      title: "4. Code of conduct",
      paragraphs: ["Users agree to:"],
      listItems: [
        "Behave respectfully toward other members",
        "Not publish offensive, hateful or illegal content",
        "Not impersonate another person",
        "Respect intellectual property rights",
      ],
    },
    {
      title: "5. Published content",
      paragraphs: [
        "You are responsible for posts, comments and messages you publish.",
        "AllAboard may remove content that violates these terms without notice.",
      ],
    },
    {
      title: "6. Personal data",
      paragraphs: [
        "AllAboard processes personal data according to its Privacy Policy.",
      ],
    },
    {
      title: "7. Account suspension",
      paragraphs: [
        "AllAboard may suspend or delete accounts that violate these terms.",
      ],
    },
    {
      title: "8. Liability",
      paragraphs: [
        "User-generated answers do not bind AllAboard’s liability as a peer-help platform.",
      ],
    },
    {
      title: "9. Changes to terms",
      paragraphs: ["AllAboard may update these terms at any time."],
    },
    {
      title: "10. Applicable law",
      paragraphs: ["These terms are governed by French law."],
    },
  ],
};

export const legacyLegalPrivacyEn: LegalPageContent = {
  slug: "privacy",
  title: "Privacy Policy",
  updatedAt: "December 31, 2026",
  sections: [
    {
      title: "1. Data controller",
      paragraphs: [
        "AllAboard is responsible for personal data collected through the platform.",
      ],
    },
    {
      title: "2. Data collected",
      paragraphs: ["We collect the following data:"],
      listItems: [
        "Identification data: full name, email address",
        "Profile data: headline, education level, bio",
        "Published content: posts, comments, messages",
        "Your crew: the members you are connected with, the requests sent and received, and the people you blocked. Only you see your crew, unless you choose to show it to the members in it. The note of a request is erased if the request is cancelled or stays 30 days without an answer; if it is accepted, it becomes a message in your conversation. If it is reported, the moderation team keeps a copy",
        "Member search: if you appear in it, signed-in members find you by name, or by a skill your profile already shows as vouched for (a +1, a project or a validated mission), and see your photo, your headline and what you have in common. A new account appears, as the sign-up form says; an older one appears only if you agree. Your email address is never used for the search. You leave it whenever you want from your profile, and your crew always finds you. No history of searches is kept on your account",
        "Mission alerts, if you turn some on: the skills you picked and the date of your last visit to the list of missions. They stay private: the author of a mission only sees how many members have an alert on its skills, and nothing below 5. You turn them off from your profile",
        "GitHub account, if you connect it: id and user name, to verify the repositories of your projects. Deleted as soon as you disconnect it from your profile",
      ],
    },
    {
      title: "3. Processing purposes",
      paragraphs: [
        "Your data is used to provide the service, personalize your experience and ensure moderation.",
        "When you apply to a mission, its author sees a summary of your public profile next to your message: the +1s you received on the wanted skills, your validated missions and your projects. You see the same summary before you send. It holds no score and no ranking: the author chooses.",
        "When you post missions, your missions and your profile show everyone facts computed from your activity: the number of missions completed, the number of people validated, without their names, and your usual answer time to the applications of the last 12 months. This answer time only shows if you answer most applications; otherwise, only you know why.",
        "When you took part in a mission, its author can invite you to another of their missions. Only they, you and the moderation team see this invitation and your answer. Blocking this person cancels their pending invitations.",
      ],
    },
    {
      title: "4. AI help to present a project",
      paragraphs: [
        "In the form of a project, you can ask for a suggested summary and skills. Nothing is sent until you click the button.",
        "The text of your description is then sent to Anthropic, the company that provides the AI Claude, with the language of the site and the list of skills. We do not add your name, email or id, but your text may hold some: read it before you send it.",
        "This text is stored in the United States and may be processed in other countries.",
        "AllAboard does not keep this text until you save the project. Anthropic normally deletes it within 30 days, or later if it is flagged as breaking its rules, and does not use it to train its models without our permission.",
      ],
    },
  ],
};

export const legacyLegalMentionsEn: LegalPageContent = {
  slug: "mentions",
  title: "Legal notice",
  updatedAt: "March 19, 2026",
  sections: [
    {
      title: "1. Site publisher",
      paragraphs: [
        "AllAboard — peer-help platform for students.",
        "Contact: contact@allaboard.dev",
      ],
    },
    {
      title: "2. Hosting",
      paragraphs: [
        "The site is hosted by a provider meeting current security requirements.",
      ],
    },
  ],
};

export function getLegalPageContent(
  slug: LegalPageContent["slug"],
  locale: "fr" | "en",
): LegalPageContent {
  const map = {
    fr: { cgu: legacyLegalCguFr, privacy: legacyLegalPrivacyFr, mentions: legacyLegalMentionsFr },
    en: { cgu: legacyLegalCguEn, privacy: legacyLegalPrivacyEn, mentions: legacyLegalMentionsEn },
  };
  return map[locale][slug];
}
